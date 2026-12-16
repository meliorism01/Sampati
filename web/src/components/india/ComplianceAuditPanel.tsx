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
        <div className="rounded-lg bg-[#eaf4ef] border border-[#b9decb] px-3.5 py-2.5 text-sm text-[#0d5c46]">
          {message}
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Beneficiaries */}
        <div className="bg-white border border-[#dfe5df] rounded-2xl p-5 space-y-4">
          <h3 className="font-semibold text-base flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#0d5c46]" /> Indian Beneficiaries (IFSC &amp; UPI)
          </h3>
          <div className="space-y-2.5">
            {data.beneficiaries.map((b) => (
              <div key={b.id} className="rounded-xl bg-[#f7f9f7] border border-[#e2e8e3] p-3 text-xs">
                <div className="flex justify-between font-medium text-sm">
                  <span>{b.full_name} ({b.relationship})</span>
                  <span className="text-[11px] bg-[#eaf4ef] text-[#0d5c46] px-2 py-0.5 rounded">
                    {b.kyc_status}
                  </span>
                </div>
                <div className="text-[#56635c] mt-1 font-mono">
                  {b.bank_name} • IFSC: {b.ifsc_code} • Acct: {b.account_number_masked}
                  {b.upi_vpa ? ` • UPI: ${b.upi_vpa}` : ""}
                </div>
              </div>
            ))}
          </div>

          {data.membership.canAllocate && (
            <form onSubmit={addBeneficiary} className="space-y-2.5 pt-2 border-t border-[#edf1ee]">
              <div className="text-xs font-semibold">Add Indian Bank Beneficiary</div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={benName}
                  onChange={(e) => setBenName(e.target.value)}
                  placeholder="Full Name"
                  className="px-2.5 py-1.5 text-sm rounded border border-[#cfd8d2]"
                />
                <input
                  type="text"
                  required
                  value={benRel}
                  onChange={(e) => setBenRel(e.target.value)}
                  placeholder="Relationship"
                  className="px-2.5 py-1.5 text-sm rounded border border-[#cfd8d2]"
                />
                <input
                  type="text"
                  required
                  value={benPhone}
                  onChange={(e) => setBenPhone(e.target.value)}
                  placeholder="+9198XXXXXXXX"
                  className="px-2.5 py-1.5 text-sm font-mono rounded border border-[#cfd8d2]"
                />
                <select
                  value={benBank}
                  onChange={(e) => setBenBank(e.target.value)}
                  className="px-2.5 py-1.5 text-sm rounded border border-[#cfd8d2] bg-white"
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
                  className="px-2.5 py-1.5 text-sm font-mono rounded border border-[#cfd8d2]"
                />
                <input
                  type="text"
                  required
                  value={benAcct}
                  onChange={(e) => setBenAcct(e.target.value)}
                  placeholder="Account Number"
                  className="px-2.5 py-1.5 text-sm font-mono rounded border border-[#cfd8d2]"
                />
              </div>
              <input
                type="text"
                value={benUpi}
                onChange={(e) => setBenUpi(e.target.value)}
                placeholder="UPI ID (optional, e.g. name@okhdfcbank)"
                className="w-full px-2.5 py-1.5 text-sm rounded border border-[#cfd8d2]"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 rounded-lg bg-[#0d5c46] text-white text-sm font-medium"
              >
                Save Indian Beneficiary
              </button>
            </form>
          )}
        </div>

        {/* Household Members, Invites & Simulated Compliance */}
        <div className="space-y-6">
          <div className="bg-white border border-[#dfe5df] rounded-2xl p-5 space-y-3">
            <h3 className="font-semibold text-base flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#0d5c46]" /> Household Members &amp; Invitations
            </h3>
            <div className="space-y-2">
              {data.members.map((m) => (
                <div key={m.id} className="flex justify-between items-center text-xs bg-[#f7f9f7] rounded-lg px-3 py-2">
                  <div>
                    <div className="font-medium text-sm">{m.full_name}</div>
                    <div className="text-[#56635c]">
                      {m.relationship_label} • {m.country_code} ({m.residency_status})
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-white border border-[#d5ded7] font-medium">
                    {m.role}
                  </span>
                </div>
              ))}
            </div>

            {data.membership.canManageMembers && (
              <form onSubmit={sendInvite} className="pt-2 border-t border-[#edf1ee] space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="email"
                    required
                    value={invEmail}
                    onChange={(e) => setInvEmail(e.target.value)}
                    placeholder="family@example.com"
                    className="col-span-2 px-2.5 py-1.5 text-sm rounded border border-[#cfd8d2]"
                  />
                  <select
                    value={invRole}
                    onChange={(e) => setInvRole(e.target.value)}
                    className="px-2 py-1.5 text-xs rounded border border-[#cfd8d2] bg-white"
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
                    className="flex-1 px-2.5 py-1.5 text-sm rounded border border-[#cfd8d2]"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-1.5 rounded-lg bg-[#111a15] text-white text-xs font-medium"
                  >
                    Invite Member
                  </button>
                </div>
                {inviteLink && (
                  <div className="text-[11px] font-mono bg-[#f4f7f5] p-2 rounded break-all">
                    Accept endpoint: {inviteLink}
                  </div>
                )}
              </form>
            )}
          </div>

          <div className="bg-white border border-[#dfe5df] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-base flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0d5c46]" /> RBI / FEMA Compliance Log
              </h3>
              <button
                type="button"
                disabled={busy}
                onClick={simulateKyc}
                className="px-3 py-1.5 rounded-lg bg-[#eaf4ef] text-[#0d5c46] text-xs font-medium"
              >
                Record Sandbox KYC Consent
              </button>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {data.complianceRecords.map((c) => (
                <div key={c.id} className="text-xs rounded-lg bg-[#f7f9f7] p-2.5 border border-[#e3e9e4]">
                  <div className="flex justify-between font-medium">
                    <span>KYC: {c.kyc_status} • AML: {c.aml_status}</span>
                    <span className="text-[#73520c]">{c.is_simulated ? "SIMULATED" : "LIVE"}</span>
                  </div>
                  <div className="text-[#56635c] mt-0.5">
                    Ref: {c.provider_compliance_ref || "N/A"} • Purpose: {c.fema_purpose_code || "N/A"}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Audit Trail */}
      <div className="bg-white border border-[#dfe5df] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#edf1ee] flex items-center justify-between">
          <h3 className="font-semibold text-sm">Immutable Audit Trail ({data.auditLogs.length})</h3>
          <Link
            href="/onboarding"
            className="text-xs text-[#56635c] hover:text-[#0d5c46] underline"
          >
            Optional: Legacy Stellar Testnet Contract View (Non-INR Testnet Tokens)
          </Link>
        </div>
        <div className="divide-y divide-[#edf1ee] max-h-72 overflow-y-auto">
          {data.auditLogs.map((log) => (
            <div key={log.id} className="px-4 py-2.5 text-xs flex justify-between items-center gap-3">
              <div>
                <span className="font-mono font-semibold text-[#0d3b2e]">{log.action}</span>
                <span className="text-[#56635c] ml-2">
                  {log.entity_type} {log.actor_name ? `by ${log.actor_name}` : ""}
                </span>
              </div>
              <span className="text-[#7c8b83]">{formatIstDate(log.created_at)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
