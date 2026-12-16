"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Globe2,
  LogOut,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { SiteHeader } from "@/components/sobre/SiteHeader";
import { RemittancePanel } from "@/components/india/RemittancePanel";
import { EnvelopesPanel } from "@/components/india/EnvelopesPanel";
import { ObligationsGoalsPanel } from "@/components/india/ObligationsGoalsPanel";
import { AiAssistantPanel } from "@/components/india/AiAssistantPanel";
import { ComplianceAuditPanel } from "@/components/india/ComplianceAuditPanel";
import {
  formatMinor,
  formatMinorParts,
  type DashboardData,
  type HouseholdOption,
} from "@/components/india/types";

type ActiveTab = "envelopes" | "remittances" | "obligations" | "ai" | "compliance";
type ViewPerspective = "NRI_SENDER" | "INDIAN_RECIPIENT" | "SHARED_HOUSEHOLD";

const BAR_COLORS = ["#0F6B3A", "#22A45C", "#4DC484", "#7DD4A4", "#9C9C97"] as const;

export default function IndiaNriDashboardPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<{
    id: string;
    email: string;
    fullName: string;
    primaryRole: string;
  } | null>(null);
  const [households, setHouseholds] = useState<HouseholdOption[]>([]);
  const [selectedHouseholdId, setSelectedHouseholdId] = useState<string>("");
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);

  const [tab, setTab] = useState<ActiveTab>("envelopes");
  const [perspective, setPerspective] = useState<ViewPerspective>("SHARED_HOUSEHOLD");

  const [newHhName, setNewHhName] = useState("");
  const [newHhCorridor, setNewHhCorridor] = useState("US_IN");
  const [creatingHh, setCreatingHh] = useState(false);

  const loadDashboard = useCallback(async (hhId: string) => {
    const res = await fetch(`/api/households/${hhId}/dashboard`, { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setDashboard(json);
    }
  }, []);

  const bootstrap = useCallback(async () => {
    try {
      const meRes = await fetch("/api/auth/me", { cache: "no-store" });
      if (meRes.status === 401) {
        setUser(null);
        setHouseholds([]);
        setDashboard(null);
        return;
      }
      const me = await meRes.json();
      setUser(me.user);
      setHouseholds(me.households || []);

      if (me.user?.primaryRole === "NRI_SENDER") setPerspective("NRI_SENDER");
      else if (me.user?.primaryRole === "INDIAN_RECIPIENT") setPerspective("INDIAN_RECIPIENT");

      const firstId = me.households?.[0]?.id;
      if (firstId) {
        setSelectedHouseholdId(firstId);
        await loadDashboard(firstId);
      }
    } finally {
      setLoading(false);
    }
  }, [loadDashboard]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!active) return;
      await bootstrap();
    })();
    return () => {
      active = false;
    };
  }, [bootstrap]);

  async function handleHouseholdSwitch(hhId: string) {
    setSelectedHouseholdId(hhId);
    await loadDashboard(hhId);
  }

  async function handleCreateHousehold(e: FormEvent) {
    e.preventDefault();
    if (!newHhName.trim()) return;
    setCreatingHh(true);
    try {
      const res = await fetch("/api/households", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newHhName,
          primaryCorridor: newHhCorridor,
        }),
      });
      if (res.ok) {
        setNewHhName("");
        await bootstrap();
      }
    } finally {
      setCreatingHh(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/auth/login");
  }

  if (loading) {
    return (
      <div className="sobre-app">
        <SiteHeader variant="app" />
        <main className="flex-1 flex items-center justify-center text-sm" style={{ color: "var(--sobre-text-2)" }}>
          Loading Sobre India NRI workspace…
        </main>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="sobre-app">
        <SiteHeader
          variant="landing"
          right={
            <Link href="/auth/login" className="sobre-btn-nav">
              Sign in
            </Link>
          }
        />
        <main className="flex-1 flex items-center justify-center px-4">
          <div
            className="sobre-card-flat max-w-md w-full text-center space-y-4"
            style={{ padding: 32, borderRadius: 16, boxShadow: "var(--sobre-shadow-sm)" }}
          >
            <h1 className="font-serif" style={{ fontSize: 26 }}>
              Sign in to your Sobre
            </h1>
            <p className="text-sm" style={{ color: "var(--sobre-text-2)" }}>
              Authenticate with your local Sobre NRI or Indian family account to view your
              household envelopes and double-entry ledger.
            </p>
            <div className="flex justify-center gap-3 pt-1">
              <Link
                href="/auth/login"
                className="sobre-btn sobre-btn-primary px-5 py-2.5 text-sm font-medium"
                style={{ borderRadius: "var(--r-btn)" }}
              >
                Sign in
              </Link>
              <Link
                href="/auth/register"
                className="sobre-btn sobre-btn-soft px-5 py-2.5 text-sm font-medium"
                style={{ borderRadius: "var(--r-btn)" }}
              >
                Register
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const heroParts = dashboard
    ? formatMinorParts(dashboard.summary.availableHouseholdBalanceMinor, "INR")
    : { prefix: "₹", whole: "0", cents: "00" };

  // Compute top funded envelopes for the signature Sobre splitbar inside BalanceHero
  const fundedEnvelopes = dashboard
    ? dashboard.envelopes
        .filter((e) => BigInt(e.balance_minor) > 0n)
        .sort((a, b) =>
          BigInt(b.balance_minor) > BigInt(a.balance_minor) ? 1 : -1,
        )
    : [];
  const totalAllocatedBig = fundedEnvelopes.reduce(
    (acc, e) => acc + BigInt(e.balance_minor),
    0n,
  );
  const topSplit = fundedEnvelopes.slice(0, 4);
  const otherSplitMinor = fundedEnvelopes
    .slice(4)
    .reduce((acc, e) => acc + BigInt(e.balance_minor), 0n);

  const splitSegments =
    totalAllocatedBig > 0n
      ? [
          ...topSplit.map((e, i) => ({
            label: e.name,
            minor: BigInt(e.balance_minor),
            pct: Math.max(
              4,
              Number((BigInt(e.balance_minor) * 100n) / totalAllocatedBig),
            ),
            color: BAR_COLORS[i % BAR_COLORS.length],
          })),
          ...(otherSplitMinor > 0n
            ? [
                {
                  label: "Other Envelopes",
                  minor: otherSplitMinor,
                  pct: Math.max(
                    4,
                    Number((otherSplitMinor * 100n) / totalAllocatedBig),
                  ),
                  color: BAR_COLORS[4],
                },
              ]
            : []),
        ]
      : [];

  return (
    <div className="sobre-app has-dock">
      <SiteHeader
        variant="app"
        center={
          households.length > 0 ? (
            <div className="sobre-wallet-pill">
              <select
                aria-label="Select household"
                value={selectedHouseholdId}
                onChange={(e) => handleHouseholdSwitch(e.target.value)}
                className="bg-transparent focus:outline-none cursor-pointer"
                style={{ fontFamily: "var(--serif)", fontSize: 15, fontWeight: 600 }}
              >
                {households.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.role})
                  </option>
                ))}
              </select>
            </div>
          ) : undefined
        }
        right={
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-semibold" style={{ color: "var(--sobre-text-1)" }}>
                {user.fullName}
              </div>
              <div className="text-[11px]" style={{ color: "var(--sobre-text-3)" }}>
                {user.email}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="sobre-btn-nav sobre-btn-nav-soft inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign out
            </button>
          </div>
        }
      />

      <main className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-6">
        {!dashboard ? (
          <form
            onSubmit={handleCreateHousehold}
            className="sobre-card-flat max-w-lg mx-auto space-y-4"
            style={{ padding: 28, borderRadius: 16 }}
          >
            <h1 className="font-serif flex items-center gap-2" style={{ fontSize: 24 }}>
              <Plus className="w-5 h-5" style={{ color: "var(--sobre-primary)" }} /> Create Your
              Indian Family Sobre
            </h1>
            <p className="text-sm" style={{ color: "var(--sobre-text-2)" }}>
              Provisions an INR double-entry ledger and all 14 purpose-based Indian envelopes.
            </p>
            <input
              type="text"
              required
              value={newHhName}
              onChange={(e) => setNewHhName(e.target.value)}
              placeholder="e.g. Nair Family Household"
              className="w-full px-3 py-2 text-sm rounded-lg"
              style={{ border: "1px solid var(--sobre-border-strong)" }}
            />
            <select
              value={newHhCorridor}
              onChange={(e) => setNewHhCorridor(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-white"
              style={{ border: "1px solid var(--sobre-border-strong)" }}
            >
              <option value="US_IN">United States → India (USD → INR)</option>
              <option value="AE_IN">UAE → India (AED → INR)</option>
            </select>
            <button
              type="submit"
              disabled={creatingHh}
              className="sobre-btn sobre-btn-primary w-full py-2.5 text-sm font-medium"
              style={{ borderRadius: "var(--r-btn)" }}
            >
              {creatingHh ? "Creating…" : "Create Household Sobre"}
            </button>
          </form>
        ) : (
          <div className="sobre-wallet-col">
            {/* Restored Original Sobre v2 BalanceHero Card */}
            <section className="sobre-v2-hero" aria-label="Total household balance">
              <div className="hero-title-row">
                <div className="hero-title-left">
                  <span className="hero-title-name">{dashboard.household.name}</span>
                </div>

                {/* Role Perspective Toggle inside Hero (matching original CurrencyToggle slot) */}
                <div
                  role="radiogroup"
                  aria-label="Household perspective"
                  className="inline-flex select-none items-center rounded-full border p-[3px]"
                >
                  {(
                    [
                      ["NRI_SENDER", "NRI"],
                      ["INDIAN_RECIPIENT", "India"],
                      ["SHARED_HOUSEHOLD", "Shared"],
                    ] as const
                  ).map(([key, label]) => {
                    const active = perspective === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setPerspective(key)}
                        className="tabular text-[12px] font-semibold px-2.5 py-1 rounded-full border-0 cursor-pointer transition"
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="label">Available household balance</div>
              <div className="amount">
                {heroParts.prefix}
                {heroParts.whole}
                <span className="cents">.{heroParts.cents}</span>
              </div>
              <div className="sub tabular flex-wrap">
                <span>
                  Pool: {formatMinor(dashboard.summary.unallocatedPoolMinor, "INR")}
                </span>
                <span>•</span>
                <span>
                  Received: {formatMinor(dashboard.summary.totalReceivedInrMinor, "INR")}
                </span>
                <span>•</span>
                <span>
                  Month spend:{" "}
                  {formatMinor(dashboard.summary.monthlyHouseholdExpenditureMinor, "INR")}
                </span>
              </div>

              {splitSegments.length > 0 && (
                <div className="sobre-v2-splitbar" style={{ marginTop: 18, marginBottom: 0 }}>
                  <div className="head">Envelope Distribution (INR Ledger)</div>
                  <div className="track">
                    {splitSegments.map((seg) => (
                      <div
                        key={seg.label}
                        className="seg"
                        style={{ width: `${seg.pct}%`, background: seg.color }}
                      >
                        {seg.pct >= 10 ? <b>{seg.pct}%</b> : null}
                      </div>
                    ))}
                  </div>
                  <div className="legend">
                    {splitSegments.map((seg) => (
                      <div key={seg.label} className="item">
                        <span className="swatch" style={{ background: seg.color }} />
                        <span>{seg.label}</span>
                        <b className="tabular">{formatMinor(seg.minor, "INR")}</b>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Restored Original Sobre v2 Quick Action Tiles */}
            <div className="sobre-v2-actions" role="tablist" aria-label="Workspace views">
              {(
                [
                  ["envelopes", "Envelopes", Wallet],
                  ["remittances", "Remit US/UAE", Send],
                  ["obligations", "Bills & Goals", CalendarClock],
                  ["ai", "Scan & AI", Sparkles],
                  ["compliance", "Compliance", ShieldCheck],
                ] as const
              ).map(([id, label, Icon]) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(id)}
                    className="sobre-v2-action"
                    style={{
                      flex: "1 1 110px",
                      borderColor: active ? "var(--sobre-primary)" : "transparent",
                      background: active ? "var(--sobre-accent-soft)" : "var(--sobre-surface)",
                    }}
                  >
                    <div className="chip">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="name">{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Role Context & FX Strip */}
            <div
              className="sobre-card-flat flex flex-wrap items-center justify-between gap-2 text-xs"
              style={{ padding: "10px 14px", color: "var(--sobre-text-2)" }}
            >
              <div>
                <strong style={{ color: "var(--sobre-text-1)" }}>
                  {perspective === "NRI_SENDER"
                    ? "NRI Sender View:"
                    : perspective === "INDIAN_RECIPIENT"
                      ? "Indian Family View:"
                      : "Shared Household View:"}
                </strong>{" "}
                {perspective === "NRI_SENDER"
                  ? "Monitor FX quotes, sandbox remittances, envelope budgets, and family spend."
                  : perspective === "INDIAN_RECIPIENT"
                    ? "Spend from approved INR envelopes, scan GST receipts, and pay scheduled bills."
                    : "Unified household view across NRI remittances, 14 Indian envelopes, and audit logs."}
              </div>
              <div className="tabular font-medium" style={{ color: "var(--sobre-accent)" }}>
                {dashboard.indicativeRates
                  .slice(0, 2)
                  .map((r) => `1 ${r.source_currency} = ₹${Number(r.rate).toFixed(2)}`)
                  .join(" • ") || "1 USD = ₹85.40 • 1 AED = ₹23.25"}
              </div>
            </div>

            {/* Active Workspace Panel */}
            <div key={tab} className="sobre-fade-in">
              {tab === "envelopes" && (
                <EnvelopesPanel
                  data={dashboard}
                  onRefresh={() => loadDashboard(dashboard.household.id)}
                />
              )}
              {tab === "remittances" && (
                <RemittancePanel
                  data={dashboard}
                  onRefresh={() => loadDashboard(dashboard.household.id)}
                />
              )}
              {tab === "obligations" && (
                <ObligationsGoalsPanel
                  data={dashboard}
                  onRefresh={() => loadDashboard(dashboard.household.id)}
                />
              )}
              {tab === "ai" && (
                <AiAssistantPanel
                  data={dashboard}
                  onRefresh={() => loadDashboard(dashboard.household.id)}
                />
              )}
              {tab === "compliance" && (
                <ComplianceAuditPanel
                  data={dashboard}
                  onRefresh={() => loadDashboard(dashboard.household.id)}
                />
              )}
            </div>
          </div>
        )}
      </main>

      {/* Restored Original Sobre Bottom Dock Navigation */}
      {dashboard && (
        <nav className="sobre-dock" aria-label="Bottom navigation">
          <div className="sobre-dock-inner">
            <button
              type="button"
              className="sobre-dock-tab"
              data-active={tab === "envelopes"}
              onClick={() => setTab("envelopes")}
            >
              <Wallet className="w-5 h-5" />
              <span>Envelopes</span>
            </button>
            <button
              type="button"
              className="sobre-dock-tab"
              data-active={tab === "obligations"}
              onClick={() => setTab("obligations")}
            >
              <CalendarClock className="w-5 h-5" />
              <span>Bills</span>
            </button>
            <button
              type="button"
              className="sobre-dock-fab"
              aria-label="Send remittance or scan receipt"
              onClick={() => setTab(tab === "remittances" ? "ai" : "remittances")}
            >
              <Globe2 className="w-6 h-6" />
            </button>
            <button
              type="button"
              className="sobre-dock-tab"
              data-active={tab === "ai"}
              onClick={() => setTab("ai")}
            >
              <Sparkles className="w-5 h-5" />
              <span>AI Scan</span>
            </button>
            <button
              type="button"
              className="sobre-dock-tab"
              data-active={tab === "compliance"}
              onClick={() => setTab("compliance")}
            >
              <ShieldCheck className="w-5 h-5" />
              <span>Audit</span>
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
