"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Globe2,
  LogOut,
  Plus,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { RemittancePanel } from "@/components/india/RemittancePanel";
import { EnvelopesPanel } from "@/components/india/EnvelopesPanel";
import { ObligationsGoalsPanel } from "@/components/india/ObligationsGoalsPanel";
import { AiAssistantPanel } from "@/components/india/AiAssistantPanel";
import { ComplianceAuditPanel } from "@/components/india/ComplianceAuditPanel";
import {
  formatMinor,
  type DashboardData,
  type HouseholdOption,
} from "@/components/india/types";

type ActiveTab = "envelopes" | "remittances" | "obligations" | "ai" | "compliance";
type ViewPerspective = "NRI_SENDER" | "INDIAN_RECIPIENT" | "SHARED_HOUSEHOLD";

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
      <main className="min-h-screen bg-[#f6f7f5] flex items-center justify-center text-sm text-[#56635c]">
        Loading Sobre India NRI Financial Workspace...
      </main>
    );
  }

  if (!user) {
    return (
      <main className="min-h-screen bg-[#f6f7f5] flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white border border-[#dfe5df] rounded-2xl p-8 text-center space-y-4">
          <h1 className="text-xl font-semibold text-[#111a15]">Sign in required</h1>
          <p className="text-sm text-[#56635c]">
            Authenticate with your local Sobre NRI or Indian family account to view your household
            envelopes and ledger.
          </p>
          <div className="flex justify-center gap-3">
            <Link
              href="/auth/login"
              className="px-5 py-2.5 rounded-lg bg-[#0d5c46] text-white text-sm font-medium"
            >
              Sign in
            </Link>
            <Link
              href="/auth/register"
              className="px-5 py-2.5 rounded-lg border border-[#cfd8d2] text-sm font-medium"
            >
              Register
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[#f6f7f5] text-[#111a15]">
      <header className="bg-white border-b border-[#dfe5df] sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/" className="font-semibold text-lg tracking-tight text-[#0d3b2e]">
              Sobre <span className="text-xs font-normal text-[#56635c]">India NRI</span>
            </Link>
            {households.length > 0 && (
              <select
                value={selectedHouseholdId}
                onChange={(e) => handleHouseholdSwitch(e.target.value)}
                className="px-3 py-1.5 text-sm rounded-lg border border-[#cfd8d2] bg-[#f8faf8] font-medium"
              >
                {households.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.role})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden md:flex items-center bg-[#f1f5f2] rounded-lg p-1 text-xs">
              {(
                [
                  ["NRI_SENDER", "NRI Sender"],
                  ["INDIAN_RECIPIENT", "Indian Family"],
                  ["SHARED_HOUSEHOLD", "Shared View"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPerspective(key)}
                  className={`px-2.5 py-1 rounded-md font-medium transition ${
                    perspective === key
                      ? "bg-white text-[#0d3b2e] shadow-sm"
                      : "text-[#56635c]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="text-right hidden sm:block">
              <div className="text-xs font-semibold">{user.fullName}</div>
              <div className="text-[11px] text-[#56635c]">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#cfd8d2] text-xs font-medium hover:bg-[#f4f7f5]"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {!dashboard ? (
          <form
            onSubmit={handleCreateHousehold}
            className="max-w-lg mx-auto bg-white border border-[#dfe5df] rounded-2xl p-6 space-y-4"
          >
            <h1 className="text-lg font-semibold flex items-center gap-2">
              <Plus className="w-5 h-5 text-[#0d5c46]" /> Create Your Indian Family Household
            </h1>
            <p className="text-sm text-[#56635c]">
              Provisions an INR double-entry ledger and all 14 purpose-based Indian envelopes.
            </p>
            <input
              type="text"
              required
              value={newHhName}
              onChange={(e) => setNewHhName(e.target.value)}
              placeholder="e.g. Nair Family Household"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#cfd8d2]"
            />
            <select
              value={newHhCorridor}
              onChange={(e) => setNewHhCorridor(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#cfd8d2] bg-white"
            >
              <option value="US_IN">United States → India (USD → INR)</option>
              <option value="AE_IN">UAE → India (AED → INR)</option>
            </select>
            <button
              type="submit"
              disabled={creatingHh}
              className="w-full py-2.5 rounded-lg bg-[#0d5c46] text-white text-sm font-medium"
            >
              {creatingHh ? "Creating..." : "Create Household"}
            </button>
          </form>
        ) : (
          <>
            {/* KPI Summary Row */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <KpiCard
                label="Available Household Balance"
                value={formatMinor(dashboard.summary.availableHouseholdBalanceMinor, "INR")}
                sub={`Pool: ${formatMinor(dashboard.summary.unallocatedPoolMinor, "INR")}`}
              />
              <KpiCard
                label="Allocated in Envelopes"
                value={formatMinor(dashboard.summary.allocatedBalanceMinor, "INR")}
                sub={`${dashboard.envelopes.length} active envelopes`}
              />
              <KpiCard
                label="Total Received in India"
                value={formatMinor(dashboard.summary.totalReceivedInrMinor, "INR")}
                sub={
                  Object.entries(dashboard.summary.remittedByCurrency)
                    .map(([c, amt]) => `${formatMinor(amt, c)}`)
                    .join(" + ") || "Sandbox settlements"
                }
              />
              <KpiCard
                label="Monthly Expenditure"
                value={formatMinor(dashboard.summary.monthlyHouseholdExpenditureMinor, "INR")}
                sub={`All-time: ${formatMinor(dashboard.summary.totalSpentAllTimeMinor, "INR")}`}
              />
              <KpiCard
                label="Pending Transfers / FX"
                value={
                  dashboard.summary.pendingTransfersCount > 0
                    ? `${dashboard.summary.pendingTransfersCount} (${formatMinor(dashboard.summary.pendingTransfersInrMinor, "INR")})`
                    : "None Pending"
                }
                sub={
                  dashboard.indicativeRates
                    .slice(0, 2)
                    .map((r) => `1 ${r.source_currency}=₹${Number(r.rate).toFixed(2)}`)
                    .join(" • ") || "Indicative FX"
                }
              />
            </div>

            {/* Role Context Banner */}
            <div className="rounded-xl bg-white border border-[#dfe5df] px-4 py-2.5 text-xs text-[#45544c] flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong className="text-[#111a15]">
                  {perspective === "NRI_SENDER"
                    ? "NRI Sender Perspective:"
                    : perspective === "INDIAN_RECIPIENT"
                      ? "Indian Family Recipient Perspective:"
                      : "Shared Household Perspective:"}
                </strong>{" "}
                {perspective === "NRI_SENDER"
                  ? "Monitor cross-border FX quotes, sandbox transfers, envelope allocations, and family spend."
                  : perspective === "INDIAN_RECIPIENT"
                    ? "Track available INR envelopes, log daily expenses, scan Indian GST receipts, and manage due bills."
                    : "Unified real-time view of household contributions, category distribution, goals, and compliance."}
              </div>
              <div className="flex gap-2">
                {dashboard.spendingByCategory.slice(0, 3).map((c) => (
                  <span key={c.category} className="px-2 py-0.5 rounded bg-[#f1f5f2] font-mono">
                    {c.category}: {formatMinor(c.totalMinor, "INR")}
                  </span>
                ))}
              </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-[#dfe5df] pb-3">
              {(
                [
                  ["envelopes", "Envelopes & Expenses", Wallet],
                  ["remittances", "Cross-Border Remittances", Globe2],
                  ["obligations", "Bills, EMIs & Goals", CalendarClock],
                  ["ai", "AI Receipt OCR & Assistant", Sparkles],
                  ["compliance", "Beneficiaries, Compliance & Audit", ShieldCheck],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition ${
                    tab === id
                      ? "bg-[#0d5c46] text-white"
                      : "bg-white border border-[#dfe5df] text-[#334139] hover:border-[#0d5c46]"
                  }`}
                >
                  <Icon className="w-4 h-4" /> {label}
                </button>
              ))}
            </div>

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
          </>
        )}
      </main>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="bg-white border border-[#dfe5df] rounded-2xl p-4">
      <div className="text-xs text-[#56635c]">{label}</div>
      <div className="text-lg sm:text-xl font-semibold font-mono text-[#0d3b2e] mt-1">
        {value}
      </div>
      <div className="text-[11px] text-[#6d7b73] mt-1 truncate">{sub}</div>
    </div>
  );
}
