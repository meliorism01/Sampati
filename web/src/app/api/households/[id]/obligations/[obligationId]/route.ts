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

const confirmPaymentSchema = z.object({
  action: z.enum(["CONFIRM_PAYMENT", "PAUSE", "RESUME"]),
  paidAmountInr: z.union([z.string(), z.number()]).optional(),
  paymentReference: z.string().trim().min(3).max(120).optional(),
  envelopeId: z.string().uuid().optional(),
});

/**
 * Only marks a recurring obligation as PAID when an explicit paymentReference
 * is supplied and a corresponding double-entry ledger transaction succeeds.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; obligationId: string }> },
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { id: householdId, obligationId } = await context.params;
  const rbac = await requireHouseholdMembership(
    auth.user.id,
    householdId,
    "canSpend",
  );
  if (!rbac.ok) return rbac.response;

  try {
    const body = await request.json();
    const parsed = confirmPaymentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request." },
        { status: 400 },
      );
    }

    const input = parsed.data;

    const result = await withTransaction(async (client) => {
      const obRes = await client.query<{
        id: string;
        title: string;
        envelope_id: string | null;
        expected_amount_minor: string;
        frequency: string;
        next_due_date: string;
      }>(
        `SELECT id, title, envelope_id, expected_amount_minor::text, frequency, next_due_date::text
         FROM recurring_obligations WHERE id = $1 AND household_id = $2 FOR UPDATE`,
        [obligationId, householdId],
      );
      if (obRes.rows.length === 0) {
        return { error: "Obligation not found.", status: 404 as const };
      }
      const ob = obRes.rows[0];

      if (input.action === "PAUSE" || input.action === "RESUME") {
        const nextStatus = input.action === "PAUSE" ? "PAUSED" : "UPCOMING";
        const upd = await client.query(
          "UPDATE recurring_obligations SET status = $1 WHERE id = $2 RETURNING *, expected_amount_minor::text",
          [nextStatus, ob.id],
        );
        return { status: 200 as const, obligation: upd.rows[0] };
      }

      if (!input.paymentReference) {
        return {
          error: "A verified payment reference (e.g. UPI/BBPS/IMPS ref) is required to mark an obligation as paid.",
          status: 400 as const,
        };
      }

      const targetEnvelopeId = input.envelopeId || ob.envelope_id;
      if (!targetEnvelopeId) {
        return {
          error: "Select an envelope to debit for this obligation payment.",
          status: 400 as const,
        };
      }

      const envRes = await client.query<{
        id: string;
        name: string;
        ledger_account_id: string;
        is_locked: boolean;
      }>(
        `SELECT id, name, ledger_account_id, is_locked
         FROM envelopes WHERE id = $1 AND household_id = $2 FOR UPDATE`,
        [targetEnvelopeId, householdId],
      );
      if (envRes.rows.length === 0) {
        return { error: "Target envelope not found.", status: 404 as const };
      }
      const env = envRes.rows[0];
      if (env.is_locked) {
        return { error: `Envelope "${env.name}" is locked.`, status: 409 as const };
      }

      const amountMinor = input.paidAmountInr
        ? parseMajorToMinor(input.paidAmountInr)
        : BigInt(ob.expected_amount_minor);
      if (amountMinor <= 0n) {
        return { error: "Payment amount must be positive.", status: 400 as const };
      }

      const bal = await getAssetAccountBalanceMinor(client, env.ledger_account_id);
      if (bal < amountMinor) {
        return { error: `Insufficient balance in "${env.name}".`, status: 400 as const };
      }

      const { expenseSinkAccountId } = await getHouseholdSystemAccounts(client, householdId);
      const ledgerRes = await postLedgerTransaction(client, {
        householdId,
        txType: "OBLIGATION_PAYMENT",
        referenceType: "RECURRING_OBLIGATION",
        referenceId: ob.id,
        idempotencyKey: `ob-pay:${ob.id}:${input.paymentReference}`,
        description: `Obligation payment: ${ob.title} (${input.paymentReference})`,
        createdBy: auth.user.id,
        entries: [
          { ledgerAccountId: expenseSinkAccountId, debitMinor: amountMinor },
          { ledgerAccountId: env.ledger_account_id, creditMinor: amountMinor },
        ],
      });

      if (!ledgerRes.deduplicated) {
        await client.query(
          `INSERT INTO obligation_payments (
             obligation_id, household_id, amount_minor, payment_reference, ledger_transaction_id, paid_by
           ) VALUES ($1, $2, $3, $4, $5, $6)`,
          [ob.id, householdId, amountMinor.toString(), input.paymentReference, ledgerRes.transactionId, auth.user.id],
        );
        await client.query(
          `INSERT INTO expense_records (
             household_id, envelope_id, spent_by, ledger_transaction_id, merchant_name,
             category, amount_minor, payment_method, payment_reference, note
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'BBPS_UPI', $8, $9)`,
          [
            householdId,
            env.id,
            auth.user.id,
            ledgerRes.transactionId,
            ob.title,
            env.name,
            amountMinor.toString(),
            input.paymentReference,
            "Confirmed recurring obligation payment",
          ],
        );
      }

      const upd = await client.query(
        `UPDATE recurring_obligations
         SET status = 'PAID', last_paid_at = NOW()
         WHERE id = $1
         RETURNING *, expected_amount_minor::text`,
        [ob.id],
      );

      return {
        status: 200 as const,
        obligation: upd.rows[0],
        ledgerTransactionId: ledgerRes.transactionId,
      };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error("[api/households/obligations/id PATCH]", err);
    return NextResponse.json({ error: "Failed to update obligation." }, { status: 500 });
  }
}
