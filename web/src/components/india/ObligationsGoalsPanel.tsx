"use client";

import { useState, type FormEvent } from "react";
import { CalendarClock, CheckCircle2, Target } from "lucide-react";
import { formatIstDate, formatMinor, type DashboardData } from "./types";

export function ObligationsGoalsPanel({
  data,
  onRefresh,
}: {
  data: DashboardData;
  onRefresh: () => Promise<void>;
}) {
  const [obTitle, setObTitle] = useState("");
  const [obType, setObType] = useState("ELECTRICITY");
  const [obAmount, setObAmount] = useState("2500.00");
  const [obDueDate, setObDueDate] = useState("2026-12-28");
  const obEnvId = data.envelopes[5]?.id || data.envelopes[0]?.id || "";
  const [obProvider, setObProvider] = useState("");

  const [payingId, setPayingId] = useState<string | null>(null);
  const [payRef, setPayRef] = useState("");
  const [payEnvId, setPayEnvId] = useState(data.envelopes[5]?.id || data.envelopes[0]?.id || "");

  const [goalTitle, setGoalTitle] = useState("");
  const [goalTarget, setGoalTarget] = useState("50000.00");
  const [goalEnvId, setGoalEnvId] = useState(data.envelopes[10]?.id || data.envelopes[0]?.id || "");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function addObligation(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/households/${data.household.id}/obligations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: obTitle,
          obligationType: obType,
          providerName: obProvider || undefined,
          expectedAmountInr: obAmount,
          nextDueDate: obDueDate,
          envelopeId: obEnvId || null,
          frequency: "MONTHLY",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to add obligation.");
        return;
      }
      setMessage(`Scheduled recurring obligation "${obTitle}".`);
      setObTitle("");
      setObProvider("");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function confirmPayment(e: FormEvent) {
    e.preventDefault();
    if (!payingId) return;
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(
        `/api/households/${data.household.id}/obligations/${payingId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "CONFIRM_PAYMENT",
            paymentReference: payRef,
            envelopeId: payEnvId,
          }),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to confirm obligation payment.");
        return;
      }
      setMessage(`Confirmed payment (${payRef}) and debited ledger.`);
      setPayingId(null);
      setPayRef("");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function addGoal(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/households/${data.household.id}/goals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: goalTitle,
          targetAmountInr: goalTarget,
          envelopeId: goalEnvId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to create goal.");
        return;
      }
      setMessage(`Added financial goal "${goalTitle}".`);
      setGoalTitle("");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-lg bg-[var(--sobre-accent-soft)] border border-[var(--sobre-primary)] px-3.5 py-2.5 text-sm text-[var(--sobre-accent)]">
          {message}
        </div>
      )}

      <div className="bg-white border border-[var(--sobre-border)] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--sobre-border)] flex items-center justify-between">
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[var(--sobre-accent)]" /> Recurring Financial Obligations
          </h3>
          <span className="text-xs text-[var(--sobre-text-2)]">
            Marked PAID only after payment reference confirmation
          </span>
        </div>
        <div className="divide-y divide-[var(--sobre-border)]">
          {data.obligations.map((ob) => (
            <div key={ob.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="font-medium text-sm">{ob.title}</div>
                <div className="text-xs text-[var(--sobre-text-2)]">
                  {ob.obligation_type} â€¢ {ob.frequency} â€¢ Due {formatIstDate(ob.next_due_date)}
                  {ob.envelope_name ? ` â€¢ Envelope: ${ob.envelope_name}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="tabular text-sm font-semibold">
                  {formatMinor(ob.expected_amount_minor, "INR")}
                </span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--sobre-surface-alt)] text-[var(--sobre-text-2)]">
                  {ob.status}
                </span>
                {data.membership.canSpend && ob.status !== "PAID" && (
                  <button
                    type="button"
                    onClick={() => {
                      setPayingId(ob.id);
                      if (ob.envelope_id) setPayEnvId(ob.envelope_id);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--sobre-primary)] text-white text-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Confirm Paid
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {payingId && (
          <form
            onSubmit={confirmPayment}
            className="bg-[var(--sobre-surface-alt)] border-t border-[var(--sobre-border)] p-4 flex flex-col sm:flex-row gap-3 items-end"
          >
            <div className="flex-1 w-full">
              <label className="block text-xs font-medium mb-1">
                Verified Payment Reference (UPI / BBPS / UTR)
              </label>
              <input
                type="text"
                required
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="e.g. BBPS/20261216991"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)] bg-white"
              />
            </div>
            <div className="w-full sm:w-56">
              <label className="block text-xs font-medium mb-1">Debit Envelope</label>
              <select
                value={payEnvId}
                onChange={(e) => setPayEnvId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)] bg-white"
              >
                {data.envelopes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-[var(--sobre-primary)] text-white text-sm font-medium"
              >
                Post Payment
              </button>
              <button
                type="button"
                onClick={() => setPayingId(null)}
                className="px-3 py-2 rounded-lg border border-[var(--sobre-border-strong)] text-sm"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {data.membership.canAllocate && (
        <form
          onSubmit={addObligation}
          className="bg-white border border-[var(--sobre-border)] rounded-2xl p-5 grid sm:grid-cols-6 gap-3 items-end"
        >
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1">New Recurring Bill / EMI</label>
            <input
              type="text"
              required
              value={obTitle}
              onChange={(e) => setObTitle(e.target.value)}
              placeholder="e.g. Tata Power Electricity"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Type</label>
            <select
              value={obType}
              onChange={(e) => setObType(e.target.value)}
              className="w-full px-2.5 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)] bg-white"
            >
              <option value="ELECTRICITY">Electricity</option>
              <option value="WATER">Water</option>
              <option value="INTERNET">Internet</option>
              <option value="SCHOOL_COLLEGE_FEES">School/College Fees</option>
              <option value="RENT">Rent</option>
              <option value="INSURANCE">Insurance</option>
              <option value="LOAN_EMI">Loan EMI</option>
              <option value="MEDICAL">Medical</option>
              <option value="PROPERTY_MAINTENANCE">Property Maintenance</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Expected INR</label>
            <input
              type="text"
              required
              value={obAmount}
              onChange={(e) => setObAmount(e.target.value)}
              className="w-full px-3 py-2 text-sm tabular rounded-lg border border-[var(--sobre-border-strong)]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Due Date</label>
            <input
              type="date"
              required
              value={obDueDate}
              onChange={(e) => setObDueDate(e.target.value)}
              className="w-full px-2.5 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)]"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="py-2 px-4 rounded-lg bg-[var(--sobre-text-1)] text-white text-sm font-medium"
          >
            Add Schedule
          </button>
        </form>
      )}

      <div className="bg-white border border-[var(--sobre-border)] rounded-2xl p-5 space-y-4">
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <Target className="w-4 h-4 text-[var(--sobre-accent)]" /> Shared Financial Goals
        </h3>
        <div className="grid sm:grid-cols-2 gap-4">
          {data.goals.map((g) => {
            const cur = BigInt(g.current_amount_minor);
            const tgt = BigInt(g.target_amount_minor);
            const pct = tgt > 0n ? Math.min(100, Number((cur * 100n) / tgt)) : 0;
            return (
              <div key={g.id} className="rounded-xl border border-[var(--sobre-border)] p-4 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="font-medium text-sm">{g.title}</span>
                  <span className="text-xs tabular text-[var(--sobre-accent)]">{pct}%</span>
                </div>
                <div className="h-2 rounded-full bg-[var(--sobre-surface-alt)] overflow-hidden">
                  <div className="h-full bg-[var(--sobre-primary)]" style={{ width: `${pct}%` }} />
                </div>
                <div className="flex justify-between text-xs text-[var(--sobre-text-2)] tabular">
                  <span>{formatMinor(cur, "INR")}</span>
                  <span>Target: {formatMinor(tgt, "INR")}</span>
                </div>
              </div>
            );
          })}
        </div>

        {data.membership.canAllocate && (
          <form onSubmit={addGoal} className="pt-2 flex flex-col sm:flex-row gap-3 items-end">
            <input
              type="text"
              required
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              placeholder="New Goal (e.g. Parents Annual Health Insurance)"
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)]"
            />
            <input
              type="text"
              required
              value={goalTarget}
              onChange={(e) => setGoalTarget(e.target.value)}
              placeholder="Target INR"
              className="w-full sm:w-40 px-3 py-2 text-sm tabular rounded-lg border border-[var(--sobre-border-strong)]"
            />
            <select
              value={goalEnvId}
              onChange={(e) => setGoalEnvId(e.target.value)}
              className="w-full sm:w-48 px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)] bg-white"
            >
              {data.envelopes.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-[var(--sobre-primary)] text-white text-sm font-medium shrink-0"
            >
              Add Goal
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

