import { NextResponse } from "next/server";
import { query } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { id: householdId } = await context.params;
  const rbac = await requireHouseholdMembership(auth.user.id, householdId);
  if (!rbac.ok) return rbac.response;

  const [logsRes, ledgerRes] = await Promise.all([
    query(
      `SELECT al.id, al.action, al.entity_type, al.entity_id, al.metadata_json, al.created_at,
              p.full_name AS actor_name
       FROM audit_logs al
       LEFT JOIN user_profiles p ON p.user_id = al.actor_user_id
       WHERE al.household_id = $1
       ORDER BY al.created_at DESC
       LIMIT 100`,
      [householdId],
    ),
    query(
      `SELECT lt.id, lt.tx_type, lt.status, lt.description, lt.posted_at,
              json_agg(json_build_object(
                'account_code', la.code,
                'account_name', la.name,
                'debit_minor', le.debit_minor::text,
                'credit_minor', le.credit_minor::text
              )) AS entries
       FROM ledger_transactions lt
       JOIN ledger_entries le ON le.transaction_id = lt.id
       JOIN ledger_accounts la ON la.id = le.ledger_account_id
       WHERE lt.household_id = $1
       GROUP BY lt.id
       ORDER BY lt.posted_at DESC
       LIMIT 50`,
      [householdId],
    ),
  ]);

  return NextResponse.json({
    auditLogs: logsRes.rows,
    ledgerTransactions: ledgerRes.rows,
  });
}
