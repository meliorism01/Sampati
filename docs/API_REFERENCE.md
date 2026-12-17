# Sampati India NRI Platform — API Reference

All routes live under `web/src/app/api/` unless marked `(AI Service)`. Session authentication uses the `HttpOnly` cookie `sobre_session`.

## Authentication
- `POST /api/auth/register` — Register NRI sender or Indian family user, create profile + compliance record, set `sobre_session` cookie.
- `POST /api/auth/login` — Verify `bcryptjs` password hash and issue session cookie.
- `POST /api/auth/logout` — Revoke session token in PostgreSQL and clear cookie.
- `GET /api/auth/me` — Return authenticated user profile and active household memberships (`401` if unauthenticated).
- `POST /api/auth/recover` — Log local recovery request in `audit_logs`.

## Households, Envelopes, Expenses, Obligations & Goals
- `GET / POST /api/households` — List user's households or create a new household (auto-provisions INR wallet, ledger system accounts, and 14 default Indian envelopes).
- `GET /api/households/[id]/dashboard` — Authoritative ledger-derived balances, envelopes, remittances, expenses, obligations, goals, beneficiaries, receipts, compliance, and audit trail.
- `GET / POST /api/households/[id]/invitations` — List or generate hashed member invitation token (`canManageMembers` required).
- `POST /api/invitations/[token]/accept` — Redeem invitation token and assign role permissions.
- `GET / POST /api/households/[id]/envelopes` — List envelopes with ledger balances or create a custom envelope.
- `PATCH /api/households/[id]/envelopes/[envelopeId]` — Lock/unlock envelope or update budget/limits/split bps.
- `POST /api/households/[id]/envelopes/allocate` — Atomic double-entry transfer from `POOL_INR` to envelope.
- `POST /api/households/[id]/envelopes/transfer` — Atomic double-entry transfer between unlocked envelopes.
- `GET / POST /api/households/[id]/expenses` — List or post domestic INR expense (checks envelope lock, per-tx limit, member monthly limit, and envelope balance).
- `GET / POST /api/households/[id]/obligations` — List or schedule recurring Indian obligations (electricity, water, internet, school fees, rent, insurance, EMIs, medical, property maintenance).
- `PATCH /api/households/[id]/obligations/[obligationId]` — Pause/resume or confirm payment (`CONFIRM_PAYMENT` requires `paymentReference` and posts atomic ledger tx).
- `GET / POST /api/households/[id]/goals` — List or create shared financial goals.
- `GET /api/households/[id]/audit-logs` — Inspect household audit logs and double-entry ledger transactions.

## Cross-Border Remittances & Compliance (Sandbox)
- `GET /api/remittances/corridors` — Supported corridors (`US_IN`, `AE_IN` active in sandbox; `GB_IN`, `CA_IN`, `AU_IN`, `SG_IN`, `SA_IN` planned), currencies, and FEMA purpose codes.
- `POST /api/remittances/quotes` — Request executable sandbox FX quote (exact minor-unit fee and recipient INR calculation).
- `GET / POST /api/remittances` — List remittances or initiate idempotent transfer (`idempotencyKey` required) with simulated compliance evaluation.
- `GET /api/remittances/[id]` — Fetch transfer details.
- `POST /api/remittances/[id]/cancel` — Cancel eligible non-terminal transfer.
- `POST /api/remittances/[id]/sandbox-advance` — Advance sandbox transfer through validated 12-state lifecycle; `COMPLETED` credits `POOL_INR` atomically.
- `POST /api/remittances/webhook` — Idempotent webhook processor deduplicated via `webhook_events(provider_code, provider_event_id)`.
- `GET / POST /api/households/[id]/beneficiaries` — Register Indian beneficiary bank account with IFSC (`^[A-Z]{4}0[A-Z0-9]{6}$`), masked account number, and optional UPI VPA.
- `GET / POST /api/compliance/kyc` — List compliance records or record explicit sandbox KYC consent simulation.

## AI & OCR Integration
- `GET http://127.0.0.1:8090/health` *(AI Service)* — Model readiness (`Qwen/Qwen3-VL-2B-Instruct`), device, quantization.
- `POST /api/ai/receipts/extract` — SHA-256 duplicate check -> Qwen3-VL Indian GST receipt extraction (`GSTIN`, `CGST`, `SGST`, `IGST`, line items) -> saved as `PENDING_REVIEW` (never auto-posted).
- `POST /api/ai/receipts/[id]/confirm` — Human-in-the-loop confirmation/rejection; `CONFIRM` posts atomic double-entry expense.
- `POST /api/ai/intents` — Qwen3-VL intent parsing + deterministic RBAC/balance validation; executes read-only SQL queries or returns explicit confirmation payload for mutations.
