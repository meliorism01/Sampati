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

const confirmReceiptSchema = z.object({
  action: z.enum(["CONFIRM", "REJECT"]).default("CONFIRM"),
  envelopeId: z.string().uuid().optional(),
  merchantName: z.string().trim().min(1).max(140).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  amountInr: z.union([z.string(), z.number()]).optional(),
  paymentMethod: z.string().trim().default("UPI"),
  paymentReference: z.string().trim().max(120).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { id: receiptId } = await context.params;

  try {
    const body = await request.json();
    const parsed = confirmReceiptSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid confirmation payload." },
        { status: 400 },
      );
    }

    const input = parsed.data;

    const result = await withTransaction(async (client) => {
      const recRes = await client.query<{
        id: string;
        household_id: string;
        status: string;
        merchant_name: string | null;
        suggested_category: string | null;
        total_amount_minor: string | null;
        transaction_reference: string | null;
      }>(
        "SELECT id, household_id, status, merchant_name, suggested_category, total_amount_minor::text, transaction_reference FROM receipts WHERE id = $1 FOR UPDATE",
        [receiptId],
      );
      if (recRes.rows.length === 0) {
        return { error: "Receipt not found.", status: 404 as const };
      }
      const rec = recRes.rows[0];

      const rbac = await requireHouseholdMembership(
        auth.user.id,
        rec.household_id,
        "canSpend",
      );
      if (!rbac.ok) return { forbidden: rbac.response };

      if (rec.status !== "PENDING_REVIEW") {
        return { error: `Receipt is already ${rec.status}.`, status: 409 as const };
      }

      if (input.action === "REJECT") {
        await client.query(
          "UPDATE receipts SET status = 'REJECTED', reviewed_by = $1, reviewed_at = NOW() WHERE id = $2",
          [auth.user.id, receiptId],
        );
        return { status: 200 as const, receiptStatus: "REJECTED" };
      }

      if (!input.envelopeId) {
        return { error: "envelopeId is required to confirm and post expense.", status: 400 as const };
      }

      const envRes = await client.query<{
        id: string;
        name: string;
        category: string;
        ledger_account_id: string;
        is_locked: boolean;
      }>(
        `SELECT id, name, category, ledger_account_id, is_locked
         FROM envelopes WHERE id = $1 AND household_id = $2 FOR UPDATE`,
        [input.envelopeId, rec.household_id],
      );
      if (envRes.rows.length === 0) {
        return { error: "Envelope not found.", status: 404 as const };
      }
      const env = envRes.rows[0];
      if (env.is_locked) {
        return { error: `Envelope "${env.name}" is locked.`, status: 409 as const };
      }

      const amountMinor = input.amountInr
        ? parseMajorToMinor(input.amountInr)
        : rec.total_amount_minor
          ? BigInt(rec.total_amount_minor)
          : 0n;
      if (amountMinor <= 0n) {
        return { error: "Confirmed amount must be positive.", status: 400 as const };
      }

      const bal = await getAssetAccountBalanceMinor(client, env.ledger_account_id);
      if (bal < amountMinor) {
        return { error: `Insufficient balance in "${env.name}".`, status: 400 as const };
      }

      const { expenseSinkAccountId } = await getHouseholdSystemAccounts(client, rec.household_id);
      const merchant = input.merchantName || rec.merchant_name || "Receipt Expense";
      const category = input.category || rec.suggested_category || env.category || "Other";

      const ledgerRes = await postLedgerTransaction(client, {
        householdId: rec.household_id,
        txType: "HOUSEHOLD_EXPENSE",
        referenceType: "RECEIPT",
        referenceId: receiptId,
        idempotencyKey: `receipt-confirm:${receiptId}`,
        description: `Confirmed receipt: ${merchant}`,
        createdBy: auth.user.id,
        entries: [
          { ledgerAccountId: expenseSinkAccountId, debitMinor: amountMinor },
          { ledgerAccountId: env.ledger_account_id, creditMinor: amountMinor },
        ],
      });

      const expRes = await client.query(
        `INSERT INTO expense_records (
           household_id, envelope_id, spent_by, receipt_id, ledger_transaction_id,
           merchant_name, category, amount_minor, payment_method, payment_reference, note
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Posted after human review of AI receipt scan')
         RETURNING id, merchant_name, amount_minor::text`,
        [
          rec.household_id,
          env.id,
          auth.user.id,
          receiptId,
          ledgerRes.transactionId,
          merchant,
          category,
          amountMinor.toString(),
          input.paymentMethod,
          input.paymentReference || rec.transaction_reference || null,
        ],
      );

      await client.query(
        `UPDATE receipts
         SET status = 'CONFIRMED', requires_review = FALSE, reviewed_by = $1, reviewed_at = NOW()
         WHERE id = $2`,
        [auth.user.id, receiptId],
      );

      return {
        status: 200 as const,
        receiptStatus: "CONFIRMED",
        expense: expRes.rows[0],
        ledgerTransactionId: ledgerRes.transactionId,
      };
    });

    if ("forbidden" in result && result.forbidden) return result.forbidden;
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error("[api/ai/receipts/confirm POST]", err);
    return NextResponse.json({ error: "Failed to confirm receipt." }, { status: 500 });
  }
}
