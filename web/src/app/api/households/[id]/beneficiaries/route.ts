import { NextResponse } from "next/server";
import { z } from "zod";
import { query, withTransaction } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import {
  bankName,
  isValidIfsc,
  isValidPhoneNumber,
  isValidUpiVpa,
  maskAccountNumber,
} from "@/lib/banks";

const createBeneficiarySchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  relationship: z.string().trim().min(2).max(60),
  phoneNumber: z.string().trim(),
  email: z.string().trim().email().optional().or(z.literal("")),
  bankCode: z.string().trim().min(2).max(20),
  ifscCode: z.string().trim().toUpperCase(),
  branchName: z.string().trim().max(120).optional(),
  accountNumber: z.string().trim().min(6).max(24),
  accountType: z.enum(["SAVINGS", "NRO", "NRE", "CURRENT"]).default("SAVINGS"),
  upiVpa: z.string().trim().optional().or(z.literal("")),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { id: householdId } = await context.params;
  const rbac = await requireHouseholdMembership(auth.user.id, householdId);
  if (!rbac.ok) return rbac.response;

  const res = await query(
    `SELECT b.id, b.full_name, b.relationship, b.phone_number, b.email, b.kyc_status,
            ba.id AS bank_account_id, ba.bank_name, ba.bank_code, ba.ifsc_code,
            ba.branch_name, ba.account_number_masked, ba.account_type, ba.upi_vpa
     FROM beneficiaries b
     LEFT JOIN bank_accounts ba ON ba.beneficiary_id = b.id AND ba.is_primary = TRUE
     WHERE b.household_id = $1
     ORDER BY b.created_at ASC`,
    [householdId],
  );
  return NextResponse.json({ beneficiaries: res.rows });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { id: householdId } = await context.params;
  const rbac = await requireHouseholdMembership(
    auth.user.id,
    householdId,
    "canAllocate",
  );
  if (!rbac.ok) return rbac.response;

  try {
    const body = await request.json();
    const parsed = createBeneficiarySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid beneficiary details." },
        { status: 400 },
      );
    }

    const input = parsed.data;
    if (!isValidIfsc(input.ifscCode)) {
      return NextResponse.json(
        { error: "Invalid IFSC format (expected 11 characters, e.g. HDFC0000240)." },
        { status: 400 },
      );
    }
    if (!isValidPhoneNumber(input.phoneNumber)) {
      return NextResponse.json(
        { error: "Invalid phone number (use E.164 format, e.g. +919820112233)." },
        { status: 400 },
      );
    }
    if (input.upiVpa && !isValidUpiVpa(input.upiVpa)) {
      return NextResponse.json({ error: "Invalid UPI VPA format." }, { status: 400 });
    }

    const masked = maskAccountNumber(input.accountNumber);

    const created = await withTransaction(async (client) => {
      const benRes = await client.query<{ id: string }>(
        `INSERT INTO beneficiaries (
           household_id, full_name, relationship, phone_number, email, country_code, kyc_status, created_by
         ) VALUES ($1, $2, $3, $4, $5, 'IN', 'SIMULATED_VERIFIED', $6) RETURNING id`,
        [
          householdId,
          input.fullName,
          input.relationship,
          input.phoneNumber,
          input.email || null,
          auth.user.id,
        ],
      );
      const beneficiaryId = benRes.rows[0].id;

      const bankRes = await client.query(
        `INSERT INTO bank_accounts (
           beneficiary_id, bank_name, bank_code, ifsc_code, branch_name,
           account_number_masked, account_type, upi_vpa, is_primary
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE) RETURNING id`,
        [
          beneficiaryId,
          bankName(input.bankCode),
          input.bankCode,
          input.ifscCode,
          input.branchName || null,
          masked,
          input.accountType,
          input.upiVpa || null,
        ],
      );

      await client.query(
        `INSERT INTO audit_logs (household_id, actor_user_id, action, entity_type, entity_id, metadata_json)
         VALUES ($1, $2, 'BENEFICIARY_ADDED', 'BENEFICIARY', $3, $4::jsonb)`,
        [
          householdId,
          auth.user.id,
          beneficiaryId,
          JSON.stringify({ ifsc: input.ifscCode, maskedAccount: masked }),
        ],
      );

      return {
        id: beneficiaryId,
        bankAccountId: bankRes.rows[0].id,
        fullName: input.fullName,
        ifscCode: input.ifscCode,
        accountNumberMasked: masked,
      };
    });

    return NextResponse.json({ beneficiary: created }, { status: 201 });
  } catch (err) {
    console.error("[api/households/beneficiaries POST]", err);
    return NextResponse.json({ error: "Failed to add beneficiary." }, { status: 500 });
  }
}
