export interface HouseholdOption {
  id: string;
  name: string;
  primary_corridor: string;
  role: string;
  relationship_label: string;
  can_remit: boolean;
  can_allocate: boolean;
  can_spend: boolean;
  can_manage_members: boolean;
}

export interface DashboardEnvelope {
  id: string;
  slug: string;
  name: string;
  category: string;
  is_default: boolean;
  monthly_budget_minor: string;
  spending_limit_minor: string | null;
  auto_split_bps: number;
  is_locked: boolean;
  balance_minor: string;
  month_spent_minor: string;
}

export interface DashboardRemittance {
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
}

export interface DashboardExpense {
  id: string;
  envelope_id: string;
  envelope_name: string;
  merchant_name: string;
  category: string;
  amount_minor: string;
  currency: string;
  payment_method: string;
  payment_reference: string | null;
  note: string | null;
  incurred_at: string;
  spent_by_name: string;
  receipt_id: string | null;
}

export interface DashboardObligation {
  id: string;
  envelope_id: string | null;
  envelope_name: string | null;
  title: string;
  obligation_type: string;
  provider_name: string | null;
  consumer_reference: string | null;
  expected_amount_minor: string;
  currency: string;
  frequency: string;
  next_due_date: string;
  status: string;
  last_paid_at: string | null;
}

export interface DashboardGoal {
  id: string;
  envelope_id: string | null;
  envelope_name: string | null;
  title: string;
  target_amount_minor: string;
  current_amount_minor: string;
  target_date: string | null;
  status: string;
}

export interface DashboardBeneficiary {
  id: string;
  full_name: string;
  relationship: string;
  phone_number: string;
  email: string | null;
  kyc_status: string;
  bank_account_id: string | null;
  bank_name: string | null;
  bank_code: string | null;
  ifsc_code: string | null;
  branch_name: string | null;
  account_number_masked: string | null;
  account_type: string | null;
  upi_vpa: string | null;
}

export interface DashboardReceipt {
  id: string;
  merchant_name: string | null;
  gstin: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  subtotal_minor: string | null;
  cgst_minor: string | null;
  sgst_minor: string | null;
  igst_minor: string | null;
  total_amount_minor: string | null;
  suggested_category: string | null;
  suggested_envelope: string | null;
  confidence: string;
  requires_review: boolean;
  status: string;
  extraction_model: string;
  created_at: string;
}

export interface DashboardData {
  household: {
    id: string;
    name: string;
    base_currency: string;
    primary_corridor: string;
    monthly_target_minor: string;
  };
  membership: {
    role: string;
    relationshipLabel: string;
    canRemit: boolean;
    canAllocate: boolean;
    canSpend: boolean;
    canManageMembers: boolean;
  };
  summary: {
    unallocatedPoolMinor: string;
    allocatedBalanceMinor: string;
    availableHouseholdBalanceMinor: string;
    totalReceivedInrMinor: string;
    totalSpentAllTimeMinor: string;
    monthlyHouseholdExpenditureMinor: string;
    pendingTransfersCount: number;
    pendingTransfersInrMinor: string;
    remittedByCurrency: Record<string, string>;
  };
  members: Array<{
    id: string;
    user_id: string;
    role: string;
    relationship_label: string;
    full_name: string;
    email: string;
    country_code: string;
    residency_status: string;
    month_spent_minor: string;
    monthly_spend_limit_minor: string | null;
  }>;
  envelopes: DashboardEnvelope[];
  remittances: DashboardRemittance[];
  expenses: DashboardExpense[];
  spendingByCategory: Array<{ category: string; totalMinor: string }>;
  obligations: DashboardObligation[];
  goals: DashboardGoal[];
  beneficiaries: DashboardBeneficiary[];
  receipts: DashboardReceipt[];
  indicativeRates: Array<{
    source_currency: string;
    destination_currency: string;
    rate: string;
    rate_type: string;
  }>;
  complianceRecords: Array<{
    id: string;
    kyc_status: string;
    aml_status: string;
    sanctions_status: string;
    fema_purpose_code: string | null;
    is_simulated: boolean;
    provider_compliance_ref: string | null;
    reviewer_notes: string | null;
    created_at: string;
  }>;
  auditLogs: Array<{
    id: string;
    action: string;
    entity_type: string;
    entity_id: string | null;
    actor_name: string | null;
    created_at: string;
    metadata_json: Record<string, unknown>;
  }>;
}

/** Exact integer minor-unit formatting (no float arithmetic). */
export function formatMinor(minorStr: string | number | bigint, currency = "INR"): string {
  const raw = typeof minorStr === "bigint" ? minorStr : BigInt(String(minorStr || "0"));
  const neg = raw < 0n;
  const abs = neg ? -raw : raw;
  const whole = (abs / 100n).toString();
  const frac = (abs % 100n).toString().padStart(2, "0");

  let grouped = whole;
  if (currency === "INR" && whole.length > 3) {
    const last3 = whole.slice(-3);
    const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    grouped = `${rest},${last3}`;
  } else {
    grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  const sym = currency === "INR" ? "₹" : currency === "USD" ? "$" : `${currency} `;
  return `${neg ? "-" : ""}${sym}${grouped}.${frac}`;
}

export function formatMinorParts(
  minorStr: string | number | bigint,
  currency = "INR",
): { prefix: string; whole: string; cents: string } {
  const raw = typeof minorStr === "bigint" ? minorStr : BigInt(String(minorStr || "0"));
  const neg = raw < 0n;
  const abs = neg ? -raw : raw;
  const wholeDigits = (abs / 100n).toString();
  const frac = (abs % 100n).toString().padStart(2, "0");

  let grouped = wholeDigits;
  if (currency === "INR" && wholeDigits.length > 3) {
    const last3 = wholeDigits.slice(-3);
    const rest = wholeDigits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    grouped = `${rest},${last3}`;
  } else {
    grouped = wholeDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  const sym = currency === "INR" ? "₹" : currency === "USD" ? "$" : `${currency} `;
  return {
    prefix: `${neg ? "-" : ""}${sym}`,
    whole: grouped,
    cents: frac,
  };
}

export function formatIstDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}
