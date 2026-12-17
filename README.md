# Sampati — Bringing Family Wealth Together.

**Sampati** *(Sanskrit: wealth, prosperity, and abundance)* is an India-focused NRI family wallet and cross-border financial management platform. It enables Non-Resident Indians (NRIs) abroad and their family members in India to coordinate remittances, purpose-based INR budgeting envelopes, recurring household obligations, Indian GST receipt scanning, and natural-language spending analytics on top of an authoritative **local PostgreSQL double-entry ledger**.

---

## Key Capabilities

- **Local PostgreSQL 18 + Double-Entry Ledger:** Zero dependency on hosted Supabase for local operation. Uses 36 relational tables (`db/migrations/001_initial_schema.sql`), exact `BigInt` minor-unit (`paise` / `cents` / `fils`) arithmetic (`web/src/lib/money.ts`), immutable ledger entry triggers, compensating reversals, and full audit logs.
- **14 Purpose-Based Indian Envelopes:** Household Essentials, Groceries, Education, Healthcare, Rent & Housing, Utilities, Insurance, EMIs & Loans, Transportation, Emergency Fund, Savings, Personal Expenses, Property Maintenance, and custom categories—with monthly budgets, spending limits, lock/unlock controls, and envelope-to-envelope transfers.
- **Role-Aware NRI & Indian Family Views:** Supports `NRI_SENDER`, `INDIAN_RECIPIENT`, `HOUSEHOLD_ADMIN`, and `DEPENDANT` permissions across NRI Sender, Indian Family, and Shared Household dashboard views (`/dashboard`).
- **Extensible Cross-Border Remittances (Sandbox):** Provider-independent `RemittanceProvider` architecture (`web/src/lib/remittance/provider.ts`), strict 12-state transfer lifecycle, **US → India (USD → INR)** and **UAE → India (AED → INR)** sandbox adapters, IFSC/UPI beneficiary management, simulated RBI/FEMA compliance checks, and idempotent webhook processing.
- **Sampati AI & OCR (`ai-service/`):** Dedicated FastAPI service using local **`Qwen/Qwen3-VL-2B-Instruct`** weights for:
  - **Indian GST Receipt OCR** (`POST /api/ai/receipts/extract`) extracting merchant, `GSTIN`, `CGST`, `SGST`, `IGST`, line items, and envelope suggestions with SHA-256 duplicate detection and mandatory human review before posting (`POST /api/ai/receipts/[id]/confirm`).
  - **Natural-Language NRI Intent Verification** (`POST /api/ai/intents`) with deterministic RBAC/balance validation and explicit user confirmation for mutations.
- **Recurring Bills & Goals:** Track electricity, water, internet, school/college fees, rent, insurance, EMIs, medical, and property maintenance (marked `PAID` only upon explicit payment reference + ledger debit).
- **Optional Legacy Stellar Module:** Existing Soroban smart contracts (`contract/`) inherited from the original codebase remain preserved and isolated from INR domestic balances.

---

## Repository Structure

```text
Sampati (Sobre)/
├── ai-service/            # FastAPI Qwen3-VL-2B-Instruct receipt OCR & intent parser
├── apps/mobile/           # Expo React Native client (WIP)
├── contract/              # Optional Stellar / Soroban smart contract workspace
├── db/
│   ├── init-local-pg.ps1  # Initializes & configures local PostgreSQL 18 (port 5433)
│   ├── migrate.mjs        # Transactional SQL migration runner
│   ├── seed.mjs           # Idempotent Indian NRI demo seed
│   ├── BACKUP_AND_RESTORE.md
│   └── migrations/001_initial_schema.sql
├── docs/
│   ├── LOCAL_SETUP.md
│   ├── API_REFERENCE.md
│   ├── ARCHITECTURE_INDIA.md
│   ├── PROVIDER_INTEGRATION_AND_COMPLIANCE.md
│   └── PRODUCTION_READINESS_GAP_REPORT.md
└── web/                   # Next.js 16 App Router frontend + API backend
```

---

## Quick Start (Local Development)

1. **Initialize PostgreSQL 18, run migrations & seed data:**
   ```powershell
   powershell -ExecutionPolicy Bypass -File db/init-local-pg.ps1
   cd web
   npm install
   npm run db:migrate
   npm run db:seed
   ```
2. **Start the Sampati Qwen3-VL AI Service (`127.0.0.1:8090`):**
   ```powershell
   cd ai-service
   & "C:\Users\MANIK MEHRA\ordexa\ai-service\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8090
   ```
3. **Start the Next.js App (`http://localhost:3000`):**
   ```powershell
   cd web
   npm run dev
   ```
4. **Demo Credentials (`/auth/login`):**
   - NRI Sender (US): `arjun.sharma@sobre.in` / `SobreDemo@2026`
   - Indian Recipient (Bengaluru): `meera.sharma@sobre.in` / `SobreDemo@2026`

---

## Verification & Documentation

- Run TypeScript, ESLint, and end-to-end integration tests (including live PostgreSQL & Qwen3-VL tests):
  ```powershell
  cd web
  npx tsc --noEmit
  npm run lint
  npm run test:integration
  ```
- Detailed guides:
  - [Local Setup Guide](docs/LOCAL_SETUP.md)
  - [API Reference](docs/API_REFERENCE.md)
  - [System Architecture](docs/ARCHITECTURE_INDIA.md)
  - [Provider Integration & Indian Compliance](docs/PROVIDER_INTEGRATION_AND_COMPLIANCE.md)
  - [Production-Readiness Gap Report](docs/PRODUCTION_READINESS_GAP_REPORT.md)
  - [PostgreSQL Backup & Restore](db/BACKUP_AND_RESTORE.md)

---

## Attribution & Heritage

Sampati is built upon and adapted from the inherited **Sobre** open-source shared family wallet codebase and design system, retaining all existing third-party dependencies, licenses, and notices in `web/package-lock.json`, `apps/mobile/package-lock.json`, and `contract/Cargo.lock`.
