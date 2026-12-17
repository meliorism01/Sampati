"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRightIcon,
  CaretDownIcon,
  ClockIcon,
  CurrencyDollarIcon,
  EyeIcon,
  GithubLogoIcon,
  LockIcon,
  ShieldIcon,
} from "@phosphor-icons/react";

import { LOGO_SRC } from "@/lib/config";
import { SiteHeader } from "@/components/sobre/SiteHeader";
import { OpenSobreButton } from "@/components/sobre/OpenSobreButton";
import { Reveal } from "@/components/sobre/Reveal";

function useInView<T extends HTMLElement>() {
  const [node, setNode] = useState<T | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true);
            io.disconnect();
            return;
          }
        }
      },
      { rootMargin: "0px 0px -15% 0px", threshold: 0.2 },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [node]);

  return [setNode, inView] as const;
}

function useTween(active: boolean, durationMs: number, delayMs = 0) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let start = 0;
    const step = (now: number) => {
      if (start === 0) start = now + delayMs;
      if (now < start) {
        raf = requestAnimationFrame(step);
        return;
      }
      const t = Math.min(1, (now - start) / durationMs);
      setProgress(t);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [active, durationMs, delayMs]);
  return progress;
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);

const formatInrNumber = (n: number) =>
  n.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const STATS = [
  {
    num: "$129B+",
    desc: "remitted to India annually by NRIs, yet household budgeting remains unstructured.",
  },
  {
    num: ["1", "3"] as const,
    desc: "cross-border families report unexpected school, medical, or EMI shortfalls.",
  },
  {
    num: "14",
    desc: "purpose-based INR envelopes built for Indian household essentials, rent, tuition, and care.",
  },
  {
    num: "24/7",
    desc: "shared ledger visibility between NRI senders in the US or UAE and family in India.",
  },
];

const STEPS = [
  {
    num: 1,
    fil: "Open a Sampati Household.",
    body:
      "Create your family wallet in under a minute and invite parents, spouse, or dependants with role-based permissions.",
  },
  {
    num: 2,
    fil: "Quote & remit from US or UAE.",
    body:
      "See transparent USD→INR or AED→INR quotes, transfer fees, and FEMA purpose codes before initiating in sandbox mode.",
  },
  {
    num: 3,
    fil: "Split across 14 INR envelopes.",
    body:
      "₹1,00,000 received settles into a balanced PostgreSQL ledger—ready for Groceries, Education, Rent, Healthcare, EMIs, and Savings.",
  },
  {
    num: 4,
    fil: "Every rupee accounted for.",
    body:
      "Scan Indian GST receipts with Qwen3-VL, track due electricity or loan bills, and lock sensitive envelopes with full audit logs.",
  },
];

const TRUST = [
  {
    icon: <ShieldIcon weight="fill" size={18} />,
    title: "Immutable double-entry ledger",
    body: "Every INR settlement, envelope allocation, and household expense posts balanced debit and credit entries in exact paise.",
  },
  {
    icon: <EyeIcon weight="fill" size={18} />,
    title: "Nothing hidden",
    body: "Senders abroad and recipients in India share one real-time activity feed, GST receipt archive, and audit trail.",
  },
  {
    icon: <CurrencyDollarIcon weight="bold" size={18} />,
    title: "Human-in-the-loop AI",
    body: "Local Qwen3-VL extracts Indian GSTIN, CGST/SGST, and spending intents—never moving money without your explicit confirmation.",
  },
];

const SENDER_POINTS = [
  "See where every rupee goes across India, in real time.",
  "Compare USD→INR and AED→INR quotes, fees, and expected INR payout.",
  "Set envelope budgets, spending limits, and locks from abroad.",
  "Track recurring rent, BESCOM bills, school fees, and home loan EMIs.",
];

const FAMILY_POINTS = [
  "Clear INR envelope balances for groceries, utilities, and medical care.",
  "Scan Indian GST receipts in seconds and confirm before posting.",
  "No awkward calls over who paid which bill or when an EMI is due.",
  "Dedicated Emergency Fund and Savings goals kept separate from daily spend.",
];

const FAQS = [
  {
    q: "Is Sampati a licensed Indian bank or remittance operator?",
    a: "No. Sampati is a household financial management platform and ledger. Cross-border US→India and UAE→India remittance transfers and RBI/FEMA checks run in clearly labelled sandbox simulation mode locally; live settlement requires an authorised AD Category-I / MSB / CBUAE partner.",
  },
  {
    q: "Which countries and currencies are supported?",
    a: "Domestic household wallets and envelopes operate in Indian Rupees (INR) with Indian numbering (₹1,00,000.00). Active sandbox remittance corridors cover United States (USD→INR) and UAE (AED→INR), with extensible adapters prepared for UK, Canada, Australia, Singapore, and Saudi Arabia.",
  },
  {
    q: "How does AI receipt scanning work?",
    a: "Sampati runs Qwen/Qwen3-VL-2B-Instruct locally via a dedicated FastAPI inference service. It extracts merchant names, GSTIN, CGST/SGST/IGST, line items, and category suggestions, flags duplicates by SHA-256 hash, and waits for human confirmation before posting to the ledger.",
  },
  {
    q: "Can different family members have different permissions?",
    a: "Yes. Household Admins, NRI Senders, Indian Recipients, and Dependants have distinct backend RBAC permissions—controlling who can initiate remittances, allocate envelope budgets, lock envelopes, or spend within monthly limits.",
  },
  {
    q: "Where is my household financial data stored?",
    a: "Locally in PostgreSQL 18 via standard SQL migrations and a double-entry ledger schema, ready for managed cloud PostgreSQL deployment without relying on third-party hosted BaaS locks.",
  },
];

export default function Landing() {
  const [openFaq, setOpenFaq] = useState(0);
  return (
    <>
      <IndiaLandingHeader />
      <Hero />
      <Problem />
      <HowItWorks />
      <Product />
      <Trust />
      <TwoSides />
      <Faq openFaq={openFaq} setOpenFaq={setOpenFaq} />
      <FinalCTA />
      <Footer />
    </>
  );
}

function IndiaLandingHeader() {
  return (
    <SiteHeader
      variant="landing"
      right={
        <>
          <Link href="/auth/login" className="sobre-btn-nav sobre-btn-nav-soft">
            Sign in
          </Link>
          <OpenSobreButton className="sobre-btn-nav">
            <span>
              Open<span className="sobre-btn-nav-tail"> Sampati</span>
            </span>
          </OpenSobreButton>
        </>
      }
    />
  );
}

function Hero() {
  return (
    <section id="top" className="sobre-hero">
      <div className="sobre-hero-content">
        <h1 className="sobre-hero-headline">
          Sampati.
          <br />
          Bringing family{" "}
          <em className="sobre-hero-accent">wealth together</em>.
        </h1>
        <p className="sobre-hero-subhead">
          The shared household wallet for NRIs supporting family in India.
          Remit with clarity, budget across 14 INR envelopes, and track every
          rupee on one double-entry ledger.
        </p>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 12,
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <OpenSobreButton className="sobre-hero-cta">
            Open Sampati Workspace
            <ArrowRightIcon weight="bold" size={16} />
          </OpenSobreButton>
          <Link href="/auth/login" className="sobre-btn-ghost-large">
            Sign in with demo account
          </Link>
        </div>
      </div>
    </section>
  );
}

function Problem() {
  return (
    <section
      id="problem"
      className="sobre-section"
      style={{ background: "var(--surface-alt)" }}
    >
      <div className="sobre-container">
        <div className="sobre-section-head">
          <h2 className="sobre-h2">
            Money sent home,{" "}
            <em className="sobre-em">without a shared plan.</em>
          </h2>
          <p className="sobre-lede" style={{ marginTop: 16 }}>
            Billions flow into Indian households every year—yet lump-sum bank
            transfers leave rent, healthcare, tuition, and long-term savings
            mixed in one account.
          </p>
        </div>

        <Reveal className="sobre-stat-grid" data-stagger="">
          {STATS.map((s, i) => (
            <div key={i} className="sobre-stat-card">
              <div className="sobre-stat-num">
                {Array.isArray(s.num) ? (
                  <>
                    {s.num[0]}
                    <span
                      style={{
                        fontSize: "0.45em",
                        color: "var(--text-2)",
                      }}
                    >
                      &nbsp;in&nbsp;
                    </span>
                    {s.num[1]}
                  </>
                ) : (
                  s.num
                )}
              </div>
              <div className="sobre-stat-desc">{s.desc}</div>
            </div>
          ))}
        </Reveal>
        <div className="sobre-sources">
          Sandbox simulation mode • US (USD→INR) &amp; UAE (AED→INR) • Local PostgreSQL Ledger
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section id="how" className="sobre-section">
      <div className="sobre-container">
        <div className="sobre-section-head">
          <h2 className="sobre-h2">
            Sending home to India,{" "}
            <em className="sobre-em">simplified.</em>
          </h2>
          <p className="sobre-lede" style={{ marginTop: 16 }}>
            Four clear steps. One shared ledger for the NRI sender abroad and
            parents or family in India.
          </p>
        </div>

        <Reveal className="sobre-steps" data-stagger="">
          {STEPS.map((s) => (
            <div key={s.num} className="sobre-step">
              <div className="sobre-step-num">{s.num}</div>
              <div className="sobre-step-fil">{s.fil}</div>
              <p>{s.body}</p>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

function Product() {
  return (
    <section
      id="product"
      className="sobre-section"
      style={{ background: "var(--surface-alt)" }}
    >
      <div className="sobre-container">
        <div className="sobre-section-head">
          <h2 className="sobre-h2">
            Not just a transfer.{" "}
            <em className="sobre-em">A plan for the family.</em>
          </h2>
        </div>

        <FeatureRow>
          <SplitVisual />
          <FeatureCopy
            heading={
              <>
                Decide once.{" "}
                <em className="sobre-em">Every rupee has an envelope.</em>
              </>
            }
            body={
              <>
                ₹1,00,000 in → ₹35,000 Groceries &amp; Essentials, ₹25,000 Rent
                &amp; Housing, ₹20,000 Education, ₹20,000 Emergency &amp;
                Savings. Calculated in exact paise on a double-entry ledger.
              </>
            }
          />
        </FeatureRow>

        <FeatureRow reverse>
          <MembersVisual />
          <FeatureCopy
            heading={
              <>
                Role-based controls. Lock the{" "}
                <em className="sobre-em">important envelopes.</em>
              </>
            }
            body={
              <>
                Set monthly spending limits for dependants, separate NRI sender
                and Indian recipient actions, and lock Tuition, Insurance, or
                Emergency envelopes whenever needed.
              </>
            }
          />
        </FeatureRow>

        <FeatureRow>
          <SavingsVisual />
          <FeatureCopy
            heading={
              <>
                Track goals &amp; bills{" "}
                <em className="sobre-em">before they slip.</em>
              </>
            }
            body={
              <>
                Monitor your parents&apos; Emergency Fund, upcoming electricity,
                internet, rent, and home-loan EMIs—and scan Indian GST receipts
                with local Qwen3-VL OCR.
              </>
            }
          />
        </FeatureRow>
      </div>
    </section>
  );
}

function FeatureRow({
  children,
  reverse,
}: {
  children: React.ReactNode;
  reverse?: boolean;
}) {
  return (
    <Reveal className={`sobre-feat-row${reverse ? " reverse" : ""}`}>
      {children}
    </Reveal>
  );
}

function FeatureCopy({
  heading,
  body,
}: {
  heading: React.ReactNode;
  body: React.ReactNode;
}) {
  return (
    <div className="sobre-feat">
      <h2>{heading}</h2>
      <p>{body}</p>
    </div>
  );
}

function SplitVisual() {
  const [ref, inView] = useInView<HTMLDivElement>();
  const p1 = easeOutQuart(useTween(inView, 400, 200));
  const p2 = easeOutQuart(useTween(inView, 400, 600));
  const p3 = easeOutQuart(useTween(inView, 400, 1000));
  const p4 = easeOutQuart(useTween(inView, 400, 1400));

  const rows = [
    { name: "Groceries & Essentials", pct: 35, amt: 35000 * p1, color: "#0F6B3A" },
    { name: "Rent & Housing", pct: 25, amt: 25000 * p2, color: "#22A45C" },
    { name: "Education & Healthcare", pct: 20, amt: 20000 * p3, color: "#4DC484" },
    { name: "Emergency & Savings", pct: 20, amt: 20000 * p4, color: "#9C9C97" },
  ];

  return (
    <div ref={ref} className="sobre-feat-visual">
      <section className="sobre-v2-hero" aria-label="Sample household balance">
        <div className="hero-title-row">
          <div className="hero-title-left">
            <span className="hero-title-name">Sharma Family Household</span>
          </div>
          <span
            className="tabular"
            style={{
              fontSize: 11,
              fontWeight: 700,
              background: "rgba(255,255,255,0.18)",
              padding: "4px 10px",
              borderRadius: 999,
            }}
          >
            INR
          </span>
        </div>
        <div className="label">Available household balance</div>
        <div className="amount" style={{ marginBottom: 14 }}>
          ₹1,00,000<span className="cents">.00</span>
        </div>

        <div className="sobre-v2-splitbar" style={{ marginBottom: 0 }}>
          <div className="head">Envelope Allocation (14 Indian Categories)</div>
          <div className="track">
            {rows.map((r) => (
              <div
                key={r.name}
                className="seg"
                style={{ width: `${r.pct}%`, background: r.color }}
              >
                <b>{r.pct}%</b>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
            {rows.map((r) => (
              <div
                key={r.name}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: 13,
                  color: "var(--sobre-text-1)",
                }}
              >
                <span className="item">
                  <span className="swatch" style={{ background: r.color }} />
                  {r.name}
                </span>
                <b className="tabular">₹{formatInrNumber(r.amt)}</b>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

function MembersVisual() {
  const [ref, inView] = useInView<HTMLDivElement>();
  const [dailyOn, setDailyOn] = useState(false);
  const [savingsOn, setSavingsOn] = useState(false);
  useEffect(() => {
    if (!inView) return;
    const t1 = window.setTimeout(() => setDailyOn(true), 400);
    const t2 = window.setTimeout(() => setSavingsOn(true), 1100);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [inView]);
  return (
    <div ref={ref} className="sobre-feat-visual">
      <div className="sobre-label" style={{ marginBottom: 14 }}>
        Household governance &amp; RBAC
      </div>
      <div className="sobre-policy-stack">
        <PolicyRow
          icon={<ClockIcon weight="fill" size={18} />}
          title="Monthly limit for Dependant (₹15,000)"
          tint="accent"
          toggleOn={dailyOn}
        />
        <PolicyRow
          icon={<LockIcon weight="fill" size={18} />}
          title="Education & Tuition protected"
          tint="muted"
          toggleOn={false}
        />
        <PolicyRow
          icon={<LockIcon weight="fill" size={18} />}
          title="Emergency Fund locked"
          subtitle="Admin approval required to unlock"
          tint="danger"
          toggleOn={savingsOn}
          toggleDisabled
        />
      </div>
    </div>
  );
}

function PolicyRow({
  icon,
  title,
  subtitle,
  tint,
  toggleOn,
  toggleDisabled,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  tint: "accent" | "danger" | "muted";
  toggleOn: boolean;
  toggleDisabled?: boolean;
}) {
  const iconTint =
    tint === "danger"
      ? { bg: "var(--sobre-danger-soft)", fg: "var(--sobre-danger)" }
      : tint === "accent"
        ? { bg: "var(--accent-soft)", fg: "var(--sobre-accent)" }
        : { bg: "var(--surface-alt)", fg: "var(--text-3)" };
  const trackOn =
    tint === "danger" ? "var(--sobre-danger)" : "var(--sobre-accent)";
  return (
    <div
      className="sobre-card-flat"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "14px 16px",
      }}
    >
      <div
        style={{
          width: 38,
          height: 38,
          flexShrink: 0,
          borderRadius: 10,
          background: iconTint.bg,
          color: iconTint.fg,
          display: "grid",
          placeItems: "center",
        }}
      >
        {icon}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontWeight: 600,
            fontSize: 14,
            color: "var(--text-1)",
            lineHeight: 1.25,
          }}
        >
          {title}
        </div>
        {subtitle ? (
          <div
            style={{
              fontSize: 11,
              color: "var(--text-3)",
              fontWeight: 500,
              letterSpacing: "0.02em",
              marginTop: 2,
            }}
          >
            {subtitle}
          </div>
        ) : null}
      </div>
      <div
        aria-hidden
        style={{
          width: 44,
          height: 26,
          borderRadius: 999,
          padding: 2,
          background: toggleOn ? trackOn : "var(--border-strong)",
          transition: "background .3s ease",
          opacity: toggleDisabled ? 0.75 : 1,
          flexShrink: 0,
          position: "relative",
        }}
      >
        <span
          style={{
            width: 22,
            height: 22,
            borderRadius: "50%",
            background: "#fff",
            boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
            display: "block",
            transform: `translateX(${toggleOn ? 18 : 0}px)`,
            transition: "transform .3s cubic-bezier(.4,.6,.2,1)",
          }}
        />
      </div>
    </div>
  );
}

function SavingsVisual() {
  const [ref, inView] = useInView<HTMLDivElement>();
  const balP = easeOutCubic(useTween(inView, 2400));
  const corpusInr = 125000 * balP;
  return (
    <div ref={ref} className="sobre-feat-visual">
      <div className="sobre-label" style={{ marginBottom: 10 }}>
        Parents Medical Emergency Corpus
      </div>
      <div
        className="tabular"
        style={{
          fontSize: 34,
          fontWeight: 700,
          color: "var(--text-1)",
          letterSpacing: "-0.01em",
        }}
      >
        ₹{formatInrNumber(corpusInr)}
      </div>
      <div
        className="tabular"
        style={{
          fontSize: 13,
          color: "var(--sobre-primary)",
          fontWeight: 600,
          marginTop: 6,
        }}
      >
        Tracked inside double-entry INR ledger
      </div>

      <svg
        viewBox="0 0 400 120"
        style={{ marginTop: 22, width: "100%", height: 140 }}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="sparkfill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#22A45C" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#22A45C" stopOpacity="0" />
          </linearGradient>
          <clipPath id="sparkclip">
            <rect x="0" y="0" width={400 * balP} height="120" />
          </clipPath>
        </defs>
        <line
          x1="0"
          y1="119"
          x2="400"
          y2="119"
          strokeWidth={1}
          style={{ stroke: "var(--border)" }}
        />
        <path
          d="M0,100 L40,92 L80,86 L120,80 L160,70 L200,66 L240,58 L280,50 L320,38 L360,28 L400,18 L400,120 L0,120 Z"
          fill="url(#sparkfill)"
          clipPath="url(#sparkclip)"
        />
      </svg>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 11,
          color: "var(--text-3)",
          marginTop: 6,
        }}
      >
        <span>Jan</span>
        <span>Mar</span>
        <span>May</span>
        <span>Jul</span>
        <span>Sep</span>
        <span>Nov</span>
      </div>
      <p
        style={{
          fontSize: 11,
          color: "var(--text-3)",
          marginTop: 14,
          lineHeight: 1.45,
        }}
      >
        Illustrative goal progress. Sampati tracks household budgets and does
        not offer regulated investment returns.
      </p>
    </div>
  );
}

function Trust() {
  return (
    <section id="trust" className="sobre-section">
      <div className="sobre-container">
        <div className="sobre-section-head">
          <h2 className="sobre-h2">
            Architecture you can <em className="sobre-em">actually verify.</em>
          </h2>
          <p className="sobre-lede" style={{ marginTop: 16 }}>
            Backed by local PostgreSQL 18, exact minor-unit arithmetic, a
            provider-independent cross-border remittance engine (sandboxed for
            US→India and UAE→India), and human-confirmed Indian GST receipt
            extraction.
          </p>
        </div>

        <Reveal className="sobre-trust-grid" data-stagger="">
          {TRUST.map((t) => (
            <div key={t.title} className="sobre-trust-card">
              <div className="icon">{t.icon}</div>
              <h3>{t.title}</h3>
              <p>{t.body}</p>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

function TwoSides() {
  return (
    <section
      id="two-sides"
      className="sobre-section"
      style={{ background: "var(--surface-alt)" }}
    >
      <div className="sobre-container">
        <div className="sobre-section-head">
          <h2 className="sobre-h2">
            For the NRI sender. For family in India.{" "}
            <em className="sobre-em">Same ledger.</em>
          </h2>
        </div>

        <Reveal className="sobre-duo">
          <div className="sobre-duo-col surface">
            <h3>Send from US or UAE with clarity.</h3>
            <ul>
              {SENDER_POINTS.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </div>
          <div className="sobre-duo-col green">
            <h3>Every Indian household need organized.</h3>
            <ul>
              {FAMILY_POINTS.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function Faq({
  openFaq,
  setOpenFaq,
}: {
  openFaq: number;
  setOpenFaq: (i: number) => void;
}) {
  return (
    <section className="sobre-section" id="about">
      <div className="sobre-container">
        <div className="sobre-section-head">
          <h2 className="sobre-h2">Frequently asked questions</h2>
        </div>
        <div className="sobre-faq">
          {FAQS.map((item, i) => (
            <div
              key={item.q}
              className={`sobre-faq-item${openFaq === i ? " open" : ""}`}
            >
              <button
                type="button"
                className="sobre-faq-q"
                onClick={() => setOpenFaq(openFaq === i ? -1 : i)}
              >
                <span>{item.q}</span>
                <CaretDownIcon
                  weight="bold"
                  size={20}
                  className="chev"
                />
              </button>
              <div className="sobre-faq-a">
                <div className="sobre-faq-a-inner">{item.a}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCTA() {
  return (
    <section id="final-cta" className="sobre-final-cta">
      <div className="sobre-container">
        <h2>
          <em className="sobre-em">Open Sampati.</em> Align the household.
        </h2>
        <p className="lede sobre-lede">
          Sign in with the seeded NRI &amp; Indian family demo accounts or
          create a new household in seconds.
        </p>
        <OpenSobreButton className="sobre-hero-cta">
          Open Sampati Dashboard
          <ArrowRightIcon weight="bold" size={16} />
        </OpenSobreButton>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="sobre-footer">
      <div className="sobre-container">
        <div>
          <div className="sobre-brand">
            <Image
              src={LOGO_SRC}
              alt="Sampati"
              width={32}
              height={32}
            />
            <span className="sobre-brand-name">Sampati</span>
          </div>
          <p
            style={{
              marginTop: 16,
              fontSize: 14,
              maxWidth: "36ch",
              color: "var(--text-2)",
            }}
          >
            Bringing Family Wealth Together. India-focused NRI financial
            management powered by PostgreSQL double-entry accounting and local
            Qwen3-VL OCR.
          </p>
        </div>
        <div className="sobre-footer-bottom">
          <div>© 2026 Sampati • Bringing Family Wealth Together</div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 20,
              color: "var(--text-3)",
            }}
          >
            <Link
              href="/privacy"
              style={{ color: "var(--text-2)", fontSize: 13 }}
            >
              Privacy
            </Link>
            <a
              href="https://github.com/meliorism01/Sobre"
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub"
            >
              <GithubLogoIcon weight="fill" size={18} />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
