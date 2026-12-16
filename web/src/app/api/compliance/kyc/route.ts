import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { query, withTransaction } from "@/lib/db/pool";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";

const kycSchema = z.object({
  householdId: z.string().uuid().optional().nullable(),
  consentAccepted: z.literal(true),
  simulateOutcome: z.enum(["SIMULATED_VERIFIED", "MANUAL_REVIEW", "REJECTED"]).default("SIMULATED_VERIFIED"),
  femaPurposeCode: z.enum(["P1301", "P1302", "P1306"]).default("P1301"),
});

export async function GET(request: Request) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const res = await query(
    `SELECT id, household_id, remittance_id, kyc_status, aml_status, sanctions_status,
            fema_purpose_code, risk_flags, consent_recorded_at, provider_compliance_ref,
            is_simulated, reviewer_notes, created_at
     FROM compliance_records
     WHERE user_id = $1
     ORDER BY created_at DESC LIMIT 20`,
    [auth.user.id],
  );
  return NextResponse.json({ records: res.rows });
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const parsed = kycSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Consent and valid simulation outcome required." },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const record = await withTransaction(async (client) => {
      const ref = `SBX-KYC-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      const kycStatus = input.simulateOutcome === "MANUAL_REVIEW" ? "PENDING" : input.simulateOutcome;
      const amlStatus = input.simulateOutcome === "MANUAL_REVIEW" ? "MANUAL_REVIEW" : "SIMULATED_CLEAR";

      const ins = await client.query(
        `INSERT INTO compliance_records (
           user_id, household_id, kyc_status, aml_status, sanctions_status,
           fema_purpose_code, consent_recorded_at, provider_compliance_ref, is_simulated, reviewer_notes
         ) VALUES ($1, $2, $3, $4, 'SIMULATED_CLEAR', $5, NOW(), $6, TRUE, $7)
         RETURNING *`,
        [
          auth.user.id,
          input.householdId || null,
          kycStatus,
          amlStatus,
          input.femaPurposeCode,
          ref,
          "Sandbox compliance simulation recorded with explicit user consent.",
        ],
      );
      return ins.rows[0];
    });

    return NextResponse.json({ record }, { status: 201 });
  } catch (err) {
    console.error("[api/compliance/kyc POST]", err);
    return NextResponse.json({ error: "Failed to record sandbox KYC." }, { status: 500 });
  }
}
