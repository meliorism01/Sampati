import { NextResponse } from "next/server";
import { z } from "zod";
import { query, withTransaction } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import { parseMajorToMinor } from "@/lib/money";
import { slugifyEnvelopeName } from "@/lib/india/envelopes";

const createEnvelopeSchema = z.object({
  name: z.string().trim().min(2).max(60),
  category: z.string().trim().min(2).max(60).default("Other"),
  monthlyBudgetInr: z.union([z.string(), z.number()]).default("0"),
  spendingLimitInr: z.union([z.string(), z.number()]).nullable().optional(),
  autoSplitBps: z.number().int().min(0).max(10000).default(0),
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
    `SELECT e.id, e.slug, e.name, e.category, e.is_default,
            e.monthly_budget_minor::text, e.spending_limit_minor::text,
            e.auto_split_bps, e.is_locked, e.sort_order,
            COALESCE((
              SELECT SUM(le.debit_minor) - SUM(le.credit_minor)
              FROM ledger_entries le
              JOIN ledger_transactions lt ON lt.id = le.transaction_id
              WHERE le.ledger_account_id = e.ledger_account_id
                AND lt.status IN ('POSTED', 'REVERSED')
            ), 0)::text AS balance_minor
     FROM envelopes e
     WHERE e.household_id = $1
     ORDER BY e.sort_order ASC, e.created_at ASC`,
    [householdId],
  );
  return NextResponse.json({ envelopes: res.rows });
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
    "canAllocate",
  );
  if (!rbac.ok) return rbac.response;

  try {
    const body = await request.json();
    const parsed = createEnvelopeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid envelope payload." },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const slug = slugifyEnvelopeName(input.name);
    if (!slug) {
      return NextResponse.json({ error: "Invalid envelope name." }, { status: 400 });
    }
    const monthlyBudgetMinor = parseMajorToMinor(input.monthlyBudgetInr);
    const spendingLimitMinor =
      input.spendingLimitInr !== undefined && input.spendingLimitInr !== null && input.spendingLimitInr !== ""
        ? parseMajorToMinor(input.spendingLimitInr)
        : null;

    if (monthlyBudgetMinor < 0n || (spendingLimitMinor !== null && spendingLimitMinor < 0n)) {
      return NextResponse.json({ error: "Amounts cannot be negative." }, { status: 400 });
    }

    const created = await withTransaction(async (client) => {
      const dup = await client.query(
        "SELECT id FROM envelopes WHERE household_id = $1 AND slug = $2",
        [householdId, slug],
      );
      if (dup.rows.length > 0) {
        return { conflict: true as const };
      }

      const walletRes = await client.query<{ id: string }>(
        "SELECT id FROM wallets WHERE household_id = $1 LIMIT 1",
        [householdId],
      );
      const walletId = walletRes.rows[0]?.id;
      if (!walletId) throw new Error("Household wallet not found.");

      const ledgerAccRes = await client.query<{ id: string }>(
        `INSERT INTO ledger_accounts (household_id, code, name, account_class, entity_type, currency)
         VALUES ($1, $2, $3, 'ASSET', 'ENVELOPE', 'INR') RETURNING id`,
        [
          householdId,
          `ENV_CUSTOM_${slug.toUpperCase().replace(/-/g, "_")}_${Date.now().toString(36)}`,
          `${input.name} Envelope`,
        ],
      );

      const envRes = await client.query(
        `INSERT INTO envelopes (
           household_id, wallet_id, ledger_account_id, slug, name, category,
           is_default, monthly_budget_minor, spending_limit_minor, auto_split_bps, sort_order, created_by
         ) VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7, $8, $9, 99, $10)
         RETURNING id, slug, name, category, monthly_budget_minor::text, spending_limit_minor::text, is_locked`,
        [
          householdId,
          walletId,
          ledgerAccRes.rows[0].id,
          slug,
          input.name,
          input.category,
          monthlyBudgetMinor.toString(),
          spendingLimitMinor !== null ? spendingLimitMinor.toString() : null,
          input.autoSplitBps,
          auth.user.id,
        ],
      );

      await client.query(
        `INSERT INTO audit_logs (household_id, actor_user_id, action, entity_type, entity_id, metadata_json)
         VALUES ($1, $2, 'ENVELOPE_CREATED', 'ENVELOPE', $3, $4::jsonb)`,
        [householdId, auth.user.id, envRes.rows[0].id, JSON.stringify({ name: input.name })],
      );

      return { conflict: false as const, envelope: envRes.rows[0] };
    });

    if (created.conflict) {
      return NextResponse.json(
        { error: "An envelope with this name already exists in the household." },
        { status: 409 },
      );
    }

    return NextResponse.json({ envelope: created.envelope }, { status: 201 });
  } catch (err) {
    console.error("[api/households/envelopes POST]", err);
    return NextResponse.json({ error: "Failed to create envelope." }, { status: 500 });
  }
}
