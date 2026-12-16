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
  getHouseholdSystemAccounts,
  postLedgerTransaction,
} from "@/lib/ledger/service";

const allocateSchema = z.object({
  envelopeId: z.string().uuid(),
  amountInr: z.union([z.string(), z.number()]),
  allocationType: z.enum(["MONTHLY", "ONE_TIME"]).default("ONE_TIME"),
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
    const parsed = allocateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid allocation payload." },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const amountMinor = parseMajorToMinor(input.amountInr);
    if (amountMinor <= 0n) {
      return NextResponse.json({ error: "Allocation amount must be positive." }, { status: 400 });
    }

    const result = await withTransaction(async (client) => {
      const envRes = await client.query<{
        id: string;
        name: string;
        ledger_account_id: string;
        is_locked: boolean;
      }>(
        `SELECT id, name, ledger_account_id, is_locked
         FROM envelopes WHERE id = $1 AND household_id = $2 FOR UPDATE`,
        [input.envelopeId, householdId],
      );
      if (envRes.rows.length === 0) {
        return { error: "Envelope not found.", status: 404 as const };
      }
      const env = envRes.rows[0];

      const { poolAccountId } = await getHouseholdSystemAccounts(client, householdId);
      const poolBalance = await getAssetAccountBalanceMinor(client, poolAccountId);
      if (poolBalance < amountMinor) {
        return {
          error: `Insufficient unallocated household pool balance (available: ₹${(Number(poolBalance) / 100).toFixed(2)}).`,
          status: 400 as const,
        };
      }

      const ledgerResult = await postLedgerTransaction(client, {
        householdId,
        txType: "ENVELOPE_ALLOCATION",
        referenceType: "ENVELOPE",
        referenceId: env.id,
        idempotencyKey: input.idempotencyKey,
        description: input.note || `Allocated funds to ${env.name}`,
        createdBy: auth.user.id,
        entries: [
          { ledgerAccountId: env.ledger_account_id, debitMinor: amountMinor },
          { ledgerAccountId: poolAccountId, creditMinor: amountMinor },
        ],
      });

      if (!ledgerResult.deduplicated) {
        await client.query(
          `INSERT INTO envelope_allocations (
             household_id, envelope_id, allocation_type, amount_minor, ledger_transaction_id, note, created_by
           ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            householdId,
            env.id,
            input.allocationType,
            amountMinor.toString(),
            ledgerResult.transactionId,
            input.note || null,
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
    console.error("[api/households/envelopes/allocate POST]", err);
    return NextResponse.json({ error: "Failed to allocate funds." }, { status: 500 });
  }
}
