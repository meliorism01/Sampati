# Sobre Web Application

Next.js 16 (App Router) frontend and API route handlers for **Sobre**, a shared family envelope wallet on Stellar.

## Prerequisites

- Node.js 20+ and npm
- A Supabase project with the schema and migrations from `docs/sql/` applied
- Optional: PDAX institutional UAT credentials, Google Gemini API key, and Stellar relay/relayer keys (see `.env.example`)

## Setup

```bash
npm install
cp .env.example .env.local
# Populate NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
# SUPABASE_SERVICE_ROLE_KEY, and any optional integration keys.
```

## Scripts

- `npm run dev` — Start the Next.js development server (`http://localhost:3000`)
- `npm run build` — Build the production Next.js bundle
- `npm run start` — Start the production server
- `npm run lint` — Run ESLint across the web codebase
- `npm run bootstrap:relay-usdc-trustline` — Bootstrap the Circle USDC trustline for the configured relay account

## Network Configuration

Stellar network constants, deployed testnet contract IDs (`FACTORY_CONTRACT_ID`, `LAUNCHER_CONTRACT_ID`, `MOCK_USDY_ID`), and feature flags (`RAMPS_AVAILABLE`, `PAYMENT_TOKEN`) are centralized in `src/lib/config.ts`.
