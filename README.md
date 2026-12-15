# Sobre

Sobre is a shared household envelope wallet built on the Stellar blockchain and Soroban smart contracts. It enables cross-border senders and family members at home to manage remittances through programmable, on-chain budget envelopes with shared real-time visibility, optional yield strategies, and passkey-based smart-wallet authentication.

## 1. Overview

Traditional cross-border remittances arrive as an unstructured lump sum in a single account. Sobre replaces that single balance with a per-family Soroban smart contract (`SobreContract`) that atomically splits incoming USDC deposits across three named envelopes (two customizable household categories plus a dedicated `Savings` envelope) according to admin-configured percentages. Both senders abroad and family members at home observe the same on-chain state and off-chain activity in real time.

## 2. Problem Statement

Cross-border households frequently struggle to coordinate recurring expenses, education costs, and long-term savings when remittances land in a single general-purpose bank account or e-wallet:

- **Lack of structural budgeting at receipt:** Funds arrive unallocated, making it easy for day-to-day spending to consume amounts intended for tuition, utilities, or savings.
- **Asymmetric visibility:** Senders abroad rarely have real-time insight into how funds are allocated or spent, while recipients lack a shared, auditable plan.
- **Friction in coordination:** Negotiating budgets informally over messaging apps leads to misunderstandings, ad-hoc requests, and missed savings targets.

## 3. Product Vision

Sobre's vision is to make structured, transparent household budgeting the default for cross-border families:

- **Pre-committed allocation:** Percentages are agreed upon and enforced by the smart contract at deposit time, so savings happen automatically rather than as an afterthought.
- **Shared source of truth:** All authorized household members view the same on-chain balances, pending proposals, and transaction history.
- **Accessible self-custody:** WebAuthn passkeys (`passkey-kit`) eliminate seed phrases and browser extensions while keeping signing keys on the user's device.

## 4. Core Features

### Implemented
- **Per-family smart wallet (`SobreContract`):** Deployed per household via `SobreFactory` and `SobreLauncher` (single-transaction deployment plus optional Earn/Grow initialization).
- **Multi-admin governance:** Supports multiple admins (configurable `admin_cap`, default 2) with `add_admin`, `remove_admin`, and two-admin proposal approval for sensitive changes when multiple admins exist.
- **Three named envelopes:** Two customizable envelopes (names and icons) plus a permanent `Savings` envelope, with atomic percentage-based splitting (`deposit_with_split`, `deposit_from_xlm`).
- **Supplementary sub-accounts:** Up to 4 dependent/family sub-accounts funded from specific envelopes (`fund_subaccount`), with instant admin freeze/unfreeze (`lock_subaccount`, `unlock_subaccount`) and sub-account withdrawal (`withdraw_subaccount`).
- **One-shot invite links:** SHA-256 hashed, expiring invites (`create_invite`, `join_wallet`, `create_subaccount_invite`, `join_as_subaccount`) that are deleted from storage upon redemption.
- **Earn (USDY yield interface):** Opt-in yield on the `Savings` envelope (`earn_enable`, `earn_supply`, `earn_withdraw`) with automatic liquidity redemption (`ensure_envelope_liquidity`) during withdrawals. Uses `MockUSDY` (5% simulated linear APY) on Stellar Testnet.
- **Grow (Blend + Soroswap lending):** Opt-in `Grow` bucket (`grow_enable`, `grow_transfer_from_savings`) supplying into Blend Protocol Testnet V2 XLM reserve via Soroswap USDC↔XLM swaps, protected by a **48-hour withdrawal timelock** (`request_grow_withdrawal`, `execute_grow_withdrawal`, `cancel_grow_withdrawal`).
- **Expense logging & receipt scanning:** Off-chain household expense notes stored in Supabase (`expense_logs`) with optional receipt OCR/classification via Google Gemini (`/api/expense-logs/scan`).
- **Crypto deposit & withdrawal flows:** Direct Stellar USDC deposit and withdrawal modals (`DepositModal`, `CryptoWithdrawModal`).
- **Platform admin metrics:** Internal metrics view (`/admin/metrics`) gated by `PLATFORM_ADMIN_EMAILS`.

### Partially Implemented / Testnet-Gated
- **PDAX fiat ramp integration:** Full API routes and transit-state machine (`pdax_deposits`, `pdax_withdrawals`) exist for PHP InstaPay deposits and bank payouts, currently gated behind `RAMPS_AVAILABLE = false` in `web/src/lib/config.ts` and UAT/mock configuration.
- **Mobile client (`apps/mobile`):** Expo / React Native app implementing landing screens and read-only dashboard views; passkey write signing on mobile is not yet complete.

## 5. System Architecture

Sobre spans a Soroban smart contract suite, a Next.js App Router web application (serving both UI and backend API routes), a Supabase PostgreSQL database, and third-party Stellar protocols:

```text
┌───────────────────────────┐      WebAuthn / Passkey       ┌──────────────────────────┐
│   Next.js Web App (web/)  │ ────────────────────────────▶ │  Passkey Relayer API     │
│  App Router + React 19    │                               │  (/api/passkey/relayer)  │
└─────────────┬─────────────┘                               └────────────┬─────────────┘
              │                                                          │
              │ Supabase SSR / Realtime                                  │ Soroban RPC
              ▼                                                          ▼
┌───────────────────────────┐                               ┌──────────────────────────┐
│   Supabase PostgreSQL     │                               │   SobreContract (Soroban)│
│  family_wallets, members, │                               │  Envelopes, Sub-accounts │
│  expense_logs, pdax_*     │                               │  Earn (USDY), Grow (48h) │
└───────────────────────────┘                               └────┬────────┬────────┬───┘
                                                                 │        │        │
                                                    ┌────────────┘        │        └────────────┐
                                                    ▼                     ▼                     ▼
                                             ┌─────────────┐       ┌─────────────┐       ┌─────────────┐
                                             │ Circle USDC │       │  MockUSDY   │       │ Blend V2 +  │
                                             │     SAC     │       │ (Testnet)   │       │  Soroswap   │
                                             └─────────────┘       └─────────────┘       └─────────────┘
```

## 6. Technology Stack

- **Smart Contracts:** Rust, `soroban-sdk` v25, `blend-contract-sdk` v2.25.0, compiled to `wasm32v1-none`
- **Blockchain & Wallet:** Stellar Soroban Testnet, `@stellar/stellar-sdk` v16.0.1, `passkey-kit` v0.14.0, `@creit-tech/stellar-wallets-kit`, `@stellar/freighter-api`
- **Web Frontend:** Next.js 16.2.6 (App Router), React 19.2.4, TypeScript 5, Tailwind CSS v4, `@base-ui/react`, `lucide-react`, `@phosphor-icons/react`, `sonner`
- **Backend & Database:** Next.js API Route Handlers, Supabase (`@supabase/ssr`, `@supabase/supabase-js` v2.108.2, PostgreSQL + Realtime)
- **AI / OCR:** `@google/genai` (Gemini API for receipt scanning)
- **Mobile (WIP):** Expo ~56.0.12, React Native 0.85.3, TypeScript ~6.0.3

## 7. Repository Structure

```text
Sobre/
├── .env.example                 # Root template for Stellar CLI contract deployments
├── apps/
│   └── mobile/                  # Expo / React Native client (WIP)
├── contract/
│   ├── Cargo.toml               # Rust workspace (soroban-sdk v25)
│   ├── README.md                # Contract build/test guide
│   └── contracts/
│       ├── sobre/               # Per-family envelope wallet contract
│       ├── factory/             # SobreFactory contract
│       ├── launcher/            # SobreLauncher single-tx deploy wrapper
│       └── mock-usdy/           # Testnet USDY stand-in contract
├── docs/
│   ├── design-guide.md          # UI design system reference
│   ├── design-guide-v2.md       # Dashboard v2 design tokens and layout
│   ├── pdax-moneygram-integration.md
│   ├── tech-stack-architecture.md
│   └── sql/                     # Incremental Supabase SQL migrations
├── screenshots/                 # Network deployment screenshots
└── web/
    ├── .env.example             # Web app & API environment template
    ├── package.json             # sobre-web dependencies & scripts
    ├── scripts/                 # Relay trustline & passkey-kit postinstall scripts
    └── src/
        ├── app/                 # Next.js App Router pages & /api/* route handlers
        ├── components/          # UI & Sobre domain components
        ├── hooks/               # Wallet, summary, and contract state hooks
        └── lib/                 # Config, env validation, Stellar/PDAX/Supabase clients
```

## 8. Installation Instructions

1. **Clone the repository:**
   ```bash
   git clone https://github.com/meliorism01/Sobre.git
   cd Sobre
   ```

2. **Install Web App dependencies:**
   ```bash
   cd web
   npm install
   ```
   *(Note: `npm install` automatically runs `postinstall` (`node scripts/fix-passkey-kit.mjs`). On Windows, if a transitive dependency's `yarn setup` postinstall fails, run `npm ci --ignore-scripts` followed by `node scripts/fix-passkey-kit.mjs`.)*

3. **Install Mobile App dependencies (optional, WIP):**
   ```bash
   cd apps/mobile
   npm install
   ```

4. **Smart Contract Toolchain (optional, for contract builds/tests):**
   Install Rust with the `wasm32v1-none` target and `stellar-cli` v26+.

## 9. Environment Variable Configuration

### Web Application (`web/.env.local`)

Copy `web/.env.example` to `web/.env.local` and configure:

| Variable | Required | Scope | Description |
|---|---|---|---|
| `NEXT_PUBLIC_APP_ORIGIN` | No | Public | Canonical app URL for invite links & metadata (defaults to `http://localhost:3000`) |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public | Supabase anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes (server) | Server-only | Supabase service-role key for `/api/*` system writes |
| `PDAX_USERNAME` | For PDAX | Server-only | PDAX institutional API username |
| `PDAX_PASSWORD` | For PDAX | Server-only | PDAX institutional API password |
| `PDAX_BASE_URL` | No | Server-only | Override PDAX API base URL (defaults to UAT) |
| `MOCK_PDAX` | No | Server-only | Set `true` to return canned PDAX responses |
| `PDAX_WEBHOOK_SECRET` | For webhooks | Server-only | Shared secret for `/api/pdax/webhook?key=...` |
| `RELAY_G_SECRET` | For relay | Server-only | Stellar G-address secret for PDAX ↔ smart wallet relay |
| `CHANNELS_API_KEY` | For passkey tx | Server-only | Launchtube / Channels relayer API key for `/api/passkey/relayer` |
| `GEMINI_API_KEY` | For OCR | Server-only | Google Gemini key for `/api/expense-logs/scan` |
| `RATE_LIMIT_BYPASS_EMAILS` | No | Server-only | Comma-separated dev/QA emails exempt from rate limits |
| `PLATFORM_ADMIN_EMAILS` | No | Server-only | Comma-separated emails allowed to access `/admin/metrics` |

### Root Contract Deployment (`.env`)

Copy `.env.example` to `.env` when deploying contracts via Stellar CLI (`STELLAR_NETWORK`, `STELLAR_RPC_URL`, `STELLAR_NETWORK_PASSPHRASE`, `ALICE_PUBLIC`, `ALICE_SEED_PHRASE`, `BOB_PUBLIC`, `BOB_SEED_PHRASE`, `SOBRE_FACTORY_TESTNET`, `XLM_SAC_TESTNET`).

## 10. Database Setup

Sobre uses Supabase PostgreSQL for off-chain family metadata (`family_wallets`, `family_members`, `wallets`), expense notes (`expense_logs`), and PDAX transit-state tracking (`pdax_deposits`, `pdax_withdrawals`).

Incremental SQL migrations are located in `docs/sql/`:
- `docs/sql/2026-07-04-expense-logs.sql` — Creates `public.expense_logs` with deny-by-default RLS (writes gated through `/api/expense-logs` using the service-role key).
- `docs/sql/2026-07-04-family-wallets-onboarding-fields.sql` — Adds `household_type`, `budget_min`, and `budget_max` columns and range constraints to `public.family_wallets`.

Apply these SQL scripts in the Supabase Dashboard SQL Editor against your project database.

## 11. Smart Contract Setup and Deployment Instructions

The Soroban workspace lives in `contract/` and contains four crates: `sobre`, `factory`, `launcher`, and `mock-usdy`.

### Build Contracts

```bash
cd contract
stellar contract build
```

### Deploy Factory & Launcher (Testnet)

Always pass explicit `--rpc-url` and `--network-passphrase` flags:

```bash
# 1. Upload SobreContract wasm and capture the returned hash
stellar contract upload \
  --wasm target/wasm32v1-none/release/sobre.wasm \
  --source alice \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015"

# 2. Deploy and initialize SobreFactory
stellar contract deploy \
  --wasm target/wasm32v1-none/release/sobre_factory.wasm \
  --source alice \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015" \
  --alias sobre_factory

stellar contract invoke \
  --id sobre_factory --source alice \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015" \
  -- init --admin alice --sobre_wasm <SOBRE_WASM_HASH>

# 3. Deploy SobreLauncher (stateless, no init required)
stellar contract deploy \
  --wasm target/wasm32v1-none/release/sobre_launcher.wasm \
  --source alice \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015" \
  --alias sobre_launcher
```

Update `FACTORY_CONTRACT_ID` and `LAUNCHER_CONTRACT_ID` in `web/src/lib/config.ts` to point the web app at a custom deployment.

## 12. Frontend Execution Instructions

```bash
cd web
npm run dev      # Starts Next.js dev server at http://localhost:3000
```

For production builds:

```bash
cd web
npm run build
npm run start
```

The mobile client (`apps/mobile`, WIP) can be started with:

```bash
cd apps/mobile
npm start
```

## 13. Backend Execution Instructions

The backend consists of Next.js App Router API Route Handlers under `web/src/app/api/`, which run alongside the frontend under `npm run dev` / `npm run start`.

To initialize the Stellar relay account's Circle USDC trustline (required when PDAX fiat ramps are enabled):

```bash
cd web
npm run bootstrap:relay-usdc-trustline
```

## 14. API Documentation References

All API routes are implemented in `web/src/app/api/`:

- **Auth & Family:**
  - `GET /auth/callback` — Supabase OAuth callback
  - `POST /api/family/create` — Persist newly deployed family wallet metadata
  - `POST /api/subaccount/join` — Redeem sub-account invite and record membership
  - `GET / POST /api/member/bank` — Read or upsert beneficiary bank details
- **Passkey Relayer:**
  - `POST /api/passkey/relayer` — Server-side proxy to Launchtube / Channels relayer (`CHANNELS_API_KEY`)
- **Expense Logs:**
  - `GET / POST / DELETE /api/expense-logs` — Manage off-chain household expense notes
  - `POST /api/expense-logs/scan` — Receipt OCR & classification via Gemini (`GEMINI_API_KEY`)
- **PDAX Ramp & Transit State:**
  - `POST /api/pdax/login`, `GET /api/pdax/balances`, `GET /api/pdax/price`
  - `POST /api/pdax/fiat/deposit`, `GET /api/pdax/deposits/active`, `POST /api/pdax/deposits/[identifier]/{poll-status,split,cancel,row}`
  - `POST /api/pdax/fiat/withdraw`, `GET /api/pdax/withdrawals/{active,recoverable}`, `POST /api/pdax/withdrawals/[identifier]/{poll-status,confirmed,cancel,row}`
  - `GET /api/pdax/subaccount/cashouts/{active,recoverable}`
  - `POST /api/pdax/webhook` — Authenticated via `?key=<PDAX_WEBHOOK_SECRET>`
- **Platform Admin:**
  - `GET /api/admin/whoami`, `GET /api/admin/metrics` — Gated by `PLATFORM_ADMIN_EMAILS`

## 15. Testing Instructions

### Smart Contract Tests

```bash
cd contract
cargo test
```

Test suites cover `sobre`, `factory`, `launcher`, and `mock-usdy` with Soroban snapshot fixtures in each crate's `test_snapshots/` directory.

### Web Linting & Typechecking

```bash
cd web
npm run lint
npx tsc --noEmit
npm run build
```

## 16. Security Considerations

- **Server-only secrets:** `SUPABASE_SERVICE_ROLE_KEY`, `RELAY_G_SECRET`, `CHANNELS_API_KEY`, `PDAX_USERNAME`, `PDAX_PASSWORD`, `PDAX_WEBHOOK_SECRET`, and `GEMINI_API_KEY` must never be exposed via `NEXT_PUBLIC_*` variables.
- **Webhook authentication:** `/api/pdax/webhook` rejects all requests unless `PDAX_WEBHOOK_SECRET` is configured and matches the `?key=` query parameter.
- **On-chain safeguards:**
  - `Grow` withdrawals enforce a **48-hour timelock** (`request_grow_withdrawal` → `execute_grow_withdrawal`) and can be cancelled prior to execution.
  - Invites are stored as SHA-256 hashes with per-invite expiry and deleted upon redemption.
  - Sub-accounts can be frozen instantly via `lock_subaccount`.
  - `remove_admin` refuses to leave a wallet with zero admins.
- **Audit requirement:** The Soroban contracts have not yet undergone an independent third-party security audit; an external audit is required before mainnet deployment with real funds.

## 17. Current Implementation Status

| Component | Status | Notes |
|---|---|---|
| Soroban contracts (`sobre`, `factory`, `launcher`, `mock-usdy`) | Implemented (Testnet) | Deployed on Stellar Testnet (`SobreFactory`: `CAGQNXTXW422Q5RJP2AE3LZ3CGCSKPMUAWCPAVW6YGOPFDUU33TQFHAZ`) |
| Next.js web application (`web/`) | Implemented | Passkey onboarding, dashboard, envelopes, Earn, Grow, crypto deposit/withdraw, expense logs |
| PDAX fiat ramp (`web/src/app/api/pdax/*`) | Implemented (Gated) | Disabled by default (`RAMPS_AVAILABLE = false` in `web/src/lib/config.ts`); requires institutional UAT/prod credentials |
| Mobile application (`apps/mobile/`) | Partial / WIP | Landing UI and read-only dashboard views; passkey write signing not yet integrated |
| MoneyGram Ramps | Planned | Integration research documented in `docs/pdax-moneygram-integration.md` |

## 18. Known Limitations

- **Testnet yield & liquidity:** `MockUSDY` simulates a 5% linear APY on testnet; Blend Grow supplies into the Testnet V2 XLM reserve via Soroswap USDC↔XLM swaps.
- **Fiat ramps disabled by default:** `RAMPS_AVAILABLE` is `false` until institutional PDAX production credentials are configured.
- **Mobile signing:** `apps/mobile` does not yet support native WebAuthn passkey transaction signing.
- **Unchecked mainnet promotion:** Mainnet deployment requires production PDAX/ramp onboarding, real Ondo USDY address configuration, and an independent contract security audit.

## 19. Future Development Roadmap

- **Independent security audit** of `SobreContract`, `SobreFactory`, and `SobreLauncher` prior to mainnet deployment.
- **Mainnet promotion:** Switch `earn_enable` to production Ondo USDY and Circle mainnet USDC once audited and ramp credentials are provisioned.
- **Multi-token support:** Deploy factory instances for additional SEP-41 assets (e.g., EURC).
- **MoneyGram Ramps integration:** Add alternative cash-in/cash-out rails per `docs/pdax-moneygram-integration.md`.
- **Native mobile passkey signing:** Complete WebAuthn/passkey signing support in `apps/mobile`.
