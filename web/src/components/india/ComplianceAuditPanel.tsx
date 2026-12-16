"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Building2, ShieldCheck, UserPlus } from "lucide-react";
import { INDIAN_BANKS } from "@/lib/banks";
import { formatIstDate, type DashboardData } from "./types";

export function ComplianceAuditPanel({
  data,
  onRefresh,
}: {
  data: DashboardData;
  onRefresh: () => Promise<void>;
}) {
  const [benName, setBenName] = useState("");
  const [benRel, setBenRel] = useState("Mother");
  const [benPhone, setBenPhone] = useState("+9198");
  const [benBank, setBenBank] = useState("HDFC");
  const [benIfsc, setBenIfsc] = useState("HDFC0000240");
  const [benAcct, setBenAcct] = useState("");
  const [benUpi, setBenUpi] = useState("");

  const [invEmail, setInvEmail] = useState("");
  const [invRole, setInvRole] = useState("INDIAN_RECIPIENT");
  const [invRel, setInvRel] = useState("Father");
  const [inviteLink, setInviteLink] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function addBeneficiary(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/households/${data.household.id}/beneficiaries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: benName,
          relationship: benRel,
          phoneNumber: benPhone,
          bankCode: benBank,
          ifscCode: benIfsc,
          accountNumber: benAcct,
          upiVpa: benUpi || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to register beneficiary.");
        return;
      }
      setMessage(`Registered beneficiary ${benName} (${benIfsc}).`);
      setBenName("");
      setBenAcct("");
      setBenUpi("");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function sendInvite(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/households/${data.household.id}/invitations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inviteeEmail: invEmail,
          role: invRole,
          relationshipLabel: invRel,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to create invitation.");
        return;
      }
      setInviteLink(`/api/invitations/${json.invitation.token}/accept`);
      setMessage(`Invitation token generated for ${invEmail}.`);
      setInvEmail("");
    } finally {
      setBusy(false);
    }
  }

  async function simulateKyc() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/compliance/kyc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          householdId: data.household.id,
          consentAccepted: true,
          simulateOutcome: "SIMULATED_VERIFIED",
          femaPurposeCode: "P1301",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to simulate KYC.");
        return;
      }
      setMessage("Simulated KYC verification recorded with explicit consent.");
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

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Beneficiaries */}
        <div className="bg-white border border-[var(--sobre-border)] rounded-2xl p-5 space-y-4">
          <h3 className="font-semibold text-base flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[var(--sobre-accent)]" /> Indian Beneficiaries (IFSC &amp; UPI)
          </h3>
          <div className="space-y-2.5">
            {data.beneficiaries.map((b) => (
              <div key={b.id} className="rounded-xl bg-[var(--sobre-surface-alt)] border border-[var(--sobre-border)] p-3 text-xs">
                <div className="flex justify-between font-medium text-sm">
                  <span>{b.full_name} ({b.relationship})</span>
                  <span className="text-[11px] bg-[var(--sobre-accent-soft)] text-[var(--sobre-accent)] px-2 py-0.5 rounded">
                    {b.kyc_status}
                  </span>
                </div>
                <div className="text-[var(--sobre-text-2)] mt-1 tabular">
                  {b.bank_name} â€¢ IFSC: {b.ifsc_code} â€¢ Acct: {b.account_number_masked}
                  {b.upi_vpa ? ` â€¢ UPI: ${b.upi_vpa}` : ""}
                </div>
              </div>
            ))}
          </div>

          {data.membership.canAllocate && (
            <form onSubmit={addBeneficiary} className="space-y-2.5 pt-2 border-t border-[var(--sobre-border)]">
              <div className="text-xs font-semibold">Add Indian Bank Beneficiary</div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={benName}
                  onChange={(e) => setBenName(e.target.value)}
                  placeholder="Full Name"
                  className="px-2.5 py-1.5 text-sm rounded border border-[var(--sobre-border-strong)]"
                />
                <input
                  type="text"
                  required
                  value={benRel}
                  onChange={(e) => setBenRel(e.target.value)}
                  placeholder="Relationship"
                  className="px-2.5 py-1.5 text-sm rounded border border-[var(--sobre-border-strong)]"
                />
                <input
                  type="text"
                  required
                  value={benPhone}
                  onChange={(e) => setBenPhone(e.target.value)}
                  placeholder="+9198XXXXXXXX"
                  className="px-2.5 py-1.5 text-sm tabular rounded border border-[var(--sobre-border-strong)]"
                />
                <select
                  value={benBank}
                  onChange={(e) => setBenBank(e.target.value)}
                  className="px-2.5 py-1.5 text-sm rounded border border-[var(--sobre-border-strong)] bg-white"
                >
                  {INDIAN_BANKS.map((bank) => (
                    <option key={bank.code} value={bank.code}>
                      {bank.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={benIfsc}
                  onChange={(e) => setBenIfsc(e.target.value.toUpperCase())}
                  placeholder="IFSC (e.g. HDFC0000240)"
                  className="px-2.5 py-1.5 text-sm tabular rounded border border-[var(--sobre-border-strong)]"
                />
                <input
                  type="text"
                  required
                  value={benAcct}
                  onChange={(e) => setBenAcct(e.target.value)}
                  placeholder="Account Number"
                  className="px-2.5 py-1.5 text-sm tabular rounded border border-[var(--sobre-border-strong)]"
                />
              </div>
              <input
                type="text"
                value={benUpi}
                onChange={(e) => setBenUpi(e.target.value)}
                placeholder="UPI ID (optional, e.g. name@okhdfcbank)"
                className="w-full px-2.5 py-1.5 text-sm rounded border border-[var(--sobre-border-strong)]"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 rounded-lg bg-[var(--sobre-primary)] text-white text-sm font-medium"
              >
                Save Indian Beneficiary
              </button>
            </form>
          )}
        </div>

        {/* Household Members, Invites & Simulated Compliance */}
        <div className="space-y-6">
          <div className="bg-white border border-[var(--sobre-border)] rounded-2xl p-5 space-y-3">
            <h3 className="font-semibold text-base flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[var(--sobre-accent)]" /> Household Members &amp; Invitations
            </h3>
            <div className="space-y-2">
              {data.members.map((m) => (
                <div key={m.id} className="flex justify-between items-center text-xs bg-[var(--sobre-surface-alt)] rounded-lg px-3 py-2">
                  <div>
                    <div className="font-medium text-sm">{m.full_name}</div>
                    <div className="text-[var(--sobre-text-2)]">
                      {m.relationship_label} â€¢ {m.country_code} ({m.residency_status})
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-white border border-[var(--sobre-border)] font-medium">
                    {m.role}
                  </span>
                </div>
              ))}
            </div>

            {data.membership.canManageMembers && (
              <form onSubmit={sendInvite} className="pt-2 border-t border-[var(--sobre-border)] space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="email"
                    required
                    value={invEmail}
                    onChange={(e) => setInvEmail(e.target.value)}
                    placeholder="family@example.com"
                    className="col-span-2 px-2.5 py-1.5 text-sm rounded border border-[var(--sobre-border-strong)]"
                  />
                  <select
                    value={invRole}
                    onChange={(e) => setInvRole(e.target.value)}
                    className="px-2 py-1.5 text-xs rounded border border-[var(--sobre-border-strong)] bg-white"
                  >
                    <option value="INDIAN_RECIPIENT">Indian Recipient</option>
                    <option value="NRI_SENDER">NRI Sender</option>
                    <option value="DEPENDANT">Dependant</option>
                    <option value="HOUSEHOLD_ADMIN">Admin</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={invRel}
                    onChange={(e) => setInvRel(e.target.value)}
                    placeholder="Relationship"
                    className="flex-1 px-2.5 py-1.5 text-sm rounded border border-[var(--sobre-border-strong)]"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-1.5 rounded-lg bg-[var(--sobre-text-1)] text-white text-xs font-medium"
                  >
                    Invite Member
                  </button>
                </div>
                {inviteLink && (
                  <div className="text-[11px] tabular bg-[var(--sobre-surface-alt)] p-2 rounded break-all">
                    Accept endpoint: {inviteLink}
                  </div>
                )}
              </form>
            )}
          </div>

          <div className="bg-white border border-[var(--sobre-border)] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-base flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--sobre-accent)]" /> RBI / FEMA Compliance Log
              </h3>
              <button
                type="button"
                disabled={busy}
                onClick={simulateKyc}
                className="px-3 py-1.5 rounded-lg bg-[var(--sobre-accent-soft)] text-[var(--sobre-accent)] text-xs font-medium"
              >
                Record Sandbox KYC Consent
              </button>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {data.complianceRecords.map((c) => (
                <div key={c.id} className="text-xs rounded-lg bg-[var(--sobre-surface-alt)] p-2.5 border border-[var(--sobre-border)]">
                  <div className="flex justify-between font-medium">
                    <span>KYC: {c.kyc_status} â€¢ AML: {c.aml_status}</span>
                    <span className="text-[#73520c]">{c.is_simulated ? "SIMULATED" : "LIVE"}</span>
                  </div>
                  <div className="text-[var(--sobre-text-2)] mt-0.5">
                    Ref: {c.provider_compliance_ref || "N/A"} â€¢ Purpose: {c.fema_purpose_code || "N/A"}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Audit Trail */}
      <div className="bg-white border border-[var(--sobre-border)] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--sobre-border)] flex items-center justify-between">
          <h3 className="font-semibold text-sm">Immutable Audit Trail ({data.auditLogs.length})</h3>
          <Link
            href="/onboarding"
            className="text-xs text-[var(--sobre-text-2)] hover:text-[var(--sobre-accent)] underline"
          >
            Optional: Legacy Stellar Testnet Contract View (Non-INR Testnet Tokens)
          </Link>
        </div>
        <div className="divide-y divide-[var(--sobre-border)] max-h-72 overflow-y-auto">
          {data.auditLogs.map((log) => (
            <div key={log.id} className="px-4 py-2.5 text-xs flex justify-between items-center gap-3">
              <div>
                <span className="tabular font-semibold text-[var(--sobre-text-1)]">{log.action}</span>
                <span className="text-[var(--sobre-text-2)] ml-2">
                  {log.entity_type} {log.actor_name ? `by ${log.actor_name}` : ""}
                </span>
              </div>
              <span className="text-[var(--sobre-text-3)]">{formatIstDate(log.created_at)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

