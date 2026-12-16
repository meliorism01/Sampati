import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  FileSpreadsheet,
  Globe2,
  LockKeyhole,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";

const ENVELOPE_PREVIEW = [
  { name: "Rent & Housing", budget: "₹25,000", balance: "₹25,000", pct: 100 },
  { name: "Groceries", budget: "₹18,000", balance: "₹13,750", pct: 76 },
  { name: "Education", budget: "₹15,000", balance: "₹13,050", pct: 87 },
  { name: "Healthcare", budget: "₹10,000", balance: "₹9,640", pct: 96 },
  { name: "EMIs & Loans", budget: "₹12,000", balance: "₹12,000", pct: 100 },
  { name: "Utilities", budget: "₹6,000", balance: "₹3,160", pct: 53 },
];

export default function IndiaNriLandingPage() {
  return (
    <div className="min-h-screen bg-[#f7f8f6] text-[#111a15]">
      <header className="border-b border-[#e2e8e3] bg-white/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#0d5c46] text-white font-semibold">
              ₹
            </span>
            <span className="text-lg font-semibold tracking-tight">Sobre</span>
            <span className="hidden sm:inline-block text-xs font-medium bg-[#eaf4ef] text-[#0d5c46] px-2.5 py-0.5 rounded-full">
              India NRI Family Platform
            </span>
          </div>
          <nav className="flex items-center gap-3 text-sm">
            <Link href="/auth/login" className="px-3 py-1.5 text-[#334139] hover:text-[#0d5c46] font-medium">
              Sign in
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0d5c46] hover:bg-[#094736] text-white font-medium transition"
            >
              Open Workspace <ArrowRight className="w-4 h-4" />
            </Link>
          </nav>
        </div>
      </header>

      <section className="max-w-6xl mx-auto px-5 pt-14 pb-16 grid lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 text-xs font-medium bg-white border border-[#dce4de] px-3 py-1.5 rounded-full text-[#2c3a33]">
            <Globe2 className="w-3.5 h-3.5 text-[#0d5c46]" />
            US (USD) &amp; UAE (AED) → India (INR) Cross-Border Household Finance
          </div>

          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight leading-[1.12]">
            Structured household budgeting for NRIs supporting family in India.
          </h1>

          <p className="text-base sm:text-lg text-[#4a5951] max-w-2xl leading-relaxed">
            Replace unstructured lump-sum transfers with purpose-based INR envelopes, an immutable
            double-entry PostgreSQL financial ledger, Indian GST receipt intelligence powered by
            Qwen3-VL, and extensible US→India &amp; UAE→India remittance workflows.
          </p>

          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              href="/auth/login"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#0d5c46] hover:bg-[#094736] text-white font-medium text-sm transition"
            >
              Launch Demo Dashboard <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/auth/register"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white border border-[#cfd8d2] hover:border-[#0d5c46] text-[#111a15] font-medium text-sm transition"
            >
              Register NRI / Family Account
            </Link>
          </div>

          <div className="rounded-xl bg-[#fffbeb] border border-[#f5e1a4] px-4 py-3 text-xs text-[#73520c]">
            <strong>Sandbox Disclosure:</strong> Cross-border US→India and UAE→India remittance
            settlements, KYC/AML checks, and indicative FX quotes run in local{" "}
            <strong>SANDBOX SIMULATION</strong> mode. Production execution requires licensed AD
            Category-I / MSB / CBUAE provider credentials.
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white border border-[#dce4de] rounded-2xl p-6 shadow-sm space-y-5">
            <div className="flex items-center justify-between border-b border-[#edf1ee] pb-4">
              <div>
                <div className="text-xs uppercase tracking-wider text-[#5d6c64]">
                  Sharma Family Household
                </div>
                <div className="text-2xl font-semibold font-mono mt-0.5">₹1,16,273.85</div>
                <div className="text-xs text-[#56635c] mt-0.5">
                  Authoritative ledger balance across 14 INR envelopes
                </div>
              </div>
              <span className="text-xs font-medium bg-[#eaf4ef] text-[#0d5c46] px-2.5 py-1 rounded-md">
                INR • Double-Entry
              </span>
            </div>

            <div className="space-y-3">
              {ENVELOPE_PREVIEW.map((env) => (
                <div key={env.name} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-[#1b2721]">{env.name}</span>
                    <span className="font-mono text-[#425249]">
                      {env.balance} <span className="text-[#7c8b83]">/ {env.budget}</span>
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#eef2ef] overflow-hidden">
                    <div
                      className="h-full bg-[#0d5c46] rounded-full"
                      style={{ width: `${env.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-5 pb-20">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <FeatureCard
            icon={<Wallet className="w-5 h-5 text-[#0d5c46]" />}
            title="14 Purpose-Based INR Envelopes"
            desc="Allocate across Household Essentials, Groceries, Education, Healthcare, Rent, Utilities, Insurance, EMIs, Emergency Fund, Savings, and custom categories."
          />
          <FeatureCard
            icon={<FileSpreadsheet className="w-5 h-5 text-[#0d5c46]" />}
            title="Double-Entry PostgreSQL Ledger"
            desc="Every settlement, allocation, transfer, and expense writes balanced debit/credit rows in exact integer paise with immutable audit triggers."
          />
          <FeatureCard
            icon={<Building2 className="w-5 h-5 text-[#0d5c46]" />}
            title="US→India & UAE→India Corridors"
            desc="Provider-independent adapter with transparent FX quotes, fee breakdowns, IFSC beneficiary validation, and a strict 12-state lifecycle."
          />
          <FeatureCard
            icon={<ReceiptText className="w-5 h-5 text-[#0d5c46]" />}
            title="Indian GST Receipt Intelligence"
            desc="Local Qwen3-VL-2B-Instruct extracts GSTIN, CGST, SGST, IGST, line items, and category suggestions—always requiring human confirmation before posting."
          />
          <FeatureCard
            icon={<Sparkles className="w-5 h-5 text-[#0d5c46]" />}
            title="Validated Natural-Language Intents"
            desc="Ask spending questions or prepare allocations in plain English. Deterministic backend RBAC validates every intent before any balance change."
          />
          <FeatureCard
            icon={<CalendarClock className="w-5 h-5 text-[#0d5c46]" />}
            title="Recurring Bills & FEMA Compliance"
            desc="Track BESCOM electricity, water, rent, school fees, and loan EMIs alongside simulated RBI FEMA purpose codes (P1301/P1302/P1306) and audit logs."
          />
        </div>

        <div className="mt-10 rounded-2xl bg-white border border-[#dfe5df] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <LockKeyhole className="w-5 h-5 text-[#0d5c46] mt-0.5 shrink-0" />
            <div className="text-sm text-[#425249]">
              <strong className="text-[#111a15]">Role-Based Household Access:</strong> Separate
              perspectives and enforced backend permissions for NRI Senders, Indian Recipients,
              Household Admins, and Dependants.
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs text-[#56635c] shrink-0">
            <ShieldCheck className="w-4 h-4 text-[#0d5c46]" />
            <span>PostgreSQL 18 + Local Qwen3-VL</span>
          </div>
        </div>
      </section>
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div className="bg-white border border-[#dfe5df] rounded-2xl p-5 space-y-2.5">
      <div className="h-9 w-9 rounded-lg bg-[#eaf4ef] flex items-center justify-center">
        {icon}
      </div>
      <h2 className="font-semibold text-base text-[#111a15]">{title}</h2>
      <p className="text-sm text-[#516058] leading-relaxed">{desc}</p>
    </div>
  );
}
