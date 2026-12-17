# Remittance Provider Integration & Indian Regulatory Compliance

## 1. Corridor Coverage & Provider Evaluation

| Corridor | Currencies | Local Status | Eligible Funding / Payout Rails | Production Partner Requirements |
|---|---|---|---|---|
| **United States -> India** (`US_IN`) | USD -> INR | **SANDBOX_ACTIVE** (`sandbox-remit-in`) | Funding: ACH, Wire, Debit Card<br>Payout: IMPS, NEFT, Bank Transfer, UPI | Licensed US MSB / FinCEN registration + RBI AD Category-I / RDA tie-up (e.g., Wise Platform, Remitly, Nium, Payoneer, or Ripple/banking partner) |
| **UAE -> India** (`AE_IN`) | AED -> INR | **SANDBOX_ACTIVE** (`sandbox-remit-in`) | Funding: UAE Bank Transfer, Debit Card<br>Payout: IMPS, NEFT, Bank Transfer, UPI | CBUAE-licensed Exchange House / Bank API (e.g., Al Ansari, LuLu Exchange, Wise, Nium) + Indian correspondent bank |
| **UK, CA, AU, SG, SA -> India** | GBP/CAD/AUD/SGD/SAR -> INR | **PLANNED_CONFIGURABLE** | Local bank transfers -> IMPS / NEFT / UPI | Per-jurisdiction licensing and corridor adapter registration |

## 2. Regulatory & Compliance Responsibility Matrix

### India Regulatory Scope
- **RBI / FEMA (Foreign Exchange Management Act):** Inward personal remittances into India use RBI FEMA purpose codes (e.g., `P1301` Family Maintenance & Savings, `P1302` Education/Gift, `P1306` Medical Support) and must settle through an **Authorised Dealer (AD Category-I) Bank** or RBI-authorised Rupee Drawing Arrangement (RDA) / MTSS partner.
- **KYC / AML / Sanctions:** Sender CDD/EDD in origin jurisdiction (FinCEN BSA / CBUAE AML) and beneficiary verification in India (PAN/Aadhaar/bank account validation per RBI Master Direction on KYC).
- **Data Privacy & Retention:** Indian Digital Personal Data Protection Act (DPDPA) consent recording and PMLA transaction record retention (minimum 5 years).

### Responsibility Split
- **Sampati Application:** Captures explicit user consent, FEMA purpose code, household/beneficiary metadata, enforces RBAC, stores audit trails, and reconciles settlement events into the household INR ledger. **Sampati is software, not a licensed bank or money transmitter.**
- **Authorised Origin Remittance Provider:** Performs regulated sender KYC, funding collection (ACH/Wire/UAE FTS), FX execution, sanctions/AML screening, and regulatory reporting.
- **Indian Payout Partner / AD Bank:** Performs FEMA settlement, IMPS/NEFT/UPI credit to Indian bank accounts, and statutory reporting in India.

## 3. Sandbox Simulation Behavior
In local development (`is_sandbox = true`, `is_simulated = true`), KYC checks, FEMA purpose validations, and FX quotes run deterministically in `web/src/lib/compliance/service.ts` and `web/src/lib/remittance/sandboxProvider.ts`. No real funds move and no regulatory approval is claimed.
