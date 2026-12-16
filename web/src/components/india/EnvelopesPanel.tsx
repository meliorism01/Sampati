"use client";

import { useState, type FormEvent } from "react";
import { ArrowLeftRight, Lock, PlusCircle, Receipt, Unlock } from "lucide-react";
import { formatIstDate, formatMinor, type DashboardData } from "./types";

export function EnvelopesPanel({
  data,
  onRefresh,
}: {
  data: DashboardData;
  onRefresh: () => Promise<void>;
}) {
  const [allocEnvId, setAllocEnvId] = useState(data.envelopes[0]?.id || "");
  const [allocAmount, setAllocAmount] = useState("5000.00");
  const [allocNote, setAllocNote] = useState("");

  const [fromEnvId, setFromEnvId] = useState(data.envelopes[0]?.id || "");
  const [toEnvId, setToEnvId] = useState(data.envelopes[1]?.id || "");
  const [transferAmount, setTransferAmount] = useState("1000.00");

  const [expEnvId, setExpEnvId] = useState(data.envelopes[1]?.id || data.envelopes[0]?.id || "");
  const [expMerchant, setExpMerchant] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expMethod, setExpMethod] = useState("UPI");
  const [expRef, setExpRef] = useState("");
  const [expNote, setExpNote] = useState("");

  const [newName, setNewName] = useState("");
  const [newBudget, setNewBudget] = useState("5000.00");

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleAllocate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/households/${data.household.id}/envelopes/allocate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          envelopeId: allocEnvId,
          amountInr: allocAmount,
          allocationType: "ONE_TIME",
          note: allocNote || undefined,
          idempotencyKey: `ui-alloc-${Date.now()}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Allocation failed.");
        return;
      }
      setMessage("Funds allocated via double-entry ledger.");
      setAllocNote("");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleTransfer(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/households/${data.household.id}/envelopes/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromEnvelopeId: fromEnvId,
          toEnvelopeId: toEnvId,
          amountInr: transferAmount,
          idempotencyKey: `ui-xfer-${Date.now()}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Transfer failed.");
        return;
      }
      setMessage("Envelope transfer posted to ledger.");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleExpense(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const env = data.envelopes.find((x) => x.id === expEnvId);
      const res = await fetch(`/api/households/${data.household.id}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          envelopeId: expEnvId,
          merchantName: expMerchant,
          category: env?.category || "Other",
          amountInr: expAmount,
          paymentMethod: expMethod,
          paymentReference: expRef || undefined,
          note: expNote || undefined,
          idempotencyKey: `ui-exp-${Date.now()}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Expense logging failed.");
        return;
      }
      setMessage(`Recorded expense at ${expMerchant} on ledger.`);
      setExpMerchant("");
      setExpAmount("");
      setExpRef("");
      setExpNote("");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateEnvelope(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/households/${data.household.id}/envelopes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          category: newName,
          monthlyBudgetInr: newBudget,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not create envelope.");
        return;
      }
      setMessage(`Created custom envelope "${newName}".`);
      setNewName("");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function toggleLock(envId: string, currentlyLocked: boolean) {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/households/${data.household.id}/envelopes/${envId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isLocked: !currentlyLocked }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to update lock.");
        return;
      }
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

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.envelopes.map((env) => {
          const bal = BigInt(env.balance_minor);
          const budget = BigInt(env.monthly_budget_minor);
          const spent = BigInt(env.month_spent_minor);
          const utilPct =
            budget > 0n ? Math.min(100, Number((spent * 100n) / budget)) : 0;
          return (
            <div
              key={env.id}
              className="bg-white border border-[var(--sobre-border)] rounded-2xl p-4 flex flex-col justify-between space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm text-[var(--sobre-text-1)]">{env.name}</div>
                  <div className="text-[11px] text-[var(--sobre-text-2)]">{env.category}</div>
                </div>
                {data.membership.canAllocate && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => toggleLock(env.id, env.is_locked)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border ${
                      env.is_locked
                        ? "bg-amber-50 border-amber-300 text-amber-800"
                        : "bg-[var(--sobre-surface-alt)] border-[var(--sobre-border)] text-[var(--sobre-text-2)]"
                    }`}
                  >
                    {env.is_locked ? (
                      <>
                        <Lock className="w-3 h-3" /> Locked
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3 h-3" /> Open
                      </>
                    )}
                  </button>
                )}
              </div>

              <div>
                <div className="text-xl font-semibold tabular text-[var(--sobre-text-1)]">
                  {formatMinor(bal, "INR")}
                </div>
                <div className="flex justify-between text-[11px] text-[var(--sobre-text-2)] mt-1">
                  <span>Spent this month: {formatMinor(spent, "INR")}</span>
                  <span>Budget: {formatMinor(budget, "INR")}</span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--sobre-surface-alt)] mt-1.5 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${utilPct >= 90 ? "bg-amber-600" : "bg-[var(--sobre-primary)]"}`}
                    style={{ width: `${utilPct}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-3 gap-5">
        {data.membership.canAllocate && (
          <form
            onSubmit={handleAllocate}
            className="bg-white border border-[var(--sobre-border)] rounded-2xl p-5 space-y-3"
          >
            <h3 className="font-semibold text-sm flex items-center gap-1.5">
              <PlusCircle className="w-4 h-4 text-[var(--sobre-accent)]" /> Allocate from INR Pool
            </h3>
            <div className="text-xs text-[var(--sobre-text-2)]">
              Available Pool:{" "}
              <span className="tabular font-semibold text-[var(--sobre-text-1)]">
                {formatMinor(data.summary.unallocatedPoolMinor, "INR")}
              </span>
            </div>
            <select
              value={allocEnvId}
              onChange={(e) => setAllocEnvId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)] bg-white"
            >
              {data.envelopes.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={allocAmount}
              onChange={(e) => setAllocAmount(e.target.value)}
              placeholder="Amount (INR)"
              className="w-full px-3 py-2 text-sm tabular rounded-lg border border-[var(--sobre-border-strong)]"
            />
            <input
              type="text"
              value={allocNote}
              onChange={(e) => setAllocNote(e.target.value)}
              placeholder="Note (optional)"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)]"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 rounded-lg bg-[var(--sobre-primary)] text-white text-sm font-medium"
            >
              Allocate INR
            </button>
          </form>
        )}

        {data.membership.canAllocate && (
          <form
            onSubmit={handleTransfer}
            className="bg-white border border-[var(--sobre-border)] rounded-2xl p-5 space-y-3"
          >
            <h3 className="font-semibold text-sm flex items-center gap-1.5">
              <ArrowLeftRight className="w-4 h-4 text-[var(--sobre-accent)]" /> Transfer Between Envelopes
            </h3>
            <select
              value={fromEnvId}
              onChange={(e) => setFromEnvId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)] bg-white"
            >
              {data.envelopes.map((e) => (
                <option key={e.id} value={e.id}>
                  From: {e.name} ({formatMinor(e.balance_minor, "INR")})
                </option>
              ))}
            </select>
            <select
              value={toEnvId}
              onChange={(e) => setToEnvId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)] bg-white"
            >
              {data.envelopes.map((e) => (
                <option key={e.id} value={e.id}>
                  To: {e.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={transferAmount}
              onChange={(e) => setTransferAmount(e.target.value)}
              placeholder="Amount (INR)"
              className="w-full px-3 py-2 text-sm tabular rounded-lg border border-[var(--sobre-border-strong)]"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 rounded-lg bg-[var(--sobre-text-1)] text-white text-sm font-medium"
            >
              Transfer Funds
            </button>
          </form>
        )}

        {data.membership.canSpend && (
          <form
            onSubmit={handleExpense}
            className="bg-white border border-[var(--sobre-border)] rounded-2xl p-5 space-y-3"
          >
            <h3 className="font-semibold text-sm flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-[var(--sobre-accent)]" /> Record Household Expense
            </h3>
            <select
              value={expEnvId}
              onChange={(e) => setExpEnvId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)] bg-white"
            >
              {data.envelopes.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({formatMinor(e.balance_minor, "INR")})
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={expMerchant}
              onChange={(e) => setExpMerchant(e.target.value)}
              placeholder="Merchant (e.g. Reliance Fresh)"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder="â‚¹ Amount"
                className="w-full px-3 py-2 text-sm tabular rounded-lg border border-[var(--sobre-border-strong)]"
              />
              <select
                value={expMethod}
                onChange={(e) => setExpMethod(e.target.value)}
                className="w-full px-2.5 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)] bg-white"
              >
                <option value="UPI">UPI</option>
                <option value="IMPS">IMPS</option>
                <option value="DEBIT_CARD">Debit Card</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
            <input
              type="text"
              value={expRef}
              onChange={(e) => setExpRef(e.target.value)}
              placeholder="UPI / UTR Reference (optional)"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)]"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 rounded-lg bg-[var(--sobre-primary)] text-white text-sm font-medium"
            >
              Post Expense to Ledger
            </button>
          </form>
        )}
      </div>

      {data.membership.canAllocate && (
        <form
          onSubmit={handleCreateEnvelope}
          className="bg-white border border-[var(--sobre-border)] rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-end"
        >
          <div className="flex-1 w-full">
            <label className="block text-xs font-medium mb-1">Custom Envelope Name</label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Festival & Parents Travel"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)]"
            />
          </div>
          <div className="w-full sm:w-44">
            <label className="block text-xs font-medium mb-1">Monthly Budget (INR)</label>
            <input
              type="text"
              required
              value={newBudget}
              onChange={(e) => setNewBudget(e.target.value)}
              className="w-full px-3 py-2 text-sm tabular rounded-lg border border-[var(--sobre-border-strong)]"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-[var(--sobre-text-1)] text-white text-sm font-medium shrink-0"
          >
            Add Custom Envelope
          </button>
        </form>
      )}

      <div className="bg-white border border-[var(--sobre-border)] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--sobre-border)] flex justify-between items-center">
          <h3 className="font-semibold text-sm">Household Expense Ledger</h3>
          <span className="text-xs text-[var(--sobre-text-2)]">{data.expenses.length} recorded</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--sobre-surface-alt)] text-xs text-[var(--sobre-text-2)] text-left">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Merchant &amp; Note</th>
                <th className="px-4 py-2.5">Envelope</th>
                <th className="px-4 py-2.5">Member</th>
                <th className="px-4 py-2.5">Method / Ref</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--sobre-border)]">
              {data.expenses.map((ex) => (
                <tr key={ex.id}>
                  <td className="px-4 py-2.5 text-xs text-[var(--sobre-text-2)]">
                    {formatIstDate(ex.incurred_at)}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-xs">{ex.merchant_name}</div>
                    {ex.note && <div className="text-[11px] text-[var(--sobre-text-2)]">{ex.note}</div>}
                  </td>
                  <td className="px-4 py-2.5 text-xs">{ex.envelope_name}</td>
                  <td className="px-4 py-2.5 text-xs">{ex.spent_by_name}</td>
                  <td className="px-4 py-2.5 text-xs tabular">
                    {ex.payment_method}
                    {ex.payment_reference ? ` â€¢ ${ex.payment_reference}` : ""}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular text-xs font-semibold">
                    {formatMinor(ex.amount_minor, "INR")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

