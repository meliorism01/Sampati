import { NextResponse } from "next/server";
import { query } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import { toMinorBigInt } from "@/lib/money";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { id: householdId } = await context.params;
  const rbac = await requireHouseholdMembership(auth.user.id, householdId);
  if (!rbac.ok) return rbac.response;

  const [
    hhRes,
    membersRes,
    poolBalRes,
    envRes,
    remitRes,
    expRes,
    obligRes,
    goalsRes,
    benRes,
    receiptsRes,
    ratesRes,
    complianceRes,
    auditRes,
  ] = await Promise.all([
    query(
      `SELECT id, name, base_currency, primary_corridor, monthly_target_minor::text, created_at
       FROM households WHERE id = $1`,
      [householdId],
    ),
    query(
      `SELECT hm.id, hm.user_id, hm.role, hm.relationship_label,
              hm.can_remit, hm.can_allocate, hm.can_spend, hm.can_manage_members,
              hm.monthly_spend_limit_minor::text, hm.status, hm.joined_at,
              u.email, p.full_name, p.phone_number, p.country_code, p.residency_status,
              COALESCE((
                SELECT SUM(er.amount_minor) FROM expense_records er
                WHERE er.household_id = hm.household_id
                  AND er.spent_by = hm.user_id
                  AND er.incurred_at >= date_trunc('month', NOW())
              ), 0)::text AS month_spent_minor
       FROM household_members hm
       JOIN users u ON u.id = hm.user_id
       JOIN user_profiles p ON p.user_id = u.id
       WHERE hm.household_id = $1
       ORDER BY hm.joined_at ASC`,
      [householdId],
    ),
    query<{ balance_minor: string }>(
      `SELECT COALESCE(SUM(le.debit_minor) - SUM(le.credit_minor), 0)::text AS balance_minor
       FROM ledger_accounts la
       LEFT JOIN ledger_entries le ON le.ledger_account_id = la.id
       WHERE la.household_id = $1 AND la.code = 'POOL_INR'`,
      [householdId],
    ),
    query<{
      id: string;
      slug: string;
      name: string;
      category: string;
      is_default: boolean;
      monthly_budget_minor: string;
      spending_limit_minor: string | null;
      auto_split_bps: number;
      is_locked: boolean;
      sort_order: number;
      balance_minor: string;
      month_spent_minor: string;
    }>(
      `SELECT e.id, e.slug, e.name, e.category, e.is_default,
              e.monthly_budget_minor::text, e.spending_limit_minor::text,
              e.auto_split_bps, e.is_locked, e.sort_order,
              COALESCE((
                SELECT SUM(le.debit_minor) - SUM(le.credit_minor)
                FROM ledger_entries le
                JOIN ledger_transactions lt ON lt.id = le.transaction_id
                WHERE le.ledger_account_id = e.ledger_account_id
                  AND lt.status IN ('POSTED', 'REVERSED')
              ), 0)::text AS balance_minor,
              COALESCE((
                SELECT SUM(er.amount_minor)
                FROM expense_records er
                WHERE er.envelope_id = e.id
                  AND er.incurred_at >= date_trunc('month', NOW())
              ), 0)::text AS month_spent_minor
       FROM envelopes e
       WHERE e.household_id = $1
       ORDER BY e.sort_order ASC, e.created_at ASC`,
      [householdId],
    ),
    query<{
      id: string;
      corridor: string;
      source_currency: string;
      destination_currency: string;
      send_amount_minor: string;
      fee_minor: string;
      exchange_rate: string;
      recipient_amount_minor: string;
      fema_purpose_code: string;
      funding_method: string;
      payout_method: string;
      status: string;
      compliance_status: string;
      provider_code: string;
      provider_transfer_ref: string;
      is_sandbox: boolean;
      created_at: string;
      completed_at: string | null;
      beneficiary_name: string | null;
    }>(
      `SELECT r.id, r.corridor, r.source_currency, r.destination_currency,
              r.send_amount_minor::text, r.fee_minor::text, r.exchange_rate::text,
              r.recipient_amount_minor::text, r.fema_purpose_code, r.funding_method,
              r.payout_method, r.status, r.compliance_status, r.provider_code,
              r.provider_transfer_ref, r.is_sandbox, r.created_at, r.completed_at,
              b.full_name AS beneficiary_name
       FROM remittances r
       LEFT JOIN beneficiaries b ON b.id = r.beneficiary_id
       WHERE r.household_id = $1
       ORDER BY r.created_at DESC
       LIMIT 30`,
      [householdId],
    ),
    query(
      `SELECT er.id, er.envelope_id, e.name AS envelope_name, er.merchant_name, er.category,
              er.amount_minor::text, er.currency, er.payment_method, er.payment_reference,
              er.note, er.incurred_at, p.full_name AS spent_by_name, er.receipt_id
       FROM expense_records er
       JOIN envelopes e ON e.id = er.envelope_id
       JOIN user_profiles p ON p.user_id = er.spent_by
       WHERE er.household_id = $1
       ORDER BY er.incurred_at DESC
       LIMIT 50`,
      [householdId],
    ),
    query(
      `SELECT ro.id, ro.envelope_id, e.name AS envelope_name, ro.title, ro.obligation_type,
              ro.provider_name, ro.consumer_reference, ro.expected_amount_minor::text,
              ro.currency, ro.frequency, ro.next_due_date, ro.status, ro.last_paid_at
       FROM recurring_obligations ro
       LEFT JOIN envelopes e ON e.id = ro.envelope_id
       WHERE ro.household_id = $1
       ORDER BY ro.next_due_date ASC`,
      [householdId],
    ),
    query(
      `SELECT fg.id, fg.envelope_id, e.name AS envelope_name, fg.title,
              fg.target_amount_minor::text, fg.current_amount_minor::text,
              fg.currency, fg.target_date, fg.status
       FROM financial_goals fg
       LEFT JOIN envelopes e ON e.id = fg.envelope_id
       WHERE fg.household_id = $1
       ORDER BY fg.created_at ASC`,
      [householdId],
    ),
    query(
      `SELECT b.id, b.full_name, b.relationship, b.phone_number, b.email, b.kyc_status,
              ba.id AS bank_account_id, ba.bank_name, ba.bank_code, ba.ifsc_code,
              ba.branch_name, ba.account_number_masked, ba.account_type, ba.upi_vpa
       FROM beneficiaries b
       LEFT JOIN bank_accounts ba ON ba.beneficiary_id = b.id AND ba.is_primary = TRUE
       WHERE b.household_id = $1
       ORDER BY b.created_at ASC`,
      [householdId],
    ),
    query(
      `SELECT id, merchant_name, gstin, invoice_number, invoice_date,
              subtotal_minor::text, cgst_minor::text, sgst_minor::text, igst_minor::text,
              total_amount_minor::text, suggested_category, suggested_envelope,
              confidence::text, requires_review, status, extraction_model, created_at
       FROM receipts
       WHERE household_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [householdId],
    ),
    query(
      `SELECT source_currency, destination_currency, rate::text, rate_type, valid_until
       FROM exchange_rates
       ORDER BY captured_at DESC
       LIMIT 10`,
    ),
    query(
      `SELECT id, user_id, remittance_id, kyc_status, aml_status, sanctions_status,
              fema_purpose_code, risk_flags, is_simulated, reviewer_notes, created_at
       FROM compliance_records
       WHERE household_id = $1 OR user_id = $2
       ORDER BY created_at DESC
       LIMIT 20`,
      [householdId, auth.user.id],
    ),
    query(
      `SELECT al.id, al.action, al.entity_type, al.entity_id, al.metadata_json, al.created_at,
              p.full_name AS actor_name
       FROM audit_logs al
       LEFT JOIN user_profiles p ON p.user_id = al.actor_user_id
       WHERE al.household_id = $1
       ORDER BY al.created_at DESC
       LIMIT 30`,
      [householdId],
    ),
  ]);

  const unallocatedPoolMinor = toMinorBigInt(poolBalRes.rows[0]?.balance_minor ?? "0");
  let allocatedEnvelopesBalanceMinor = 0n;
  let monthlySpentMinor = 0n;
  for (const e of envRes.rows) {
    allocatedEnvelopesBalanceMinor += toMinorBigInt(e.balance_minor);
    monthlySpentMinor += toMinorBigInt(e.month_spent_minor);
  }

  let totalReceivedInrMinor = 0n;
  let pendingTransfersCount = 0;
  let pendingTransfersInrMinor = 0n;
  const remittedByCurrency: Record<string, bigint> = {};

  for (const r of remitRes.rows) {
    const cur = r.source_currency;
    if (r.status === "COMPLETED") {
      totalReceivedInrMinor += toMinorBigInt(r.recipient_amount_minor);
      remittedByCurrency[cur] = (remittedByCurrency[cur] ?? 0n) + toMinorBigInt(r.send_amount_minor);
    } else if (!["FAILED", "CANCELLED", "REFUNDED"].includes(r.status)) {
      pendingTransfersCount += 1;
      pendingTransfersInrMinor += toMinorBigInt(r.recipient_amount_minor);
    }
  }

  const totalSpentAllTimeMinor = expRes.rows.reduce(
    (acc, x) => acc + toMinorBigInt(x.amount_minor),
    0n,
  );

  // Category spending distribution for analytics
  const categorySpendMap = new Map<string, bigint>();
  for (const x of expRes.rows) {
    const prev = categorySpendMap.get(x.category) ?? 0n;
    categorySpendMap.set(x.category, prev + toMinorBigInt(x.amount_minor));
  }
  const spendingByCategory = Array.from(categorySpendMap.entries()).map(
    ([category, totalMinor]) => ({
      category,
      totalMinor: totalMinor.toString(),
    }),
  );

  return NextResponse.json({
    household: hhRes.rows[0],
    membership: rbac.membership,
    summary: {
      unallocatedPoolMinor: unallocatedPoolMinor.toString(),
      allocatedBalanceMinor: allocatedEnvelopesBalanceMinor.toString(),
      availableHouseholdBalanceMinor: (
        unallocatedPoolMinor + allocatedEnvelopesBalanceMinor
      ).toString(),
      totalReceivedInrMinor: totalReceivedInrMinor.toString(),
      totalSpentAllTimeMinor: totalSpentAllTimeMinor.toString(),
      monthlyHouseholdExpenditureMinor: monthlySpentMinor.toString(),
      pendingTransfersCount,
      pendingTransfersInrMinor: pendingTransfersInrMinor.toString(),
      remittedByCurrency: Object.fromEntries(
        Object.entries(remittedByCurrency).map(([k, v]) => [k, v.toString()]),
      ),
    },
    members: membersRes.rows,
    envelopes: envRes.rows,
    remittances: remitRes.rows,
    expenses: expRes.rows,
    spendingByCategory,
    obligations: obligRes.rows,
    goals: goalsRes.rows,
    beneficiaries: benRes.rows,
    receipts: receiptsRes.rows,
    indicativeRates: ratesRes.rows,
    complianceRecords: complianceRes.rows,
    auditLogs: auditRes.rows,
  });
}
