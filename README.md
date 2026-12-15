# Sobre

**Sobre** is a shared household envelope wallet built on the **Stellar** blockchain and **Soroban** smart contracts. It enables cross-border senders and family members at home to manage remittances through programmable, on-chain budget envelopes with shared real-time visibility, optional yield strategies, passkey smart-wallet authentication, and off-chain expense tracking.

---

## Table of Contents

1. [Overview](#1-overview)
2. [Problem Statement & Vision](#2-problem-statement--vision)
3. [Core Features & Implementation Status](#3-core-features--implementation-status)
4. [System Architecture](#4-system-architecture)
5. [Technology Stack](#5-technology-stack)
6. [Repository Structure](#6-repository-structure)
7. [Deployed Contracts & Network Addresses](#7-deployed-contracts--network-addresses)
8. [Installation & Setup](#8-installation--setup)
9. [Environment Variables](#9-environment-variables)
10. [Database Setup (Supabase)](#10-database-setup-supabase)
11. [Smart Contracts (Build, Test, Deploy)](#11-smart-contracts-build-test-deploy)
12. [Web & Mobile Execution](#12-web--mobile-execution)
13. [Web Routes & API Reference](#13-web-routes--api-reference)
14. [Testing, Linting & Audit Summary](#14-testing-linting--audit-summary)
15. [Security Considerations](#15-security-considerations)
16. [Known Limitations & Roadmap](#16-known-limitations--roadmap)

---

## 1. Overview

Traditional cross-border remittances arrive as an unstructured lump sum in a single account. Sobre replaces that single balance with a per-family Soroban smart contract (`SobreContract`) that atomically splits incoming USDC (or XLM) deposits across three named envelopes—two customizable household categories (defaulting to `Groceries` and `Tuition`) plus a dedicated `Savings` envelope—according to admin-configured percentages.

Both senders abroad and family members at home observe the same on-chain state and off-chain activity in real time, with WebAuthn passkeys (`passkey-kit`) removing the need for seed phrases or browser wallet extensions.

---

## 2. Problem Statement & Vision

### The Problem
- **Unstructured receipt:** Remittances land in a single general-purpose account, making it easy for day-to-day spending to consume funds meant for tuition, utilities, or savings.
- **Asymmetric visibility:** Senders abroad rarely have real-time insight into how funds are allocated or spent, while recipients lack a shared, auditable plan.
- **Coordination friction:** Negotiating budgets informally over messaging apps leads to misunderstandings, ad-hoc requests, and missed savings targets.

### The Vision
- **Pre-committed allocation:** Percentages are agreed upon and enforced by the smart contract at deposit time (`deposit_with_split` / `deposit_from_xlm`), so savings happen automatically.
- **Shared source of truth:** All authorized household members view the same on-chain balances, pending proposals, sub-accounts, and transaction logs.
- **Accessible self-custody:** WebAuthn passkey smart wallets (`passkey-kit`) keep signing keys on the user's device without seed-phrase friction.

---

## 3. Core Features & Implementation Status

| Component | Status | Details |
|---|---|---|
| **Soroban Smart Contracts** (`contract/`) | Implemented (Testnet + Mainnet Factory) | `SobreContract`, `SobreFactory`, `SobreLauncher`, `MockUSDY` (`soroban-sdk` v25, `wasm32v1-none`) |
| **Web Application** (`web/`) | Implemented | Next.js 16 App Router, React 19, passkey onboarding, dashboard, envelopes, Earn, Grow, crypto deposit/withdraw, expense logs |
| **PDAX Fiat Ramps** (`web/src/app/api/pdax/*`) | Implemented (Feature-Gated) | Full API routes & transit state (`pdax_deposits`, `pdax_withdrawals`); disabled by default via `RAMPS_AVAILABLE = false` in `web/src/lib/config.ts` |
| **Mobile Client** (`apps/mobile/`) | Partial / WIP | Expo ~56 / React Native 0.85 landing UI and read-only dashboard views; native passkey signing not yet complete |
| **MoneyGram Ramps** | Planned | Integration architecture documented in [docs/pdax-moneygram-integration.md](docs/pdax-moneygram-integration.md) |

### Smart Contract Capabilities (`SobreContract`)
- **Per-family isolation:** Each household deploys its own `SobreContract` via `SobreFactory` or single-transaction `SobreLauncher` (`create_sobre_full`).
- **Multi-admin governance:** Configurable admin roster (`add_admin`, `remove_admin`, `MAX_MEMBERS = 2` on-chain member cap) with proposal-based approval when multiple admins exist (`apply_settings`, `approve_request`).
- **Three named envelopes:** Two customizable categories plus `Savings`, with atomic percentage splitting on deposit (`deposit_with_split`, `deposit_from_xlm`) and member withdrawals (`withdraw`).
- **Supplementary sub-accounts:** Up to `MAX_SUBACCOUNTS = 4` dependent/family sub-accounts funded from specific envelopes (`fund_subaccount`), with instant admin freeze/unfreeze (`lock_subaccount`, `unlock_subaccount`) and sub-account spending (`withdraw_subaccount`).
- **One-shot invite links:** SHA-256 hashed, expiring invites (`create_invite`, `join_wallet`, `create_subaccount_invite`, `join_as_subaccount`) deleted from storage upon redemption.
- **Earn (USDY yield interface):** Opt-in yield on `Savings` (`earn_enable`, `earn_supply`, `earn_withdraw`) with automatic liquidity redemption during withdrawals. Uses `MockUSDY` (5% simulated linear APY) on Stellar Testnet.
- **Grow (Blend + Soroswap lending):** Opt-in `Grow` bucket (`grow_enable`, `grow_transfer_from_savings`) supplying into Blend Protocol Testnet V2 XLM reserve via Soroswap USDC↔XLM swaps, protected by a **48-hour withdrawal timelock** (`request_grow_withdrawal`, `execute_grow_withdrawal`, `cancel_grow_withdrawal`).

### Web Application Capabilities (`web/`)
- **Passkey & wallet auth:** `passkey-kit` v0.14.0 WebAuthn smart wallets alongside `@creit-tech/stellar-wallets-kit` and Freighter support.
- **Expense logging & receipt OCR:** Off-chain household expense notes in Supabase (`expense_logs`) with receipt scanning and classification via Google Gemini (`/api/expense-logs/scan`).
- **Crypto deposit & withdrawal flows:** Direct Stellar USDC deposit and withdrawal modals (`DepositModal`, `CryptoWithdrawModal`).
- **Platform admin metrics:** Internal metrics dashboard (`/admin/metrics`) gated by `PLATFORM_ADMIN_EMAILS`.

---

## 4. System Architecture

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

Additional architecture and design documentation:
- [docs/tech-stack-architecture.md](docs/tech-stack-architecture.md)
- [docs/design-guide.md](docs/design-guide.md) and [docs/design-guide-v2.md](docs/design-guide-v2.md)
- [docs/pdax-moneygram-integration.md](docs/pdax-moneygram-integration.md)

---

## 5. Technology Stack

- **Smart Contracts:** Rust, `soroban-sdk` v25, `blend-contract-sdk` v2.25.0 (`wasm32v1-none`)
- **Blockchain & Wallets:** Stellar Soroban Testnet, `@stellar/stellar-sdk` v16.0.1, `passkey-kit` v0.14.0, `@creit-tech/stellar-wallets-kit` v2.3.0, `@stellar/freighter-api` v6.0.1
- **Web Frontend:** Next.js 16.2.6 (App Router), React 19.2.4, TypeScript 5, Tailwind CSS v4, `@base-ui/react` v1.5.0, `lucide-react`, `@phosphor-icons/react`, `sonner`
- **Backend & Database:** Next.js API Route Handlers, Supabase (`@supabase/ssr` v0.12.0, `@supabase/supabase-js` v2.108.2, PostgreSQL + Realtime)
- **AI / OCR:** `@google/genai` v2.11.0 (Gemini API receipt scanning)
- **Mobile (WIP):** Expo ~56.0.12, React Native 0.85.3, TypeScript ~6.0.3

---

## 6. Repository Structure

```text
Sobre/
├── .env.example                 # Root template for Stellar CLI contract deployments
├── .claude/skills/              # Workspace guidelines and domain skills
├── apps/
│   └── mobile/                  # Expo / React Native client (WIP)
├── contract/
│   ├── Cargo.toml               # Rust workspace (soroban-sdk v25)
│   ├── README.md                # Contract build/test guide
│   └── contracts/
│       ├── sobre/               # Per-family envelope wallet contract + snapshots
│       ├── factory/             # SobreFactory contract + snapshots
│       ├── launcher/            # SobreLauncher single-tx deploy wrapper + snapshots
│       └── mock-usdy/           # Testnet USDY stand-in contract + snapshots
├── docs/
│   ├── design-guide.md          # UI design system reference
│   ├── design-guide-v2.md       # Dashboard v2 design tokens and layout
│   ├── pdax-moneygram-integration.md
│   ├── tech-stack-architecture.md
│   └── sql/                     # Incremental Supabase SQL migrations
├── screenshots/                 # Network deployment proof screenshots
└── web/
    ├── .env.example             # Web app & API environment template
    ├── package.json             # sobre-web dependencies & scripts
    ├── scripts/                 # Relay trustline & passkey-kit postinstall scripts
    └── src/
        ├── app/                 # Next.js App Router pages & /api/* route handlers
        ├── components/          # UI primitives & Sobre domain components
        ├── hooks/               # Wallet, summary, and contract state hooks
        └── lib/                 # Config, env validation, Stellar/PDAX/Supabase clients
```

---

## 7. Deployed Contracts & Network Addresses

Configured in [`web/src/lib/config.ts`](web/src/lib/config.ts):

| Contract / Asset | Network | Address |
|---|---|---|
| `SobreFactory` | Stellar Testnet | `CAGQNXTXW422Q5RJP2AE3LZ3CGCSKPMUAWCPAVW6YGOPFDUU33TQFHAZ` |
| `SobreFactory` (proof-of-production) | Stellar Mainnet | `CBXBBFCFVDGJANUAQUJG7I6YQ5YV7SSUM4QXB4ZCQYZ7VXAM4O3NIAUO` |
| `SobreLauncher` | Stellar Testnet | `CCPVMULRNYJSJKK5DRHW2E3243ZUDEOAPKOYZ6QSANCQFMM4BV4H2WL3` |
| `MockUSDY` | Stellar Testnet | `CCHFSDJIBR2YCGCNQ4IRYPPOQXG562LKBHDRCJL5TWBAI3RZ5G6ZALHA` |
| Circle USDC SAC | Stellar Testnet | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |
| Native XLM SAC | Stellar Testnet | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| Blend Protocol V2 Pool | Stellar Testnet | `CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF` |
| Soroswap Router | Stellar Testnet | `CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD` |

### Deployment Screenshots

| Testnet (`SobreFactory`) | Mainnet (`SobreFactory`) |
|---|---|
| ![Testnet SobreFactory](screenshots/testnet.png) | ![Mainnet SobreFactory](screenshots/mainnet.png) |

---

## 8. Installation & Setup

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

---

## 9. Environment Variables

### Web Application (`web/.env.local`)

Copy [`web/.env.example`](web/.env.example) to `web/.env.local` and configure:

| Variable | Required | Scope | Description |
|---|---|---|---|
| `NEXT_PUBLIC_APP_ORIGIN` | No | Public | Canonical app URL for invite links & OpenGraph metadata (defaults to `http://localhost:3000`) |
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
| `RATE_LIMIT_BYPASS_EMAILS` | No | Server-only | Comma-separated dev/QA emails exempt from daily rate limits |
| `PLATFORM_ADMIN_EMAILS` | No | Server-only | Comma-separated emails allowed to access `/admin/metrics` |

### Root Contract Deployment (`.env`)

Copy [`.env.example`](.env.example) to `.env` when deploying contracts via Stellar CLI (`STELLAR_NETWORK`, `STELLAR_RPC_URL`, `STELLAR_NETWORK_PASSPHRASE`, `ALICE_PUBLIC`, `ALICE_SEED_PHRASE`, `BOB_PUBLIC`, `BOB_SEED_PHRASE`, `SOBRE_FACTORY_TESTNET`, `XLM_SAC_TESTNET`).

---

## 10. Database Setup (Supabase)

Sobre uses Supabase PostgreSQL for off-chain family metadata (`family_wallets`, `family_members`, `wallets`), expense notes (`expense_logs`), and PDAX transit-state tracking (`pdax_deposits`, `pdax_withdrawals`).

Incremental SQL migrations are located in `docs/sql/`:
- [`docs/sql/2026-07-04-expense-logs.sql`](docs/sql/2026-07-04-expense-logs.sql) — Creates `public.expense_logs` with deny-by-default RLS (writes gated through `/api/expense-logs` using the service-role key).
- [`docs/sql/2026-07-04-family-wallets-onboarding-fields.sql`](docs/sql/2026-07-04-family-wallets-onboarding-fields.sql) — Adds `household_type`, `budget_min`, and `budget_max` columns and range constraints to `public.family_wallets`.

Apply these SQL scripts in the Supabase Dashboard SQL Editor against your project database.

---

## 11. Smart Contracts (Build, Test, Deploy)

The Soroban workspace lives in `contract/` and contains four crates: `sobre`, `factory`, `launcher`, and `mock-usdy` (see [`contract/README.md`](contract/README.md)).

### Build & Test

```bash
cd contract
cargo test                 # Run unit & snapshot tests across all crates
stellar contract build     # Compile release .wasm artifacts to target/wasm32v1-none/release/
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

---

## 12. Web & Mobile Execution

### Web App & API Server

```bash
cd web
npm run dev      # Starts Next.js dev server + API routes at http://localhost:3000
```

Production build:

```bash
cd web
npm run build
npm run start
```

To initialize the Stellar relay account's Circle USDC trustline (required when PDAX fiat ramps are enabled):

```bash
cd web
npm run bootstrap:relay-usdc-trustline
```

### Mobile Client (`apps/mobile`, WIP)

```bash
cd apps/mobile
npm start        # Starts Expo dev server (Android / iOS / Web)
```

---

## 13. Web Routes & API Reference

### App Router Pages (`web/src/app/`)
- `/` — Public landing page
- `/onboarding` — Household wallet creation & passkey setup
- `/invite/[token]` — Member / sub-account invite redemption
- `/dashboard` & `/dashboard/[contractId]` — Household envelope dashboard
- `/admin/metrics` — Platform-wide metrics (`PLATFORM_ADMIN_EMAILS`)
- `/privacy` — Privacy & testnet disclosure page
- `/auth/callback` — Supabase OAuth callback

### Backend API Route Handlers (`web/src/app/api/`)
- **Family & Members:**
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

---

## 14. Testing, Linting & Audit Summary

### Web Verification Commands

```bash
cd web
npm run lint         # ESLint
npx tsc --noEmit     # TypeScript typecheck
npm run build        # Production Next.js build
```

Latest verified web audit results:
- `npm run lint`: **0 errors**, 2 warnings (`src/app/opengraph-image.tsx`, `src/components/sobre/EnvelopeTransition.tsx`)
- `npx tsc --noEmit`: **0 errors**

### Smart Contract Tests

```bash
cd contract
cargo test
```

Covers `sobre`, `factory`, `launcher`, and `mock-usdy` with Soroban snapshot fixtures in each crate's `test_snapshots/` directory. *(Requires Rust + `wasm32v1-none` target installed locally.)*

---

## 15. Security Considerations

- **Server-only secrets:** `SUPABASE_SERVICE_ROLE_KEY`, `RELAY_G_SECRET`, `CHANNELS_API_KEY`, `PDAX_USERNAME`, `PDAX_PASSWORD`, `PDAX_WEBHOOK_SECRET`, and `GEMINI_API_KEY` must never be exposed via `NEXT_PUBLIC_*` variables.
- **Webhook authentication:** `/api/pdax/webhook` rejects all requests unless `PDAX_WEBHOOK_SECRET` is configured and matches the `?key=` query parameter.
- **On-chain safeguards:**
  - `Grow` withdrawals enforce a **48-hour timelock** (`request_grow_withdrawal` → `execute_grow_withdrawal`) and can be cancelled prior to execution.
  - Invites are stored as SHA-256 hashes with per-invite expiry and deleted upon redemption.
  - Sub-accounts can be frozen instantly via `lock_subaccount`.
  - `remove_admin` refuses to leave a wallet with zero admins.
- **Audit requirement:** The Soroban contracts have not yet undergone an independent third-party security audit; an external audit is required before mainnet deployment with real funds.

---

## 16. Known Limitations & Roadmap

### Known Limitations
- **Testnet yield & liquidity:** `MockUSDY` simulates a 5% linear APY on testnet; Blend Grow supplies into the Testnet V2 XLM reserve via Soroswap USDC↔XLM swaps.
- **Fiat ramps disabled by default:** `RAMPS_AVAILABLE` is `false` until institutional PDAX production credentials are configured.
- **Mobile signing:** `apps/mobile` does not yet support native WebAuthn passkey transaction signing.
- **Mainnet promotion:** Switching to mainnet requires production PDAX/ramp onboarding, real Ondo USDY address configuration, and an independent contract security audit.

### Roadmap
- **Independent security audit** of `SobreContract`, `SobreFactory`, and `SobreLauncher` prior to mainnet deployment.
- **Mainnet promotion:** Switch `earn_enable` to production Ondo USDY and Circle mainnet USDC once audited and ramp credentials are provisioned.
- **Multi-token support:** Deploy factory instances for additional SEP-41 assets (e.g., EURC).
- **MoneyGram Ramps integration:** Add alternative cash-in/cash-out rails per [docs/pdax-moneygram-integration.md](docs/pdax-moneygram-integration.md).
- **Native mobile passkey signing:** Complete WebAuthn/passkey signing support in `apps/mobile`.
