import { NextResponse } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import { parseMajorToMinor } from "@/lib/money";
import {
  getAssetAccountBalanceMinor,
  postLedgerTransaction,
} from "@/lib/ledger/service";

const transferSchema = z.object({
  fromEnvelopeId: z.string().uuid(),
  toEnvelopeId: z.string().uuid(),
  amountInr: z.union([z.string(), z.number()]),
  note: z.string().trim().max(200).optional(),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { id: householdId } = await context.params;
  const rbac = await requireHouseholdMembership(
    auth.user.id,
    householdId,
    "canAllocate",
  );
  if (!rbac.ok) return rbac.response;

  try {
    const body = await request.json();
    const parsed = transferSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid transfer payload." },
        { status: 400 },
      );
    }

    const input = parsed.data;
    if (input.fromEnvelopeId === input.toEnvelopeId) {
      return NextResponse.json(
        { error: "Source and destination envelopes must differ." },
        { status: 400 },
      );
    }
    const amountMinor = parseMajorToMinor(input.amountInr);
    if (amountMinor <= 0n) {
      return NextResponse.json({ error: "Transfer amount must be positive." }, { status: 400 });
    }

    const result = await withTransaction(async (client) => {
      const envsRes = await client.query<{
        id: string;
        name: string;
        ledger_account_id: string;
        is_locked: boolean;
      }>(
        `SELECT id, name, ledger_account_id, is_locked
         FROM envelopes WHERE household_id = $1 AND id IN ($2, $3) ORDER BY id FOR UPDATE`,
        [householdId, input.fromEnvelopeId, input.toEnvelopeId],
      );
      const fromEnv = envsRes.rows.find((e) => e.id === input.fromEnvelopeId);
      const toEnv = envsRes.rows.find((e) => e.id === input.toEnvelopeId);
      if (!fromEnv || !toEnv) {
        return { error: "One or both envelopes not found.", status: 404 as const };
      }
      if (fromEnv.is_locked) {
        return { error: `Source envelope "${fromEnv.name}" is locked.`, status: 409 as const };
      }

      const fromBalance = await getAssetAccountBalanceMinor(
        client,
        fromEnv.ledger_account_id,
      );
      if (fromBalance < amountMinor) {
        return {
          error: `Insufficient balance in "${fromEnv.name}".`,
          status: 400 as const,
        };
      }

      const ledgerResult = await postLedgerTransaction(client, {
        householdId,
        txType: "ENVELOPE_TRANSFER",
        referenceType: "ENVELOPE",
        referenceId: toEnv.id,
        idempotencyKey: input.idempotencyKey,
        description:
          input.note || `Transfer from ${fromEnv.name} to ${toEnv.name}`,
        createdBy: auth.user.id,
        entries: [
          { ledgerAccountId: toEnv.ledger_account_id, debitMinor: amountMinor },
          { ledgerAccountId: fromEnv.ledger_account_id, creditMinor: amountMinor },
        ],
      });

      if (!ledgerResult.deduplicated) {
        await client.query(
          `INSERT INTO envelope_allocations (
             household_id, envelope_id, allocation_type, amount_minor, ledger_transaction_id, note, created_by
           ) VALUES ($1, $2, 'TRANSFER_IN', $3, $4, $5, $6)`,
          [
            householdId,
            toEnv.id,
            amountMinor.toString(),
            ledgerResult.transactionId,
            input.note || `From ${fromEnv.name}`,
            auth.user.id,
          ],
        );
      }

      return {
        status: 200 as const,
        transactionId: ledgerResult.transactionId,
        deduplicated: ledgerResult.deduplicated,
      };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error("[api/households/envelopes/transfer POST]", err);
    return NextResponse.json({ error: "Failed to transfer between envelopes." }, { status: 500 });
  }
}
