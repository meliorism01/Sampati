import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(
  path.resolve(process.cwd(), "web", "package.json"),
);
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

const repoRoot = path.resolve(import.meta.dirname, "..");
loadEnvFile(path.join(repoRoot, "web", ".env.local"));
loadEnvFile(path.join(repoRoot, ".env"));

const databaseUrl =
  process.env.DATABASE_URL ||
  "postgresql://sobre:sobre_dev@127.0.0.1:5433/sobre_in";

const DEFAULT_ENVELOPES = [
  { slug: "household-essentials", name: "Household Essentials", category: "Household Essentials", budgetMinor: 1500000, bps: 1500 },
  { slug: "groceries", name: "Groceries", category: "Groceries", budgetMinor: 1800000, bps: 2000 },
  { slug: "education", name: "Education", category: "Education", budgetMinor: 1500000, bps: 1500 },
  { slug: "healthcare", name: "Healthcare", category: "Healthcare", budgetMinor: 1000000, bps: 1000 },
  { slug: "rent-and-housing", name: "Rent and Housing", category: "Rent and Housing", budgetMinor: 2500000, bps: 1500 },
  { slug: "utilities", name: "Utilities", category: "Utilities", budgetMinor: 600000, bps: 500 },
  { slug: "insurance", name: "Insurance", category: "Insurance", budgetMinor: 500000, bps: 500 },
  { slug: "emis-and-loans", name: "EMIs and Loans", category: "EMIs and Loans", budgetMinor: 1200000, bps: 0 },
  { slug: "transportation", name: "Transportation", category: "Transportation", budgetMinor: 400000, bps: 0 },
  { slug: "emergency-fund", name: "Emergency Fund", category: "Emergency Fund", budgetMinor: 1000000, bps: 500 },
  { slug: "savings", name: "Savings", category: "Savings", budgetMinor: 1500000, bps: 1000 },
  { slug: "personal-expenses", name: "Personal Expenses", category: "Personal Expenses", budgetMinor: 500000, bps: 0 },
  { slug: "property-maintenance", name: "Property Maintenance", category: "Property Maintenance", budgetMinor: 400000, bps: 0 },
  { slug: "other", name: "Other Custom Categories", category: "Other", budgetMinor: 300000, bps: 0 },
];

const pool = new Pool({ connectionString: databaseUrl });

async function postBalancedTx(client, { householdId, txType, referenceType, referenceId, idempotencyKey, description, createdBy, entries }) {
  const existing = await client.query(
    "SELECT id FROM ledger_transactions WHERE idempotency_key = $1",
    [idempotencyKey],
  );
  if (existing.rows.length > 0) return existing.rows[0].id;

  let totalDebit = 0n;
  let totalCredit = 0n;
  for (const e of entries) {
    totalDebit += BigInt(e.debitMinor || 0);
    totalCredit += BigInt(e.creditMinor || 0);
  }
  if (totalDebit !== totalCredit || totalDebit <= 0n) {
    throw new Error(`Unbalanced ledger tx ${idempotencyKey}: debit=${totalDebit}, credit=${totalCredit}`);
  }

  const txRes = await client.query(
    `INSERT INTO ledger_transactions (household_id, tx_type, status, reference_type, reference_id, idempotency_key, description, created_by)
     VALUES ($1, $2, 'POSTED', $3, $4, $5, $6, $7)
     RETURNING id`,
    [householdId, txType, referenceType || null, referenceId || null, idempotencyKey, description, createdBy || null],
  );
  const txId = txRes.rows[0].id;

  for (const e of entries) {
    await client.query(
      `INSERT INTO ledger_entries (transaction_id, ledger_account_id, debit_minor, credit_minor, currency)
       VALUES ($1, $2, $3, $4, 'INR')`,
      [txId, e.accountId, String(e.debitMinor || 0), String(e.creditMinor || 0)],
    );
  }
  return txId;
}

try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const existingHousehold = await client.query(
      "SELECT id FROM households WHERE name = 'Sharma Family Household'",
    );
    if (existingHousehold.rows.length > 0) {
      console.log("[seed] Sharma Family Household already seeded; skipping.");
      await client.query("COMMIT");
      process.exit(0);
    }

    const demoPwHash = await bcrypt.hash("SobreDemo@2026", 10);

    // 1. Seed Users (NRI Sender in US, Indian Recipient, Dependant)
    const arjunRes = await client.query(
      `INSERT INTO users (email, password_hash, primary_role)
       VALUES ('arjun.sharma@sobre.in', $1, 'NRI_SENDER') RETURNING id`,
      [demoPwHash],
    );
    const arjunId = arjunRes.rows[0].id;
    await client.query(
      `INSERT INTO user_profiles (user_id, full_name, phone_number, country_code, residency_status, preferred_currency)
       VALUES ($1, 'Arjun Sharma', '+14155550142', 'US', 'NRI', 'USD')`,
      [arjunId],
    );
    await client.query(
      `INSERT INTO auth_identities (user_id, provider, provider_subject) VALUES ($1, 'LOCAL_PASSWORD', 'arjun.sharma@sobre.in')`,
      [arjunId],
    );

    const meeraRes = await client.query(
      `INSERT INTO users (email, password_hash, primary_role)
       VALUES ('meera.sharma@sobre.in', $1, 'INDIAN_RECIPIENT') RETURNING id`,
      [demoPwHash],
    );
    const meeraId = meeraRes.rows[0].id;
    await client.query(
      `INSERT INTO user_profiles (user_id, full_name, phone_number, country_code, residency_status, preferred_currency)
       VALUES ($1, 'Meera Sharma', '+919820112233', 'IN', 'RESIDENT_INDIAN', 'INR')`,
      [meeraId],
    );
    await client.query(
      `INSERT INTO auth_identities (user_id, provider, provider_subject) VALUES ($1, 'LOCAL_PASSWORD', 'meera.sharma@sobre.in')`,
      [meeraId],
    );

    const rohanRes = await client.query(
      `INSERT INTO users (email, password_hash, primary_role)
       VALUES ('rohan.sharma@sobre.in', $1, 'DEPENDANT') RETURNING id`,
      [demoPwHash],
    );
    const rohanId = rohanRes.rows[0].id;
    await client.query(
      `INSERT INTO user_profiles (user_id, full_name, phone_number, country_code, residency_status, preferred_currency)
       VALUES ($1, 'Rohan Sharma', '+919820445566', 'IN', 'RESIDENT_INDIAN', 'INR')`,
      [rohanId],
    );
    await client.query(
      `INSERT INTO auth_identities (user_id, provider, provider_subject) VALUES ($1, 'LOCAL_PASSWORD', 'rohan.sharma@sobre.in')`,
      [rohanId],
    );

    // 2. Household & Members
    const hhRes = await client.query(
      `INSERT INTO households (name, base_currency, primary_corridor, monthly_target_minor, created_by)
       VALUES ('Sharma Family Household', 'INR', 'US_IN', 15000000, $1) RETURNING id`,
      [arjunId],
    );
    const householdId = hhRes.rows[0].id;

    await client.query(
      `INSERT INTO household_members (household_id, user_id, role, relationship_label, can_remit, can_allocate, can_spend, can_manage_members, monthly_spend_limit_minor)
       VALUES
         ($1, $2, 'HOUSEHOLD_ADMIN', 'Son (NRI Sender - San Francisco)', TRUE, TRUE, TRUE, TRUE, NULL),
         ($1, $3, 'INDIAN_RECIPIENT', 'Mother (Bengaluru)', FALSE, TRUE, TRUE, TRUE, 10000000),
         ($1, $4, 'DEPENDANT', 'Younger Brother (Student)', FALSE, FALSE, TRUE, FALSE, 1500000)`,
      [householdId, arjunId, meeraId, rohanId],
    );

    // 3. Wallet & Ledger System Accounts
    const walletRes = await client.query(
      `INSERT INTO wallets (household_id, currency) VALUES ($1, 'INR') RETURNING id`,
      [householdId],
    );
    const walletId = walletRes.rows[0].id;

    await client.query(
      `INSERT INTO wallet_accounts (wallet_id, account_type, owner_user_id, label, currency)
       VALUES ($1, 'HOUSEHOLD_POOL', $2, 'Sharma Primary INR Pool', 'INR')`,
      [walletId, arjunId],
    );

    const extFundingAcc = (
      await client.query(
        `INSERT INTO ledger_accounts (household_id, code, name, account_class, entity_type, currency)
         VALUES ($1, 'EXT_FUNDING', 'External Remittance Funding Clearing', 'EQUITY', 'EXTERNAL_FUNDING', 'INR') RETURNING id`,
        [householdId],
      )
    ).rows[0].id;

    const poolAcc = (
      await client.query(
        `INSERT INTO ledger_accounts (household_id, code, name, account_class, entity_type, entity_id, currency)
         VALUES ($1, 'POOL_INR', 'Unallocated Household INR Pool', 'ASSET', 'HOUSEHOLD_POOL', $2, 'INR') RETURNING id`,
        [householdId, walletId],
      )
    ).rows[0].id;

    const expenseSinkAcc = (
      await client.query(
        `INSERT INTO ledger_accounts (household_id, code, name, account_class, entity_type, currency)
         VALUES ($1, 'EXPENSE_SINK', 'Domestic Merchant & Bill Outflows', 'EXPENSE', 'EXPENSE_SINK', 'INR') RETURNING id`,
        [householdId],
      )
    ).rows[0].id;

    // 4. Create 14 Default Indian Envelopes + Ledger Accounts
    const envelopeMap = {};
    for (let i = 0; i < DEFAULT_ENVELOPES.length; i++) {
      const def = DEFAULT_ENVELOPES[i];
      const envLedgerAcc = (
        await client.query(
          `INSERT INTO ledger_accounts (household_id, code, name, account_class, entity_type, currency)
           VALUES ($1, $2, $3, 'ASSET', 'ENVELOPE', 'INR') RETURNING id`,
          [householdId, `ENV_${def.slug.toUpperCase().replace(/-/g, "_")}`, `${def.name} Envelope`],
        )
      ).rows[0].id;

      const envRes = await client.query(
        `INSERT INTO envelopes (household_id, wallet_id, ledger_account_id, slug, name, category, is_default, monthly_budget_minor, auto_split_bps, sort_order, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7, $8, $9, $10) RETURNING id`,
        [householdId, walletId, envLedgerAcc, def.slug, def.name, def.category, def.budgetMinor, def.bps, i + 1, arjunId],
      );
      envelopeMap[def.slug] = { id: envRes.rows[0].id, ledgerAccountId: envLedgerAcc };
    }

    // 5. Provider Configurations & Exchange Rates (SANDBOX)
    await client.query(
      `INSERT INTO provider_configurations (provider_code, display_name, mode, supported_corridors, config_json)
       VALUES
         ('sandbox-remit-in', 'Sobre Sandbox Remittance Adapter (US/UAE -> IN)', 'SANDBOX', '["US_IN", "AE_IN"]'::jsonb, '{"label":"SANDBOX SIMULATION ONLY"}'::jsonb)
       ON CONFLICT (provider_code) DO NOTHING`,
    );

    await client.query(
      `INSERT INTO exchange_rates (provider_code, source_currency, destination_currency, rate, rate_type, valid_until)
       VALUES
         ('sandbox-remit-in', 'USD', 'INR', 85.400000, 'INDICATIVE', NOW() + INTERVAL '30 days'),
         ('sandbox-remit-in', 'AED', 'INR', 23.250000, 'INDICATIVE', NOW() + INTERVAL '30 days')`,
    );

    // 6. Funding Sources & Beneficiaries (India IFSC)
    const usFundingId = (
      await client.query(
        `INSERT INTO funding_sources (user_id, country_code, currency, method_type, institution_name, account_last4, is_verified, is_sandbox)
         VALUES ($1, 'US', 'USD', 'ACH', 'Chase Checking (Sandbox)', '4821', TRUE, TRUE) RETURNING id`,
        [arjunId],
      )
    ).rows[0].id;

    const benMeeraId = (
      await client.query(
        `INSERT INTO beneficiaries (household_id, user_id, full_name, relationship, phone_number, email, country_code, kyc_status, created_by)
         VALUES ($1, $2, 'Meera Sharma', 'Mother', '+919820112233', 'meera.sharma@sobre.in', 'IN', 'SIMULATED_VERIFIED', $3) RETURNING id`,
        [householdId, meeraId, arjunId],
      )
    ).rows[0].id;

    const bankMeeraId = (
      await client.query(
        `INSERT INTO bank_accounts (beneficiary_id, bank_name, bank_code, ifsc_code, branch_name, account_number_masked, account_type, upi_vpa, is_primary)
         VALUES ($1, 'HDFC Bank', 'HDFC', 'HDFC0000240', 'Indiranagar, Bengaluru', 'XXXXXX7842', 'SAVINGS', 'meera.sharma@okhdfcbank', TRUE) RETURNING id`,
        [benMeeraId],
      )
    ).rows[0].id;

    // 7. Sample Completed US->India Sandbox Remittance + Balanced Ledger Entries
    const q1Id = (
      await client.query(
        `INSERT INTO remittance_quotes (
           household_id, requested_by, provider_code, provider_quote_ref,
           source_country, destination_country, source_currency, destination_currency,
           funding_method, payout_method, send_amount_minor, transfer_fee_minor,
           additional_charges_minor, exchange_rate, rate_type, recipient_amount_minor,
           is_sandbox, expires_at
         ) VALUES (
           $1, $2, 'sandbox-remit-in', 'SBX-Q-USIN-1001',
           'US', 'IN', 'USD', 'INR',
           'ACH', 'IMPS', 150000, 499, 0, 85.400000, 'EXECUTABLE', 12767385,
           TRUE, NOW() + INTERVAL '15 minutes'
         ) RETURNING id`,
        [householdId, arjunId],
      )
    ).rows[0].id;

    const rem1Id = (
      await client.query(
        `INSERT INTO remittances (
           household_id, sender_user_id, beneficiary_id, bank_account_id, funding_source_id, quote_id,
           provider_code, provider_transfer_ref, corridor, source_currency, destination_currency,
           send_amount_minor, fee_minor, exchange_rate, recipient_amount_minor,
           fema_purpose_code, funding_method, payout_method, status, compliance_status,
           idempotency_key, is_sandbox, initiated_at, completed_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           'sandbox-remit-in', 'SBX-TX-USIN-1001', 'US_IN', 'USD', 'INR',
           150000, 499, 85.400000, 12767385,
           'P1301', 'ACH', 'IMPS', 'COMPLETED', 'SIMULATED_APPROVED',
           'seed-remit-us-in-1001', TRUE, NOW() - INTERVAL '4 days', NOW() - INTERVAL '4 days'
         ) RETURNING id`,
        [householdId, arjunId, benMeeraId, bankMeeraId, usFundingId, q1Id],
      )
    ).rows[0].id;

    const settleTxId = await postBalancedTx(client, {
      householdId,
      txType: "REMITTANCE_SETTLEMENT",
      referenceType: "REMITTANCE",
      referenceId: rem1Id,
      idempotencyKey: "seed-settle-us-in-1001",
      description: "Sandbox US->IN Remittance Settlement ($1,500.00 -> ₹1,27,673.85)",
      createdBy: arjunId,
      entries: [
        { accountId: poolAcc, debitMinor: 12767385n },
        { accountId: extFundingAcc, creditMinor: 12767385n },
      ],
    });
    await client.query("UPDATE remittances SET ledger_transaction_id = $1 WHERE id = $2", [settleTxId, rem1Id]);

    // 8. Sample Envelope Allocations (₹1,05,000 allocated across key envelopes; ₹22,673.85 unallocated in pool)
    const allocs = [
      { slug: "groceries", amount: 1800000n, note: "Monthly groceries allocation" },
      { slug: "education", amount: 1500000n, note: "Rohan semester fees & books" },
      { slug: "healthcare", amount: 1200000n, note: "Parents health & pharmacy" },
      { slug: "rent-and-housing", amount: 2500000n, note: "Monthly home rent" },
      { slug: "utilities", amount: 600000n, note: "BESCOM electricity, Cauvery water & fiber" },
      { slug: "emis-and-loans", amount: 1200000n, note: "Home loan EMI" },
      { slug: "emergency-fund", amount: 700000n, note: "Family emergency cushion" },
      { slug: "savings", amount: 1000000n, note: "Long-term family savings" },
    ];
    for (const a of allocs) {
      const txId = await postBalancedTx(client, {
        householdId,
        txType: "ENVELOPE_ALLOCATION",
        referenceType: "ENVELOPE",
        referenceId: envelopeMap[a.slug].id,
        idempotencyKey: `seed-alloc-${a.slug}`,
        description: a.note,
        createdBy: arjunId,
        entries: [
          { accountId: envelopeMap[a.slug].ledgerAccountId, debitMinor: a.amount },
          { accountId: poolAcc, creditMinor: a.amount },
        ],
      });
      await client.query(
        `INSERT INTO envelope_allocations (household_id, envelope_id, allocation_type, amount_minor, ledger_transaction_id, note, created_by)
         VALUES ($1, $2, 'MONTHLY', $3, $4, $5, $6)`,
        [householdId, envelopeMap[a.slug].id, String(a.amount), txId, a.note, arjunId],
      );
    }

    // 9. Sample Domestic Expenses & Verified GST Receipt
    const sampleReceiptId = (
      await client.query(
        `INSERT INTO receipts (
           household_id, uploaded_by, sha256_hash, mime_type, merchant_name, gstin,
           invoice_number, invoice_date, currency, subtotal_minor, cgst_minor, sgst_minor,
           igst_minor, cess_minor, total_amount_minor, payment_method, transaction_reference,
           suggested_category, suggested_envelope, confidence, requires_review, status,
           reviewed_by, reviewed_at
         ) VALUES (
           $1, $2, $3, 'image/jpeg', 'Apollo Pharmacy Indiranagar', '29AAACA5443N1Z4',
           'INV-BLR-8821', CURRENT_DATE - 2, 'INR', 200000, 18000, 18000, 0, 0, 236000,
           'UPI', 'UPI/435189201123', 'Healthcare', 'Healthcare', 0.960, FALSE, 'CONFIRMED',
           $2, NOW() - INTERVAL '2 days'
         ) RETURNING id`,
        [householdId, meeraId, crypto.createHash("sha256").update("seed-apollo-receipt").digest("hex")],
      )
    ).rows[0].id;

    await client.query(
      `INSERT INTO receipt_line_items (receipt_id, description, quantity, unit_price_minor, line_total_minor, category)
       VALUES
         ($1, 'BP & Diabetes Monthly Medication', 1, 165000, 165000, 'Healthcare'),
         ($1, 'Vitamin D3 & Calcium Supplements', 1, 35000, 35000, 'Healthcare')`,
      [sampleReceiptId],
    );

    const expenses = [
      { slug: "groceries", by: meeraId, merchant: "BigBasket Fresh Bengaluru", cat: "Groceries", amount: 425000n, method: "UPI", ref: "UPI/435100293841", note: "Weekly vegetables, rice, dal & dairy", receiptId: null },
      { slug: "healthcare", by: meeraId, merchant: "Apollo Pharmacy Indiranagar", cat: "Healthcare", amount: 236000n, method: "UPI", ref: "UPI/435189201123", note: "Monthly prescription & supplements", receiptId: sampleReceiptId },
      { slug: "utilities", by: meeraId, merchant: "BESCOM Electricity Bill", cat: "Utilities", amount: 284000n, method: "BBPS_UPI", ref: "BBPS/99281726", note: "Monthly electricity bill", receiptId: null },
      { slug: "education", by: rohanId, merchant: "Sapna Book House", cat: "Education", amount: 195000n, method: "UPI", ref: "UPI/435211009911", note: "Engineering textbooks & lab manual", receiptId: null },
    ];
    for (let i = 0; i < expenses.length; i++) {
      const ex = expenses[i];
      const txId = await postBalancedTx(client, {
        householdId,
        txType: "HOUSEHOLD_EXPENSE",
        referenceType: "ENVELOPE",
        referenceId: envelopeMap[ex.slug].id,
        idempotencyKey: `seed-expense-${i + 1}`,
        description: `${ex.merchant}: ${ex.note}`,
        createdBy: ex.by,
        entries: [
          { accountId: expenseSinkAcc, debitMinor: ex.amount },
          { accountId: envelopeMap[ex.slug].ledgerAccountId, creditMinor: ex.amount },
        ],
      });
      await client.query(
        `INSERT INTO expense_records (household_id, envelope_id, spent_by, receipt_id, ledger_transaction_id, merchant_name, category, amount_minor, payment_method, payment_reference, note, incurred_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW() - ($12 || ' days')::interval)`,
        [householdId, envelopeMap[ex.slug].id, ex.by, ex.receiptId, txId, ex.merchant, ex.cat, String(ex.amount), ex.method, ex.ref, ex.note, String(i + 1)],
      );
    }

    // 10. Recurring Obligations & Financial Goals
    await client.query(
      `INSERT INTO recurring_obligations (household_id, envelope_id, title, obligation_type, provider_name, consumer_reference, expected_amount_minor, frequency, next_due_date, status, created_by)
       VALUES
         ($1, $2, 'BESCOM Electricity Bill', 'ELECTRICITY', 'BESCOM', 'KA-BLR-9928102', 290000, 'MONTHLY', CURRENT_DATE + 5, 'DUE_SOON', $5),
         ($1, $2, 'ACT Fibernet Broadband', 'INTERNET', 'ACT Fibernet', 'ACT-10293847', 117900, 'MONTHLY', CURRENT_DATE + 12, 'UPCOMING', $5),
         ($1, $3, 'Indiranagar Apartment Rent', 'RENT', 'Landlord (R. Nair)', 'RENT-2026', 2500000, 'MONTHLY', CURRENT_DATE + 15, 'UPCOMING', $6),
         ($1, $4, 'HDFC Home Loan EMI', 'LOAN_EMI', 'HDFC Ltd', 'LN-88392011', 1200000, 'MONTHLY', CURRENT_DATE + 3, 'DUE_SOON', $6)`,
      [householdId, envelopeMap["utilities"].id, envelopeMap["rent-and-housing"].id, envelopeMap["emis-and-loans"].id, meeraId, arjunId],
    );

    await client.query(
      `INSERT INTO financial_goals (household_id, envelope_id, title, target_amount_minor, current_amount_minor, target_date, created_by)
       VALUES
         ($1, $2, 'Parents Medical Emergency Corpus', 30000000, 700000, CURRENT_DATE + 365, $4),
         ($1, $3, 'Rohan Final Year Tuition Reserve', 12000000, 1305000, CURRENT_DATE + 180, $4)`,
      [householdId, envelopeMap["emergency-fund"].id, envelopeMap["education"].id, arjunId],
    );

    // 11. Compliance Records & Audit Log
    await client.query(
      `INSERT INTO compliance_records (user_id, household_id, kyc_status, aml_status, sanctions_status, fema_purpose_code, consent_recorded_at, provider_compliance_ref, is_simulated, reviewer_notes)
       VALUES
         ($1, $3, 'SIMULATED_VERIFIED', 'SIMULATED_CLEAR', 'SIMULATED_CLEAR', 'P1301', NOW(), 'SBX-KYC-ARJUN-01', TRUE, 'Sandbox NRI sender profile for local development'),
         ($2, $3, 'SIMULATED_VERIFIED', 'SIMULATED_CLEAR', 'SIMULATED_CLEAR', 'P1301', NOW(), 'SBX-KYC-MEERA-01', TRUE, 'Sandbox Indian recipient profile for local development')`,
      [arjunId, meeraId, householdId],
    );

    await client.query(
      `INSERT INTO audit_logs (household_id, actor_user_id, action, entity_type, entity_id, metadata_json)
       VALUES ($1, $2, 'SEED_INITIALIZED', 'HOUSEHOLD', $3, '{"note":"Initial India NRI household seed applied"}'::jsonb)`,
      [householdId, arjunId, String(householdId)],
    );

    await client.query("COMMIT");
    console.log("[seed] Seeded Sharma Family Household, 3 demo users, 14 Indian envelopes, double-entry ledger, sandbox US->IN remittance, obligations & GST receipt.");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
