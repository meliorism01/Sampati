"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, Globe2, RefreshCw, Send, XCircle } from "lucide-react";
import { formatIstDate, formatMinor, type DashboardData } from "./types";

interface QuotePreview {
  id: string;
  provider_code: string;
  provider_quote_ref: string;
  source_currency: string;
  destination_currency: string;
  send_amount_minor: string;
  transfer_fee_minor: string;
  exchange_rate: string;
  rate_type: string;
  recipient_amount_minor: string;
  expires_at: string;
  is_sandbox: boolean;
}

export function RemittancePanel({
  data,
  onRefresh,
}: {
  data: DashboardData;
  onRefresh: () => Promise<void>;
}) {
  const [corridor, setCorridor] = useState<"US_IN" | "AE_IN">("US_IN");
  const [sendAmount, setSendAmount] = useState("1000.00");
  const [fundingMethod, setFundingMethod] = useState<
    "ACH" | "WIRE" | "DEBIT_CARD" | "UAE_BANK_TRANSFER"
  >("ACH");
  const [payoutMethod, setPayoutMethod] = useState<
    "IMPS" | "NEFT" | "BANK_TRANSFER" | "UPI"
  >("IMPS");
  const [beneficiaryId, setBeneficiaryId] = useState(
    data.beneficiaries[0]?.id || "",
  );
  const [femaCode, setFemaCode] = useState<"P1301" | "P1302" | "P1306">("P1301");
  const [quote, setQuote] = useState<QuotePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canRemit = data.membership.canRemit;

  function onCorridorChange(next: "US_IN" | "AE_IN") {
    setCorridor(next);
    setFundingMethod(next === "US_IN" ? "ACH" : "UAE_BANK_TRANSFER");
    setQuote(null);
  }

  async function requestQuote(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch("/api/remittances/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          householdId: data.household.id,
          corridor,
          sendAmount,
          fundingMethod,
          payoutMethod,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Quote request failed.");
        return;
      }
      setQuote(json.quote);
      setMessage(`Executable sandbox quote ${json.quote.provider_quote_ref} ready.`);
    } catch {
      setError("Network error requesting quote.");
    } finally {
      setBusy(false);
    }
  }

  async function initiateTransfer() {
    if (!quote) return;
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch("/api/remittances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          householdId: data.household.id,
          quoteId: quote.id,
          beneficiaryId: beneficiaryId || null,
          femaPurposeCode: femaCode,
          idempotencyKey: `ui-remit-${quote.id}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to initiate transfer.");
        return;
      }
      setMessage(
        `Sandbox transfer ${json.remittance.provider_transfer_ref} created (${json.remittance.status}). Advance its lifecycle below to simulate INR settlement.`,
      );
      setQuote(null);
      await onRefresh();
    } catch {
      setError("Network error initiating transfer.");
    } finally {
      setBusy(false);
    }
  }

  async function advanceSandbox(remId: string, targetState: string) {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/remittances/${remId}/sandbox-advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetState }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "State transition failed.");
        return;
      }
      setMessage(`Transfer transitioned: ${json.remittance.previousState} â†’ ${json.remittance.status}`);
      await onRefresh();
    } catch {
      setError("Network error advancing sandbox transfer.");
    } finally {
      setBusy(false);
    }
  }

  async function cancelTransfer(remId: string) {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/remittances/${remId}/cancel`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to cancel transfer.");
        return;
      }
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-[#fffbeb] border border-[#f5e1a4] px-4 py-3 text-xs text-[#73520c]">
        <strong>SANDBOX / SIMULATED REMITTANCE ENGINE:</strong> USâ†’India (USDâ†’INR) and
        UAEâ†’India (AEDâ†’INR) transfers run on Sobre&apos;s deterministic sandbox adapter.
        Completed sandbox transfers credit your local PostgreSQL double-entry INR ledger for
        household budgeting verification.
      </div>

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

      {canRemit ? (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={requestQuote}
            className="lg:col-span-6 bg-white border border-[var(--sobre-border)] rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-base flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-[var(--sobre-accent)]" /> Get Cross-Border Quote
              </h3>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--sobre-surface-alt)] text-[var(--sobre-text-2)]">
                Provider: sandbox-remit-in
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Corridor</label>
                <select
                  value={corridor}
                  onChange={(e) => onCorridorChange(e.target.value as "US_IN" | "AE_IN")}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)] bg-white"
                >
                  <option value="US_IN">United States â†’ India (USD)</option>
                  <option value="AE_IN">UAE â†’ India (AED)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Send Amount ({corridor === "US_IN" ? "USD" : "AED"})
                </label>
                <input
                  type="text"
                  required
                  value={sendAmount}
                  onChange={(e) => setSendAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm tabular rounded-lg border border-[var(--sobre-border-strong)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Funding Rail</label>
                <select
                  value={fundingMethod}
                  onChange={(e) => setFundingMethod(e.target.value as typeof fundingMethod)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)] bg-white"
                >
                  {corridor === "US_IN" ? (
                    <>
                      <option value="ACH">US ACH Bank Transfer</option>
                      <option value="WIRE">US Domestic Wire</option>
                      <option value="DEBIT_CARD">US Debit Card</option>
                    </>
                  ) : (
                    <>
                      <option value="UAE_BANK_TRANSFER">UAE Bank Transfer</option>
                      <option value="DEBIT_CARD">UAE Debit Card</option>
                    </>
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">India Payout Rail</label>
                <select
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value as typeof payoutMethod)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)] bg-white"
                >
                  <option value="IMPS">IMPS (Instant Bank)</option>
                  <option value="UPI">UPI Payout</option>
                  <option value="NEFT">NEFT</option>
                  <option value="BANK_TRANSFER">Bank Account Credit</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Indian Beneficiary</label>
                <select
                  value={beneficiaryId}
                  onChange={(e) => setBeneficiaryId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)] bg-white"
                >
                  <option value="">Household INR Pool</option>
                  {data.beneficiaries.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.full_name} ({b.ifsc_code || "No IFSC"})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">RBI FEMA Purpose Code</label>
                <select
                  value={femaCode}
                  onChange={(e) => setFemaCode(e.target.value as typeof femaCode)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--sobre-border-strong)] bg-white"
                >
                  <option value="P1301">P1301 â€” Family Maintenance</option>
                  <option value="P1302">P1302 â€” Education / Gift</option>
                  <option value="P1306">P1306 â€” Medical Support</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 sobre-btn sobre-btn-primary text-white font-medium py-2.5 px-4 rounded-lg text-sm transition disabled:opacity-60"
            >
              Get Executable Quote <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="lg:col-span-6 bg-white border border-[var(--sobre-border)] rounded-2xl p-5 flex flex-col justify-between">
            {quote ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--sobre-accent)]">
                    Executable Sandbox Quote
                  </span>
                  <span className="tabular text-xs text-[var(--sobre-text-2)]">{quote.provider_quote_ref}</span>
                </div>
                <div className="rounded-xl bg-[var(--sobre-surface-alt)] p-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-[var(--sobre-text-2)]">You Send</span>
                    <span className="tabular font-semibold">
                      {formatMinor(quote.send_amount_minor, quote.source_currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--sobre-text-2)]">Transfer Fee</span>
                    <span className="tabular">
                      {formatMinor(quote.transfer_fee_minor, quote.source_currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--sobre-text-2)]">FX Rate ({quote.rate_type})</span>
                    <span className="tabular">
                      1 {quote.source_currency} = â‚¹{Number(quote.exchange_rate).toFixed(2)}
                    </span>
                  </div>
                  <div className="border-t border-[#dbe3dd] pt-2 flex justify-between text-base font-semibold text-[var(--sobre-text-1)]">
                    <span>Recipient Receives</span>
                    <span className="tabular">
                      {formatMinor(quote.recipient_amount_minor, "INR")}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={initiateTransfer}
                  className="w-full inline-flex items-center justify-center gap-2 bg-[var(--sobre-text-1)] hover:bg-[var(--sobre-accent)] text-white font-medium py-2.5 px-4 rounded-lg text-sm transition"
                >
                  <Send className="w-4 h-4" /> Initiate Sandbox Transfer
                </button>
              </div>
            ) : (
              <div className="h-full flex flex-col justify-center items-center text-center py-8 text-sm text-[var(--sobre-text-2)]">
                <p className="font-medium text-[#1b2721] mb-1">Extensible Corridor Architecture</p>
                <p className="max-w-sm text-xs leading-relaxed">
                  Request a live sandbox quote for USâ†’India or UAEâ†’India on the left. UK, Canada,
                  Australia, Singapore, and Saudi Arabia corridors are configured as planned
                  extensible adapters.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[var(--sobre-border)] rounded-xl p-4 text-sm text-[var(--sobre-text-2)]">
          Your role ({data.membership.role}) has read-only visibility into incoming remittances.
          Only NRI Senders or Household Admins can initiate cross-border transfers.
        </div>
      )}

      <div className="bg-white border border-[var(--sobre-border)] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--sobre-border)] flex items-center justify-between">
          <h3 className="font-semibold text-sm">Remittance Lifecycle History</h3>
          <span className="text-xs text-[var(--sobre-text-2)]">{data.remittances.length} transfer(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--sobre-surface-alt)] text-xs text-[var(--sobre-text-2)] text-left">
              <tr>
                <th className="px-4 py-2.5">Ref / Corridor</th>
                <th className="px-4 py-2.5">Sent</th>
                <th className="px-4 py-2.5">INR Received</th>
                <th className="px-4 py-2.5">Rails / FEMA</th>
                <th className="px-4 py-2.5">State / Compliance</th>
                <th className="px-4 py-2.5">Sandbox Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--sobre-border)]">
              {data.remittances.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">
                    <div className="tabular text-xs font-medium">{r.provider_transfer_ref}</div>
                    <div className="text-xs text-[var(--sobre-text-2)]">
                      {r.corridor} â€¢ {formatIstDate(r.created_at)}
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular text-xs">
                    {formatMinor(r.send_amount_minor, r.source_currency)}
                  </td>
                  <td className="px-4 py-3 tabular text-xs font-semibold text-[var(--sobre-text-1)]">
                    {formatMinor(r.recipient_amount_minor, "INR")}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div>
                      {r.funding_method} â†’ {r.payout_method}
                    </div>
                    <div className="text-[var(--sobre-text-2)]">
                      FEMA {r.fema_purpose_code} â€¢ {r.beneficiary_name || "Household Pool"}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className="inline-block px-2 py-0.5 rounded bg-[var(--sobre-accent-soft)] text-[var(--sobre-accent)] font-medium">
                      {r.status}
                    </span>
                    <div className="text-[11px] text-[var(--sobre-text-2)] mt-0.5">
                      {r.compliance_status} {r.is_sandbox ? "â€¢ SANDBOX" : ""}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {canRemit && !["COMPLETED", "CANCELLED", "FAILED", "REFUNDED"].includes(r.status) ? (
                      <div className="flex flex-wrap gap-1.5">
                        {r.status === "COMPLIANCE_PENDING" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => advanceSandbox(r.id, "COMPLIANCE_APPROVED")}
                            className="px-2 py-1 rounded bg-[var(--sobre-primary)] text-white text-[11px]"
                          >
                            Approve Sim
                          </button>
                        )}
                        {r.status === "COMPLIANCE_APPROVED" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => advanceSandbox(r.id, "TRANSFER_INITIATED")}
                            className="px-2 py-1 rounded bg-[var(--sobre-primary)] text-white text-[11px]"
                          >
                            Initiate
                          </button>
                        )}
                        {r.status === "TRANSFER_INITIATED" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => advanceSandbox(r.id, "PROCESSING")}
                            className="px-2 py-1 rounded bg-[var(--sobre-primary)] text-white text-[11px]"
                          >
                            Process
                          </button>
                        )}
                        {(r.status === "PROCESSING" || r.status === "SETTLEMENT_PENDING") && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => advanceSandbox(r.id, "COMPLETED")}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--sobre-text-1)] text-white text-[11px]"
                          >
                            <RefreshCw className="w-3 h-3" /> Settle INR
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => cancelTransfer(r.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--sobre-border-strong)] text-[#4a5951] text-[11px]"
                        >
                          <XCircle className="w-3 h-3" /> Cancel
                        </button>
                      </div>
                    ) : (
                      <span className="text-[var(--sobre-text-3)]">Final</span>
                    )}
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

