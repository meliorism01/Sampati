"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { CheckCircle2, FileSearch, Sparkles, Upload } from "lucide-react";
import { formatMinor, type DashboardData } from "./types";

interface ExtractedReceiptResult {
  receiptId: string;
  status: string;
  ledgerPosted: boolean;
  extracted: {
    merchant_name?: string | null;
    gstin?: string | null;
    invoice_number?: string | null;
    invoice_date?: string | null;
    subtotal?: string | null;
    cgst?: string | null;
    sgst?: string | null;
    igst?: string | null;
    total_amount?: string | null;
    suggested_category: string;
    suggested_envelope: string;
    confidence: number;
    requires_review: boolean;
    model_id: string;
    latency_ms: number;
    items: Array<{
      description: string;
      quantity: number;
      unit_price?: string | null;
      line_total?: string | null;
    }>;
  };
}

interface IntentResponse {
  parsedIntent: {
    intent: string;
    amount_inr?: string | null;
    target_envelope?: string | null;
    category?: string | null;
    confidence: number;
    rationale: string;
    model_id: string;
    latency_ms: number;
  };
  validation: {
    permitted: boolean;
    executableAction: boolean;
    reason?: string;
    proposedAction?: {
      endpoint: string;
      method: "POST";
      body: Record<string, unknown>;
    };
  };
  answerText: string;
  executedMutatingAction: boolean;
}

export function AiAssistantPanel({
  data,
  onRefresh,
}: {
  data: DashboardData;
  onRefresh: () => Promise<void>;
}) {
  const [scanResult, setScanResult] = useState<ExtractedReceiptResult | null>(null);
  const [confirmEnvId, setConfirmEnvId] = useState(data.envelopes[1]?.id || data.envelopes[0]?.id || "");
  const [confirmMerchant, setConfirmMerchant] = useState("");
  const [confirmAmount, setConfirmAmount] = useState("");
  const [scanBusy, setScanBusy] = useState(false);

  const [instruction, setInstruction] = useState("");
  const [intentRes, setIntentRes] = useState<IntentResponse | null>(null);
  const [intentBusy, setIntentBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setMessage(null);
    setScanBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Failed to read file"));
        reader.readAsDataURL(file);
      });

      const res = await fetch("/api/ai/receipts/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          householdId: data.household.id,
          imageBase64: dataUrl,
          mimeType: file.type || "image/jpeg",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "AI receipt extraction failed.");
        return;
      }

      setScanResult(json);
      setConfirmMerchant(json.extracted.merchant_name || "");
      setConfirmAmount(json.extracted.total_amount || "");
      const matched = data.envelopes.find(
        (env) =>
          env.name.toLowerCase() ===
          (json.extracted.suggested_envelope || "").toLowerCase(),
      );
      if (matched) setConfirmEnvId(matched.id);
      setMessage("Receipt extracted via local Qwen3-VL. Review GST fields before posting to ledger.");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setScanBusy(false);
    }
  }

  async function confirmReceiptToLedger(e: FormEvent) {
    e.preventDefault();
    if (!scanResult) return;
    setError(null);
    setMessage(null);
    setScanBusy(true);
    try {
      const res = await fetch(`/api/ai/receipts/${scanResult.receiptId}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CONFIRM",
          envelopeId: confirmEnvId,
          merchantName: confirmMerchant,
          amountInr: confirmAmount,
          category: scanResult.extracted.suggested_category,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Confirmation failed.");
        return;
      }
      setMessage("Human-verified receipt posted to double-entry ledger.");
      setScanResult(null);
      await onRefresh();
    } finally {
      setScanBusy(false);
    }
  }

  async function submitIntent(e: FormEvent) {
    e.preventDefault();
    if (!instruction.trim()) return;
    setError(null);
    setMessage(null);
    setIntentBusy(true);
    try {
      const res = await fetch("/api/ai/intents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          householdId: data.household.id,
          instruction,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Intent evaluation failed.");
        return;
      }
      setIntentRes(json);
    } finally {
      setIntentBusy(false);
    }
  }

  async function executeConfirmedAction() {
    if (!intentRes?.validation.proposedAction) return;
    setError(null);
    setIntentBusy(true);
    try {
      const { endpoint, method, body } = intentRes.validation.proposedAction;
      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to execute confirmed action.");
        return;
      }
      setMessage("Confirmed allocation executed on PostgreSQL double-entry ledger.");
      setIntentRes(null);
      setInstruction("");
      await onRefresh();
    } finally {
      setIntentBusy(false);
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

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Receipt OCR */}
        <div className="bg-white border border-[var(--sobre-border)] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-base flex items-center gap-2">
              <FileSearch className="w-4 h-4 text-[var(--sobre-accent)]" /> Indian GST Receipt Scanner
            </h3>
            <span className="text-[11px] bg-[var(--sobre-accent-soft)] text-[var(--sobre-accent)] px-2 py-0.5 rounded font-medium">
              Qwen3-VL-2B-Instruct
            </span>
          </div>
          <p className="text-xs text-[var(--sobre-text-2)]">
            Extracts merchant, GSTIN, CGST/SGST/IGST, line items, and envelope suggestion.
            Duplicate receipts (SHA-256) are rejected and nothing posts to the ledger until you
            confirm.
          </p>

          <label className="flex items-center justify-center gap-2 border-2 border-dashed border-[var(--sobre-border-strong)] hover:border-[var(--sobre-primary)] rounded-xl p-5 cursor-pointer text-sm text-[var(--sobre-text-2)] transition">
            <Upload className="w-4 h-4 text-[var(--sobre-accent)]" />
            <span>{scanBusy ? "Running Qwen3-VL OCR..." : "Upload Indian Receipt Image (PNG/JPG)"}</span>
            <input
              type="file"
              accept="image/*"
              disabled={scanBusy}
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          {scanResult && (
            <form onSubmit={confirmReceiptToLedger} className="rounded-xl bg-[var(--sobre-surface-alt)] border border-[var(--sobre-border)] p-4 space-y-3">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-[var(--sobre-text-1)]">
                  Status: {scanResult.status} (Ledger Posted: {String(scanResult.ledgerPosted)})
                </span>
                <span className="tabular text-[var(--sobre-text-2)]">
                  Confidence: {(scanResult.extracted.confidence * 100).toFixed(0)}% â€¢{" "}
                  {scanResult.extracted.latency_ms}ms
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>GSTIN: <span className="tabular">{scanResult.extracted.gstin || "N/A"}</span></div>
                <div>Invoice: <span className="tabular">{scanResult.extracted.invoice_number || "N/A"}</span></div>
                <div>CGST: <span className="tabular">{scanResult.extracted.cgst || "0.00"}</span></div>
                <div>SGST: <span className="tabular">{scanResult.extracted.sgst || "0.00"}</span></div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={confirmMerchant}
                  onChange={(e) => setConfirmMerchant(e.target.value)}
                  placeholder="Merchant Name"
                  className="px-2.5 py-1.5 text-sm rounded border border-[var(--sobre-border-strong)] bg-white"
                />
                <input
                  type="text"
                  required
                  value={confirmAmount}
                  onChange={(e) => setConfirmAmount(e.target.value)}
                  placeholder="Total INR"
                  className="px-2.5 py-1.5 text-sm tabular rounded border border-[var(--sobre-border-strong)] bg-white"
                />
              </div>
              <select
                value={confirmEnvId}
                onChange={(e) => setConfirmEnvId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm rounded border border-[var(--sobre-border-strong)] bg-white"
              >
                {data.envelopes.map((env) => (
                  <option key={env.id} value={env.id}>
                    Post to: {env.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={scanBusy}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[var(--sobre-primary)] text-white text-sm font-medium"
              >
                <CheckCircle2 className="w-4 h-4" /> Confirm &amp; Post to Ledger
              </button>
            </form>
          )}
        </div>

        {/* Natural-Language NRI Intent Assistant */}
        <div className="bg-white border border-[var(--sobre-border)] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-base flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--sobre-accent)]" /> NRI Intent Verification Assistant
            </h3>
            <span className="text-[11px] bg-[var(--sobre-surface-alt)] text-[var(--sobre-text-2)] px-2 py-0.5 rounded font-medium">
              Human-in-the-Loop
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              "How much did my family spend on healthcare this month?",
              "Show all expenses above â‚¹2,000",
              "Allocate â‚¹5,000 for Groceries",
              "How much money is left for Education?",
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setInstruction(sample)}
                className="text-[11px] px-2.5 py-1 rounded-full bg-[var(--sobre-surface-alt)] hover:bg-[#e5eee9] border border-[var(--sobre-border)] text-[#2c3a33]"
              >
                {sample}
              </button>
            ))}
          </div>

          <form onSubmit={submitIntent} className="space-y-3">
            <textarea
              rows={2}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="Ask about spending or prepare an envelope allocation..."
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--sobre-border-strong)]"
            />
            <button
              type="submit"
              disabled={intentBusy}
              className="w-full py-2 rounded-lg bg-[var(--sobre-text-1)] text-white text-sm font-medium"
            >
              {intentBusy ? "Evaluating Intent..." : "Parse & Validate Intent"}
            </button>
          </form>

          {intentRes && (
            <div className="rounded-xl bg-[var(--sobre-surface-alt)] border border-[var(--sobre-border)] p-4 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="font-semibold text-[var(--sobre-accent)]">
                  Intent: {intentRes.parsedIntent.intent}
                </span>
                <span className="tabular text-[var(--sobre-text-2)]">
                  {intentRes.parsedIntent.latency_ms}ms
                </span>
              </div>
              <p className="text-sm text-[var(--sobre-text-1)]">{intentRes.answerText}</p>
              {intentRes.validation.executableAction && intentRes.validation.proposedAction && (
                <button
                  type="button"
                  disabled={intentBusy}
                  onClick={executeConfirmedAction}
                  className="w-full py-2 rounded-lg bg-[var(--sobre-primary)] text-white text-sm font-medium"
                >
                  Confirm &amp; Execute Action
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Receipt History */}
      <div className="bg-white border border-[var(--sobre-border)] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--sobre-border)]">
          <h3 className="font-semibold text-sm">Scanned Indian Receipts ({data.receipts.length})</h3>
        </div>
        <div className="divide-y divide-[var(--sobre-border)]">
          {data.receipts.map((r) => (
            <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-medium text-sm">{r.merchant_name || "Unparsed Merchant"}</div>
                <div className="text-[var(--sobre-text-2)]">
                  GSTIN: {r.gstin || "None"} â€¢ Model: {r.extraction_model} â€¢{" "}
                  {r.suggested_category || "Other"}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="tabular font-semibold text-sm">
                  {r.total_amount_minor ? formatMinor(r.total_amount_minor, "INR") : "N/A"}
                </span>
                <span className="px-2 py-0.5 rounded bg-[var(--sobre-accent-soft)] text-[var(--sobre-accent)] font-medium">
                  {r.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

