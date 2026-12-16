import crypto from "node:crypto";
import type { PoolClient } from "pg";

export const FEMA_PURPOSE_CODES = [
  {
    code: "P1301",
    label: "Family Maintenance & Savings",
    description: "Inward remittance for family maintenance and household support (RBI FEMA).",
  },
  {
    code: "P1302",
    label: "Personal Gift / Education Support",
    description: "Inward remittance towards family education fees or personal gifts.",
  },
  {
    code: "P1306",
    label: "Medical & Elderly Care Support",
    description: "Inward remittance for family healthcare, insurance, or medical expenses.",
  },
] as const;

export interface SimulatedComplianceResult {
  complianceStatus: "SIMULATED_APPROVED" | "MANUAL_REVIEW" | "REJECTED";
  riskFlags: string[];
  providerComplianceRef: string;
}

/**
 * Simulated RBI / FEMA / AML / Sanctions compliance evaluation for sandbox testing.
 * Clearly marks all outputs `is_simulated = true` and never claims real regulatory clearance.
 */
export async function runSimulatedComplianceCheck(
  client: PoolClient,
  args: {
    userId: string;
    householdId: string;
    remittanceId: string;
    corridor: string;
    sendAmountMinor: bigint;
    femaPurposeCode: string;
  },
): Promise<SimulatedComplianceResult> {
  const riskFlags: string[] = [];

  // Flag high-value sandbox transfers (> $5,000 USD or AED 18,000) for manual review simulation
  const threshold = args.corridor === "US_IN" ? 500000n : 1800000n;
  if (args.sendAmountMinor > threshold) {
    riskFlags.push("HIGH_VALUE_THRESHOLD_SIMULATED");
  }

  const userKycRes = await client.query<{ kyc_status: string }>(
    `SELECT kyc_status FROM compliance_records
     WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [args.userId],
  );
  const kycStatus = userKycRes.rows[0]?.kyc_status ?? "UNVERIFIED";
  if (kycStatus === "REJECTED") {
    riskFlags.push("SENDER_KYC_REJECTED");
  }

  const complianceStatus: SimulatedComplianceResult["complianceStatus"] =
    kycStatus === "REJECTED"
      ? "REJECTED"
      : riskFlags.length > 0
        ? "MANUAL_REVIEW"
        : "SIMULATED_APPROVED";

  const providerComplianceRef = `SBX-CMP-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

  await client.query(
    `INSERT INTO compliance_records (
       user_id, household_id, remittance_id, kyc_status, aml_status, sanctions_status,
       fema_purpose_code, risk_flags, consent_recorded_at, provider_compliance_ref,
       is_simulated, reviewer_notes
     ) VALUES ($1, $2, $3, $4, $5, 'SIMULATED_CLEAR', $6, $7::jsonb, NOW(), $8, TRUE, $9)`,
    [
      args.userId,
      args.householdId,
      args.remittanceId,
      kycStatus === "UNVERIFIED" ? "SIMULATED_VERIFIED" : kycStatus,
      complianceStatus === "MANUAL_REVIEW" ? "MANUAL_REVIEW" : "SIMULATED_CLEAR",
      args.femaPurposeCode,
      JSON.stringify(riskFlags),
      providerComplianceRef,
      "Simulated sandbox FEMA/AML check (no live regulated screening performed).",
    ],
  );

  return { complianceStatus, riskFlags, providerComplianceRef };
}
