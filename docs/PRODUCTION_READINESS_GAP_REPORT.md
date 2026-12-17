# Sampati — Production-Readiness Gap Report

To promote Sampati from its working local India-NRI prototype to a regulated production deployment, the following external dependencies and hardening steps are required:

## 1. Regulated Remittance & Payout Partners (BLOCKING FOR LIVE FUNDS)
- **US -> India Corridor:** Onboard with a licensed US Money Services Business / Cross-Border API provider (e.g., Wise Platform, Nium, Currencycloud, or sponsor bank + AD-I Indian correspondent), obtain sandbox & production API keys, and implement a live `RemittanceProvider` adapter alongside webhook signature verification (HMAC/RSA).
- **UAE -> India Corridor:** Partner with a CBUAE-licensed exchange house or banking partner for AED collection and UAE FTS settlement.
- **India Payout Rails:** Enable IMPS/NEFT/UPI settlement and penny-drop / name-match beneficiary verification via an RBI-authorised payout partner.

## 2. Identity Verification & Regulatory Compliance (BLOCKING FOR PRODUCTION KYC)
- Integrate regulated eKYC/IDV vendors (e.g., Persona/Alloy/Trulioo for US/UAE senders; Digilocker/CKYC/PAN verification via an authorised partner in India).
- Connect live OFAC, UN, EU, and Indian MHA sanctions screening and automated transaction monitoring rules.
- Obtain legal sign-off on RBI FEMA, PMLA record retention, and DPDPA consent flows.

## 3. Infrastructure & Security Hardening
- Migrate `DATABASE_URL` from local PostgreSQL 18 (`127.0.0.1:5433`) to a managed PostgreSQL instance with TLS, automated encrypted snapshots, and read replicas.
- Replace dev `SESSION_SECRET` with a KMS/Vault-managed secret and enforce HTTPS (`Secure` cookies).
- Deploy `ai-service` (`Qwen/Qwen3-VL-2B-Instruct`) behind an internal VPC / GPU inference endpoint with mTLS or bearer-token auth and strict upload size/rate limits.
- Perform an independent penetration test and (if retaining Soroban smart-contract features) a formal smart-contract security audit.
