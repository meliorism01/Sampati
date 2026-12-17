# Sampati India NRI Platform — System Architecture

## Architectural Principles
1. **Local-First & Cloud-Migration Ready:** Runs on local PostgreSQL 18 (`DATABASE_URL`) with standard SQL migrations (`db/migrations/`), requiring zero hosted Supabase dependencies. Switching to managed PostgreSQL (RDS, Cloud SQL, Neon) requires changing only `DATABASE_URL`.
2. **Exact Integer Minor-Unit Arithmetic:** All monetary values (INR paise, USD cents, AED fils) are stored as `BIGINT` and computed via `BigInt` (`web/src/lib/money.ts`). FX conversions use 6-decimal integer scaling (`1_000_000n`).
3. **Authoritative Double-Entry Ledger:** `ledger_transactions` and `ledger_entries` enforce balanced debits and credits (`SUM(debit_minor) === SUM(credit_minor)`) with PostgreSQL triggers blocking `UPDATE`/`DELETE` on historical entries. Reversals always post compensating inverse transactions.
4. **Provider-Independent Remittance Adapter:** Business logic talks only to `RemittanceProvider` (`web/src/lib/remittance/provider.ts`) and a strict 12-state validator (`web/src/lib/remittance/stateMachine.ts`), isolating corridor adapters from the financial core.
5. **AI Guardrails (Human-in-the-Loop):** The dedicated FastAPI `ai-service` loads `Qwen/Qwen3-VL-2B-Instruct` locally. AI outputs are validated with Pydantic + Zod, receipts default to `PENDING_REVIEW`, and natural-language intents cannot mutate ledger balances without explicit user confirmation.
6. **Modular Legacy Blockchain Isolation:** Existing Stellar/Soroban contracts (`contract/`) and testnet smart-contract views (`/dashboard/[contractId]`) remain preserved as an optional module, clearly separated from INR domestic records.
