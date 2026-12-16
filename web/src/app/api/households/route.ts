import { NextResponse } from "next/server";
import { z } from "zod";
import { query, withTransaction } from "@/lib/db/pool";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { parseMajorToMinor } from "@/lib/money";
import { DEFAULT_INDIA_ENVELOPES } from "@/lib/india/envelopes";

const createHouseholdSchema = z.object({
  name: z.string().trim().min(2).max(120),
  primaryCorridor: z.enum(["US_IN", "AE_IN", "GB_IN", "CA_IN", "AU_IN", "SG_IN", "SA_IN"]).default("US_IN"),
  monthlyTargetInr: z.union([z.string(), z.number()]).default("100000.00"),
  relationshipLabel: z.string().trim().max(80).default("Household Admin"),
});

export async function GET(request: Request) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const res = await query(
    `SELECT h.id, h.name, h.base_currency, h.primary_corridor,
            h.monthly_target_minor::text, h.created_at,
            hm.role, hm.relationship_label, hm.can_remit, hm.can_allocate, hm.can_spend, hm.can_manage_members
     FROM household_members hm
     JOIN households h ON h.id = hm.household_id
     WHERE hm.user_id = $1 AND hm.status = 'ACTIVE'
     ORDER BY h.created_at ASC`,
    [auth.user.id],
  );

  return NextResponse.json({ households: res.rows });
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const parsed = createHouseholdSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid household payload." },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const monthlyTargetMinor = parseMajorToMinor(input.monthlyTargetInr);
    if (monthlyTargetMinor < 0n) {
      return NextResponse.json({ error: "Monthly target cannot be negative." }, { status: 400 });
    }

    const household = await withTransaction(async (client) => {
      const hhRes = await client.query<{ id: string; name: string }>(
        `INSERT INTO households (name, base_currency, primary_corridor, monthly_target_minor, created_by)
         VALUES ($1, 'INR', $2, $3, $4) RETURNING id, name`,
        [input.name, input.primaryCorridor, monthlyTargetMinor.toString(), auth.user.id],
      );
      const householdId = hhRes.rows[0].id;

      await client.query(
        `INSERT INTO household_members (
           household_id, user_id, role, relationship_label,
           can_remit, can_allocate, can_spend, can_manage_members
         ) VALUES ($1, $2, 'HOUSEHOLD_ADMIN', $3, TRUE, TRUE, TRUE, TRUE)`,
        [householdId, auth.user.id, input.relationshipLabel],
      );

      const walletRes = await client.query<{ id: string }>(
        `INSERT INTO wallets (household_id, currency) VALUES ($1, 'INR') RETURNING id`,
        [householdId],
      );
      const walletId = walletRes.rows[0].id;

      await client.query(
        `INSERT INTO wallet_accounts (wallet_id, account_type, owner_user_id, label, currency)
         VALUES ($1, 'HOUSEHOLD_POOL', $2, $3, 'INR')`,
        [walletId, auth.user.id, `${input.name} INR Pool`],
      );

      await client.query(
        `INSERT INTO ledger_accounts (household_id, code, name, account_class, entity_type, currency)
         VALUES ($1, 'EXT_FUNDING', 'External Remittance Funding Clearing', 'EQUITY', 'EXTERNAL_FUNDING', 'INR')`,
        [householdId],
      );
      await client.query(
        `INSERT INTO ledger_accounts (household_id, code, name, account_class, entity_type, entity_id, currency)
         VALUES ($1, 'POOL_INR', 'Unallocated Household INR Pool', 'ASSET', 'HOUSEHOLD_POOL', $2, 'INR')`,
        [householdId, walletId],
      );
      await client.query(
        `INSERT INTO ledger_accounts (household_id, code, name, account_class, entity_type, currency)
         VALUES ($1, 'EXPENSE_SINK', 'Domestic Merchant & Bill Outflows', 'EXPENSE', 'EXPENSE_SINK', 'INR')`,
        [householdId],
      );

      for (let i = 0; i < DEFAULT_INDIA_ENVELOPES.length; i++) {
        const def = DEFAULT_INDIA_ENVELOPES[i];
        const ledgerAccRes = await client.query<{ id: string }>(
          `INSERT INTO ledger_accounts (household_id, code, name, account_class, entity_type, currency)
           VALUES ($1, $2, $3, 'ASSET', 'ENVELOPE', 'INR') RETURNING id`,
          [
            householdId,
            `ENV_${def.slug.toUpperCase().replace(/-/g, "_")}`,
            `${def.name} Envelope`,
          ],
        );
        await client.query(
          `INSERT INTO envelopes (
             household_id, wallet_id, ledger_account_id, slug, name, category,
             is_default, monthly_budget_minor, auto_split_bps, sort_order, created_by
           ) VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7, $8, $9, $10)`,
          [
            householdId,
            walletId,
            ledgerAccRes.rows[0].id,
            def.slug,
            def.name,
            def.category,
            def.defaultMonthlyBudgetMinor.toString(),
            def.defaultAutoSplitBps,
            i + 1,
            auth.user.id,
          ],
        );
      }

      await client.query(
        `INSERT INTO audit_logs (household_id, actor_user_id, action, entity_type, entity_id, metadata_json)
         VALUES ($1, $2, 'HOUSEHOLD_CREATED', 'HOUSEHOLD', $3, $4::jsonb)`,
        [
          householdId,
          auth.user.id,
          householdId,
          JSON.stringify({ name: input.name, corridor: input.primaryCorridor }),
        ],
      );

      return { id: householdId, name: hhRes.rows[0].name, walletId };
    });

    return NextResponse.json({ household }, { status: 201 });
  } catch (err) {
    console.error("[api/households POST]", err);
    return NextResponse.json({ error: "Failed to create household." }, { status: 500 });
  }
}
