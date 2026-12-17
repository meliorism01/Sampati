import Link from "next/link";
import type { Metadata } from "next";
import { SiteHeader } from "@/components/sobre/SiteHeader";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "What data Sampati collects, why, and how household financial data is protected. Plain English.",
};

export default function PrivacyPage() {
  return (
    <div className="sobre-app">
      <SiteHeader
        variant="landing"
        right={
          <>
            <Link href="/auth/login" className="sobre-btn-nav sobre-btn-nav-soft">
              Sign in
            </Link>
            <Link href="/dashboard" className="sobre-btn-nav">
              Open Sampati
            </Link>
          </>
        }
      />

      <main className="sobre-privacy">
        <div className="sobre-privacy-inner">
          <h1 className="sobre-h1">Privacy Policy</h1>
          <p className="sobre-privacy-updated">Last updated: December 16, 2026</p>

          <p className="sobre-lede sobre-privacy-lede">
            Sampati (*Bringing Family Wealth Together*) is an India-focused NRI
            family financial management platform. This page explains what data
            we store, why, and how it is handled.
          </p>

          <h2>Who we are</h2>
          <p>
            Sampati is a local-first family budgeting, double-entry ledger, and
            cross-border remittance sandbox project (adapted from the open-source
            Sobre codebase). It is not a licensed bank, money transmitter, or
            Authorised Dealer (AD Category-I) institution.
          </p>

          <h2>What we store</h2>
          <ul>
            <li>
              <strong>Account &amp; profile metadata</strong> — name, email,
              phone number (optional), country code, residency status, and role
              within your household.
            </li>
            <li>
              <strong>Household ledger &amp; envelopes</strong> — INR envelope
              allocations, recurring bills, goals, and double-entry accounting
              rows stored in PostgreSQL.
            </li>
            <li>
              <strong>Indian beneficiary bank metadata</strong> — bank name,
              IFSC code, masked account number, and optional UPI VPA. Raw card
              numbers, CVVs, and banking passwords are never collected or stored.
            </li>
            <li>
              <strong>Uploaded receipts</strong> — extracted merchant, GSTIN,
              tax lines, and SHA-256 deduplication hash processed locally via
              Qwen3-VL-2B-Instruct.
            </li>
          </ul>

          <h2>What we don&apos;t collect</h2>
          <ul>
            <li>Third-party advertising trackers or behavioral analytics</li>
            <li>Raw credit/debit card numbers, CVVs, or net-banking passwords</li>
            <li>Unnecessary sensitive government ID documents in sandbox mode</li>
          </ul>

          <h2>Regulatory &amp; Data Protection Readiness</h2>
          <p>
            Sampati is structured around Indian Digital Personal Data Protection
            Act (DPDPA) consent logging, RBI FEMA purpose-code capture, and
            double-entry auditability. Live production deployment requires
            onboarding with regulated US/UAE remittance partners and an Indian
            AD Category-I payout partner.
          </p>

          <h2>Children</h2>
          <p>
            Sampati accounts should be administered by adult household members
            (18+). Dependant envelopes and spending limits are managed by
            authorized household administrators.
          </p>

          <p className="sobre-privacy-back">
            <Link href="/">← Back to Sampati home</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
