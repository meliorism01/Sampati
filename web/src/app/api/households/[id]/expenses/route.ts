import { NextResponse } from "next/server";
import { z } from "zod";
import { query, withTransaction } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import { parseMajorToMinor, toMinorBigInt } from "@/lib/money";
import {
  getAssetAccountBalanceMinor,
  getHouseholdSystemAccounts,
  postLedgerTransaction,
} from "@/lib/ledger/service";

const createExpenseSchema = z.object({
  envelopeId: z.string().uuid(),
  merchantName: z.string().trim().min(1).max(140),
  category: z.string().trim().min(1).max(80),
  amountInr: z.union([z.string(), z.number()]),
  paymentMethod: z.enum(["UPI", "IMPS", "NEFT", "DEBIT_CARD", "CASH", "BBPS_UPI", "BANK_TRANSFER"]).default("UPI"),
  paymentReference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(300).optional(),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { id: householdId } = await context.params;
  const rbac = await requireHouseholdMembership(auth.user.id, householdId);
  if (!rbac.ok) return rbac.response;

  const res = await query(
    `SELECT er.id, er.envelope_id, e.name AS envelope_name, er.merchant_name, er.category,
            er.amount_minor::text, er.currency, er.payment_method, er.payment_reference,
            er.note, er.incurred_at, p.full_name AS spent_by_name, er.receipt_id
     FROM expense_records er
     JOIN envelopes e ON e.id = er.envelope_id
     JOIN user_profiles p ON p.user_id = er.spent_by
     WHERE er.household_id = $1
     ORDER BY er.incurred_at DESC
     LIMIT 100`,
    [householdId],
  );
  return NextResponse.json({ expenses: res.rows });
}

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
    "canSpend",
  );
  if (!rbac.ok) return rbac.response;

  try {
    const body = await request.json();
    const parsed = createExpenseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid expense payload." },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const amountMinor = parseMajorToMinor(input.amountInr);
    if (amountMinor <= 0n) {
      return NextResponse.json({ error: "Expense amount must be positive." }, { status: 400 });
    }

    const result = await withTransaction(async (client) => {
      const envRes = await client.query<{
        id: string;
        name: string;
        ledger_account_id: string;
        is_locked: boolean;
        spending_limit_minor: string | null;
      }>(
        `SELECT id, name, ledger_account_id, is_locked, spending_limit_minor::text
         FROM envelopes WHERE id = $1 AND household_id = $2 FOR UPDATE`,
        [input.envelopeId, householdId],
      );
      if (envRes.rows.length === 0) {
        return { error: "Envelope not found.", status: 404 as const };
      }
      const env = envRes.rows[0];
      if (env.is_locked) {
        return { error: `Envelope "${env.name}" is locked.`, status: 409 as const };
      }
      if (env.spending_limit_minor !== null) {
        const limit = toMinorBigInt(env.spending_limit_minor);
        if (amountMinor > limit) {
          return {
            error: `Expense exceeds envelope per-transaction spending limit.`,
            status: 400 as const,
          };
        }
      }

      if (rbac.membership.monthlySpendLimitMinor !== null) {
        const memberLimit = toMinorBigInt(rbac.membership.monthlySpendLimitMinor);
        const spentRes = await client.query<{ total: string }>(
          `SELECT COALESCE(SUM(amount_minor), 0)::text AS total
           FROM expense_records
           WHERE household_id = $1 AND spent_by = $2 AND incurred_at >= date_trunc('month', NOW())`,
          [householdId, auth.user.id],
        );
        const monthSpent = toMinorBigInt(spentRes.rows[0]?.total ?? "0");
        if (monthSpent + amountMinor > memberLimit) {
          return {
            error: "Expense exceeds your monthly member spending limit.",
            status: 403 as const,
          };
        }
      }

      const envBalance = await getAssetAccountBalanceMinor(
        client,
        env.ledger_account_id,
      );
      if (envBalance < amountMinor) {
        return {
          error: `Insufficient balance in envelope "${env.name}".`,
          status: 400 as const,
        };
      }

      const { expenseSinkAccountId } = await getHouseholdSystemAccounts(
        client,
        householdId,
      );

      const ledgerResult = await postLedgerTransaction(client, {
        householdId,
        txType: "HOUSEHOLD_EXPENSE",
        referenceType: "ENVELOPE",
        referenceId: env.id,
        idempotencyKey: input.idempotencyKey,
        description: `${input.merchantName}${input.note ? `: ${input.note}` : ""}`,
        createdBy: auth.user.id,
        entries: [
          { ledgerAccountId: expenseSinkAccountId, debitMinor: amountMinor },
          { ledgerAccountId: env.ledger_account_id, creditMinor: amountMinor },
        ],
      });

      if (ledgerResult.deduplicated) {
        const existingExp = await client.query(
          "SELECT * FROM expense_records WHERE ledger_transaction_id = $1 LIMIT 1",
          [ledgerResult.transactionId],
        );
        return {
          status: 200 as const,
          deduplicated: true,
          expense: existingExp.rows[0],
        };
      }

      const expRes = await client.query(
        `INSERT INTO expense_records (
           household_id, envelope_id, spent_by, ledger_transaction_id,
           merchant_name, category, amount_minor, payment_method, payment_reference, note
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id, envelope_id, merchant_name, category, amount_minor::text, payment_method, payment_reference, note, incurred_at`,
        [
          householdId,
          env.id,
          auth.user.id,
          ledgerResult.transactionId,
          input.merchantName,
          input.category,
          amountMinor.toString(),
          input.paymentMethod,
          input.paymentReference || null,
          input.note || null,
        ],
      );

      return {
        status: 201 as const,
        deduplicated: false,
        expense: expRes.rows[0],
        ledgerTransactionId: ledgerResult.transactionId,
      };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result, { status: result.status });
  } catch (err) {
    console.error("[api/households/expenses POST]", err);
    return NextResponse.json({ error: "Failed to record expense." }, { status: 500 });
  }
}
