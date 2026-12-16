-- Sobre India NRI Family Financial Management Platform
-- Initial PostgreSQL 18 Schema (Double-Entry Ledger + Remittances + AI Receipts + Compliance)
-- All monetary amounts stored in exact minor units (BIGINT paise/cents/fils) or NUMERIC(18,8) for FX rates.
-- Never uses FLOAT/DOUBLE for monetary values.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ─── Migration Tracking ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 1. Users, Profiles, Auth Identities & Sessions ───────────────────
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  primary_role TEXT NOT NULL CHECK (primary_role IN ('NRI_SENDER', 'INDIAN_RECIPIENT', 'HOUSEHOLD_ADMIN', 'DEPENDANT')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone_number TEXT,
  country_code CHAR(2) NOT NULL DEFAULT 'IN',
  residency_status TEXT NOT NULL DEFAULT 'RESIDENT_INDIAN' CHECK (residency_status IN ('NRI', 'OCI', 'PIO', 'RESIDENT_INDIAN', 'OTHER')),
  preferred_currency CHAR(3) NOT NULL DEFAULT 'INR' CHECK (preferred_currency IN ('INR', 'USD', 'AED')),
  date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE auth_identities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('LOCAL_PASSWORD', 'WEBAUTHN_PASSKEY', 'STELLAR_PASSKEY')),
  provider_subject TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_subject)
);

CREATE TABLE sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  user_agent TEXT,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_sessions_user_active ON sessions(user_id, expires_at) WHERE revoked_at IS NULL;

-- ─── 2. Households, Members & Invitations ─────────────────────────────
CREATE TABLE households (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  base_currency CHAR(3) NOT NULL DEFAULT 'INR' CHECK (base_currency = 'INR'),
  primary_corridor TEXT NOT NULL DEFAULT 'US_IN',
  monthly_target_minor BIGINT NOT NULL DEFAULT 0 CHECK (monthly_target_minor >= 0),
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE household_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('NRI_SENDER', 'INDIAN_RECIPIENT', 'HOUSEHOLD_ADMIN', 'DEPENDANT')),
  relationship_label TEXT NOT NULL DEFAULT 'Family Member',
  can_remit BOOLEAN NOT NULL DEFAULT FALSE,
  can_allocate BOOLEAN NOT NULL DEFAULT FALSE,
  can_spend BOOLEAN NOT NULL DEFAULT TRUE,
  can_manage_members BOOLEAN NOT NULL DEFAULT FALSE,
  monthly_spend_limit_minor BIGINT CHECK (monthly_spend_limit_minor IS NULL OR monthly_spend_limit_minor >= 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'FROZEN', 'REMOVED')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (household_id, user_id)
);
CREATE INDEX idx_household_members_user ON household_members(user_id);

CREATE TABLE invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES users(id),
  invitee_email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('NRI_SENDER', 'INDIAN_RECIPIENT', 'HOUSEHOLD_ADMIN', 'DEPENDANT')),
  relationship_label TEXT NOT NULL DEFAULT 'Family Member',
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED')),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_by UUID REFERENCES users(id),
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_invitations_household ON invitations(household_id, status);

-- ─── 3. Wallets, Wallet Accounts, Envelopes & Allocations ─────────────
CREATE TABLE wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL UNIQUE REFERENCES households(id) ON DELETE CASCADE,
  currency CHAR(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  stellar_contract_id TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'FROZEN', 'CLOSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE wallet_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
  account_type TEXT NOT NULL CHECK (account_type IN ('HOUSEHOLD_POOL', 'MEMBER_SUBACCOUNT', 'REMITTANCE_TRANSIT', 'EXTERNAL_SETTLEMENT')),
  owner_user_id UUID REFERENCES users(id),
  label TEXT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_wallet_accounts_wallet ON wallet_accounts(wallet_id);

-- ─── 4. Double-Entry Financial Ledger ─────────────────────────────────
CREATE TABLE ledger_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID REFERENCES households(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  account_class TEXT NOT NULL CHECK (account_class IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('HOUSEHOLD_POOL', 'ENVELOPE', 'REMITTANCE_CLEARING', 'EXTERNAL_FUNDING', 'EXPENSE_SINK', 'GOAL_RESERVE')),
  entity_id UUID,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (household_id, code)
);
CREATE INDEX idx_ledger_accounts_entity ON ledger_accounts(entity_type, entity_id);

CREATE TABLE ledger_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID REFERENCES households(id) ON DELETE CASCADE,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('REMITTANCE_SETTLEMENT', 'ENVELOPE_ALLOCATION', 'ENVELOPE_TRANSFER', 'HOUSEHOLD_EXPENSE', 'OBLIGATION_PAYMENT', 'GOAL_CONTRIBUTION', 'REVERSAL', 'SEED_FUNDING')),
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('PENDING', 'POSTED', 'FAILED', 'REVERSED')),
  reference_type TEXT,
  reference_id UUID,
  idempotency_key TEXT UNIQUE,
  description TEXT NOT NULL,
  reversal_of_id UUID REFERENCES ledger_transactions(id),
  created_by UUID REFERENCES users(id),
  posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_ledger_tx_household ON ledger_transactions(household_id, posted_at DESC);

CREATE TABLE ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
  ledger_account_id UUID NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
  debit_minor BIGINT NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor BIGINT NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((debit_minor > 0 AND credit_minor = 0) OR (credit_minor > 0 AND debit_minor = 0))
);
CREATE INDEX idx_ledger_entries_account ON ledger_entries(ledger_account_id);
CREATE INDEX idx_ledger_entries_tx ON ledger_entries(transaction_id);

-- Enforce immutability of posted ledger entries
CREATE OR REPLACE FUNCTION prevent_ledger_entry_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Historical ledger entries are immutable; post a compensating reversal transaction instead.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_ledger_entries_immutable_update
  BEFORE UPDATE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_entry_mutation();

CREATE TRIGGER trg_ledger_entries_immutable_delete
  BEFORE DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_entry_mutation();

-- ─── 5. Envelopes & Allocations ───────────────────────────────────────
CREATE TABLE envelopes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
  ledger_account_id UUID NOT NULL REFERENCES ledger_accounts(id),
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  monthly_budget_minor BIGINT NOT NULL DEFAULT 0 CHECK (monthly_budget_minor >= 0),
  spending_limit_minor BIGINT CHECK (spending_limit_minor IS NULL OR spending_limit_minor >= 0),
  auto_split_bps INTEGER NOT NULL DEFAULT 0 CHECK (auto_split_bps >= 0 AND auto_split_bps <= 10000),
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (household_id, slug)
);
CREATE INDEX idx_envelopes_household ON envelopes(household_id, sort_order);

CREATE TABLE envelope_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  envelope_id UUID NOT NULL REFERENCES envelopes(id) ON DELETE CASCADE,
  allocation_type TEXT NOT NULL CHECK (allocation_type IN ('MONTHLY', 'ONE_TIME', 'AUTO_REMITTANCE', 'TRANSFER_IN')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  ledger_transaction_id UUID REFERENCES ledger_transactions(id),
  note TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 6. Beneficiaries, Bank Accounts & Funding Sources ────────────────
CREATE TABLE funding_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  country_code CHAR(2) NOT NULL CHECK (country_code IN ('US', 'AE', 'GB', 'CA', 'AU', 'SG', 'SA', 'IN')),
  currency CHAR(3) NOT NULL,
  method_type TEXT NOT NULL CHECK (method_type IN ('ACH', 'WIRE', 'DEBIT_CARD', 'UAE_BANK_TRANSFER', 'LOCAL_BANK_TRANSFER')),
  institution_name TEXT NOT NULL,
  account_last4 TEXT NOT NULL,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_sandbox BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE beneficiaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id),
  full_name TEXT NOT NULL,
  relationship TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  email TEXT,
  country_code CHAR(2) NOT NULL DEFAULT 'IN',
  kyc_status TEXT NOT NULL DEFAULT 'SIMULATED_VERIFIED' CHECK (kyc_status IN ('UNVERIFIED', 'PENDING', 'SIMULATED_VERIFIED', 'VERIFIED', 'REJECTED')),
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE bank_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  beneficiary_id UUID NOT NULL REFERENCES beneficiaries(id) ON DELETE CASCADE,
  bank_name TEXT NOT NULL,
  bank_code TEXT NOT NULL,
  ifsc_code TEXT NOT NULL CHECK (ifsc_code ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  branch_name TEXT,
  account_number_masked TEXT NOT NULL,
  account_type TEXT NOT NULL DEFAULT 'SAVINGS' CHECK (account_type IN ('SAVINGS', 'NRO', 'NRE', 'CURRENT')),
  upi_vpa TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 7. Provider Configs, FX, Quotes & Cross-Border Remittances ────────
CREATE TABLE provider_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_code TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('MOCK', 'SANDBOX', 'PRODUCTION')),
  supported_corridors JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE exchange_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_code TEXT NOT NULL,
  source_currency CHAR(3) NOT NULL,
  destination_currency CHAR(3) NOT NULL DEFAULT 'INR',
  rate NUMERIC(18, 6) NOT NULL CHECK (rate > 0),
  rate_type TEXT NOT NULL CHECK (rate_type IN ('INDICATIVE', 'EXECUTABLE')),
  valid_until TIMESTAMPTZ NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_exchange_rates_pair ON exchange_rates(source_currency, destination_currency, captured_at DESC);

CREATE TABLE remittance_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES users(id),
  provider_code TEXT NOT NULL,
  provider_quote_ref TEXT NOT NULL,
  source_country CHAR(2) NOT NULL,
  destination_country CHAR(2) NOT NULL DEFAULT 'IN',
  source_currency CHAR(3) NOT NULL,
  destination_currency CHAR(3) NOT NULL DEFAULT 'INR',
  funding_method TEXT NOT NULL,
  payout_method TEXT NOT NULL,
  send_amount_minor BIGINT NOT NULL CHECK (send_amount_minor > 0),
  transfer_fee_minor BIGINT NOT NULL DEFAULT 0 CHECK (transfer_fee_minor >= 0),
  additional_charges_minor BIGINT NOT NULL DEFAULT 0 CHECK (additional_charges_minor >= 0),
  exchange_rate NUMERIC(18, 6) NOT NULL CHECK (exchange_rate > 0),
  rate_type TEXT NOT NULL CHECK (rate_type IN ('INDICATIVE', 'EXECUTABLE')),
  recipient_amount_minor BIGINT NOT NULL CHECK (recipient_amount_minor > 0),
  is_sandbox BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE transfer_fees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id UUID NOT NULL REFERENCES remittance_quotes(id) ON DELETE CASCADE,
  fee_type TEXT NOT NULL CHECK (fee_type IN ('CORRIDOR_FEE', 'FX_SPREAD', 'PAYOUT_RAIL_FEE', 'GST_ON_FX')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency CHAR(3) NOT NULL,
  description TEXT
);

CREATE TABLE remittances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  sender_user_id UUID NOT NULL REFERENCES users(id),
  beneficiary_id UUID REFERENCES beneficiaries(id),
  bank_account_id UUID REFERENCES bank_accounts(id),
  funding_source_id UUID REFERENCES funding_sources(id),
  quote_id UUID NOT NULL REFERENCES remittance_quotes(id),
  provider_code TEXT NOT NULL,
  provider_transfer_ref TEXT NOT NULL,
  corridor TEXT NOT NULL,
  source_currency CHAR(3) NOT NULL,
  destination_currency CHAR(3) NOT NULL DEFAULT 'INR',
  send_amount_minor BIGINT NOT NULL CHECK (send_amount_minor > 0),
  fee_minor BIGINT NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
  exchange_rate NUMERIC(18, 6) NOT NULL CHECK (exchange_rate > 0),
  recipient_amount_minor BIGINT NOT NULL CHECK (recipient_amount_minor > 0),
  fema_purpose_code TEXT NOT NULL DEFAULT 'P1301',
  funding_method TEXT NOT NULL,
  payout_method TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'DRAFT', 'QUOTE_REQUESTED', 'QUOTED', 'COMPLIANCE_PENDING',
    'COMPLIANCE_APPROVED', 'TRANSFER_INITIATED', 'PROCESSING',
    'SETTLEMENT_PENDING', 'COMPLETED', 'FAILED', 'CANCELLED', 'REFUNDED'
  )),
  compliance_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (compliance_status IN ('PENDING', 'SIMULATED_APPROVED', 'MANUAL_REVIEW', 'REJECTED')),
  idempotency_key TEXT UNIQUE,
  ledger_transaction_id UUID REFERENCES ledger_transactions(id),
  is_sandbox BOOLEAN NOT NULL DEFAULT TRUE,
  failure_reason TEXT,
  initiated_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_remittances_household ON remittances(household_id, created_at DESC);
CREATE INDEX idx_remittances_status ON remittances(status);

CREATE TABLE payment_references (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  remittance_id UUID NOT NULL REFERENCES remittances(id) ON DELETE CASCADE,
  rail TEXT NOT NULL CHECK (rail IN ('ACH', 'WIRE', 'UAE_FTS', 'IMPS', 'NEFT', 'UPI', 'SANDBOX_SIM')),
  reference_number TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 8. Receipts, Line Items & Expenses ───────────────────────────────
CREATE TABLE receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL REFERENCES users(id),
  sha256_hash TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  merchant_name TEXT,
  gstin TEXT,
  invoice_number TEXT,
  invoice_date DATE,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  subtotal_minor BIGINT CHECK (subtotal_minor IS NULL OR subtotal_minor >= 0),
  cgst_minor BIGINT CHECK (cgst_minor IS NULL OR cgst_minor >= 0),
  sgst_minor BIGINT CHECK (sgst_minor IS NULL OR sgst_minor >= 0),
  igst_minor BIGINT CHECK (igst_minor IS NULL OR igst_minor >= 0),
  cess_minor BIGINT CHECK (cess_minor IS NULL OR cess_minor >= 0),
  total_amount_minor BIGINT CHECK (total_amount_minor IS NULL OR total_amount_minor >= 0),
  payment_method TEXT,
  transaction_reference TEXT,
  suggested_category TEXT,
  suggested_envelope TEXT,
  confidence NUMERIC(4, 3) NOT NULL DEFAULT 0.0 CHECK (confidence >= 0 AND confidence <= 1),
  requires_review BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (status IN ('PENDING_REVIEW', 'CONFIRMED', 'REJECTED')),
  extraction_model TEXT NOT NULL DEFAULT 'Qwen/Qwen3-VL-2B-Instruct',
  raw_ai_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  reviewed_by UUID REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (household_id, sha256_hash)
);

CREATE TABLE receipt_line_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id UUID NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  quantity NUMERIC(10, 3) NOT NULL DEFAULT 1,
  unit_price_minor BIGINT NOT NULL DEFAULT 0 CHECK (unit_price_minor >= 0),
  line_total_minor BIGINT NOT NULL DEFAULT 0 CHECK (line_total_minor >= 0),
  category TEXT
);

CREATE TABLE expense_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  envelope_id UUID NOT NULL REFERENCES envelopes(id) ON DELETE RESTRICT,
  spent_by UUID NOT NULL REFERENCES users(id),
  receipt_id UUID REFERENCES receipts(id),
  ledger_transaction_id UUID NOT NULL REFERENCES ledger_transactions(id),
  merchant_name TEXT NOT NULL,
  category TEXT NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  payment_method TEXT NOT NULL DEFAULT 'UPI',
  payment_reference TEXT,
  note TEXT,
  incurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_expenses_household ON expense_records(household_id, incurred_at DESC);
CREATE INDEX idx_expenses_envelope ON expense_records(envelope_id, incurred_at DESC);

-- ─── 9. Recurring Obligations & Financial Goals ───────────────────────
CREATE TABLE recurring_obligations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  envelope_id UUID REFERENCES envelopes(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  obligation_type TEXT NOT NULL CHECK (obligation_type IN (
    'ELECTRICITY', 'WATER', 'INTERNET', 'SCHOOL_COLLEGE_FEES',
    'RENT', 'INSURANCE', 'LOAN_EMI', 'MEDICAL', 'PROPERTY_MAINTENANCE', 'OTHER'
  )),
  provider_name TEXT,
  consumer_reference TEXT,
  expected_amount_minor BIGINT NOT NULL CHECK (expected_amount_minor > 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  frequency TEXT NOT NULL CHECK (frequency IN ('MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY', 'ONE_TIME')),
  next_due_date DATE NOT NULL,
  reminder_days_before INTEGER NOT NULL DEFAULT 5 CHECK (reminder_days_before >= 0),
  status TEXT NOT NULL DEFAULT 'UPCOMING' CHECK (status IN ('UPCOMING', 'DUE_SOON', 'OVERDUE', 'PAID', 'PAUSED')),
  last_paid_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_obligations_household_due ON recurring_obligations(household_id, next_due_date);

CREATE TABLE obligation_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id UUID NOT NULL REFERENCES recurring_obligations(id) ON DELETE CASCADE,
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  payment_reference TEXT NOT NULL,
  ledger_transaction_id UUID NOT NULL REFERENCES ledger_transactions(id),
  paid_by UUID NOT NULL REFERENCES users(id),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE financial_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  envelope_id UUID REFERENCES envelopes(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  target_amount_minor BIGINT NOT NULL CHECK (target_amount_minor > 0),
  current_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (current_amount_minor >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  target_date DATE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ACHIEVED', 'PAUSED')),
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 10. Notifications, Approvals, Compliance, Audit, Webhooks & Idempotency ──
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID REFERENCES households(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

CREATE TABLE approval_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES users(id),
  request_type TEXT NOT NULL CHECK (request_type IN ('LARGE_EXPENSE', 'ENVELOPE_UNLOCK', 'BUDGET_CHANGE', 'INTENT_ACTION', 'MEMBER_ROLE_CHANGE')),
  payload_json JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
  reviewed_by UUID REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE compliance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  household_id UUID REFERENCES households(id) ON DELETE CASCADE,
  remittance_id UUID REFERENCES remittances(id) ON DELETE CASCADE,
  kyc_status TEXT NOT NULL DEFAULT 'UNVERIFIED' CHECK (kyc_status IN ('UNVERIFIED', 'PENDING', 'SIMULATED_VERIFIED', 'VERIFIED', 'REJECTED')),
  aml_status TEXT NOT NULL DEFAULT 'CLEAR' CHECK (aml_status IN ('CLEAR', 'SIMULATED_CLEAR', 'FLAGGED', 'MANUAL_REVIEW', 'BLOCKED')),
  sanctions_status TEXT NOT NULL DEFAULT 'CLEAR' CHECK (sanctions_status IN ('CLEAR', 'SIMULATED_CLEAR', 'POTENTIAL_MATCH', 'BLOCKED')),
  fema_purpose_code TEXT,
  risk_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  consent_recorded_at TIMESTAMPTZ,
  provider_compliance_ref TEXT,
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  reviewer_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_compliance_user ON compliance_records(user_id);
CREATE INDEX idx_compliance_remittance ON compliance_records(remittance_id);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID REFERENCES households(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_household ON audit_logs(household_id, created_at DESC);

CREATE TABLE webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_code TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  processed_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED', 'PROCESSED', 'DUPLICATE_IGNORED', 'FAILED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider_code, provider_event_id)
);

CREATE TABLE idempotency_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_body JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (scope, idempotency_key)
);
