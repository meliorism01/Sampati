import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { query, withTransaction } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import { defaultRemittanceProvider } from "@/lib/remittance/sandboxProvider";
import { runSimulatedComplianceCheck } from "@/lib/compliance/service";
import { transitionRemittanceState } from "@/lib/remittance/stateMachine";

const createRemittanceSchema = z.object({
  householdId: z.string().uuid(),
  quoteId: z.string().uuid(),
  beneficiaryId: z.string().uuid().optional().nullable(),
  femaPurposeCode: z.enum(["P1301", "P1302", "P1306"]).default("P1301"),
  idempotencyKey: z.string().trim().min(4).max(120),
});

export async function GET(request: Request) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const householdId = url.searchParams.get("householdId");
  if (!householdId) {
    return NextResponse.json({ error: "householdId query parameter required." }, { status: 400 });
  }

  const rbac = await requireHouseholdMembership(auth.user.id, householdId);
  if (!rbac.ok) return rbac.response;

  const res = await query(
    `SELECT r.*, r.send_amount_minor::text, r.fee_minor::text,
            r.exchange_rate::text, r.recipient_amount_minor::text,
            b.full_name AS beneficiary_name
     FROM remittances r
     LEFT JOIN beneficiaries b ON b.id = r.beneficiary_id
     WHERE r.household_id = $1
     ORDER BY r.created_at DESC`,
    [householdId],
  );
  return NextResponse.json({ remittances: res.rows });
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const parsed = createRemittanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid transfer request." },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const rbac = await requireHouseholdMembership(
      auth.user.id,
      input.householdId,
      "canRemit",
    );
    if (!rbac.ok) return rbac.response;

    const result = await withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT *, send_amount_minor::text, fee_minor::text, exchange_rate::text, recipient_amount_minor::text
         FROM remittances WHERE idempotency_key = $1 LIMIT 1`,
        [input.idempotencyKey],
      );
      if (existing.rows.length > 0) {
        return { status: 200 as const, deduplicated: true, remittance: existing.rows[0] };
      }

      const quoteRes = await client.query<{
        id: string;
        household_id: string;
        provider_code: string;
        provider_quote_ref: string;
        source_country: string;
        destination_country: "IN";
        source_currency: "USD" | "AED";
        destination_currency: "INR";
        funding_method: string;
        payout_method: string;
        send_amount_minor: string;
        transfer_fee_minor: string;
        additional_charges_minor: string;
        exchange_rate: string;
        rate_type: "INDICATIVE" | "EXECUTABLE";
        recipient_amount_minor: string;
        is_sandbox: boolean;
        expires_at: string;
      }>(
        "SELECT * FROM remittance_quotes WHERE id = $1 AND household_id = $2",
        [input.quoteId, input.householdId],
      );
      if (quoteRes.rows.length === 0) {
        return { error: "Quote not found for this household.", status: 404 as const };
      }
      const q = quoteRes.rows[0];
      if (new Date(q.expires_at).getTime() < Date.now()) {
        return { error: "Quote has expired. Request a fresh quote.", status: 410 as const };
      }

      let beneficiaryValidation = {
        fullName: "Household Pool",
        ifscCode: "HDFC0000240",
        accountNumberMasked: "XXXXXX0000",
        upiVpa: null as string | null,
      };
      let bankAccountId: string | null = null;

      if (input.beneficiaryId) {
        const benRes = await client.query<{
          full_name: string;
          bank_account_id: string | null;
          ifsc_code: string | null;
          account_number_masked: string | null;
          upi_vpa: string | null;
        }>(
          `SELECT b.full_name, ba.id AS bank_account_id, ba.ifsc_code, ba.account_number_masked, ba.upi_vpa
           FROM beneficiaries b
           LEFT JOIN bank_accounts ba ON ba.beneficiary_id = b.id AND ba.is_primary = TRUE
           WHERE b.id = $1 AND b.household_id = $2`,
          [input.beneficiaryId, input.householdId],
        );
        if (benRes.rows.length === 0) {
          return { error: "Beneficiary not found.", status: 404 as const };
        }
        const b = benRes.rows[0];
        if (!b.ifsc_code || !b.account_number_masked) {
          return { error: "Beneficiary has no Indian bank account configured.", status: 400 as const };
        }
        beneficiaryValidation = {
          fullName: b.full_name,
          ifscCode: b.ifsc_code,
          accountNumberMasked: b.account_number_masked,
          upiVpa: b.upi_vpa,
        };
        bankAccountId = b.bank_account_id;
      }

      const validBen = await defaultRemittanceProvider.validateBeneficiary(beneficiaryValidation);
      if (!validBen.valid) {
        return { error: validBen.reason || "Invalid beneficiary.", status: 400 as const };
      }

      const corridor = `${q.source_country}_IN`;
      const provRef = `SBX-TX-${crypto.createHash("sha256").update(input.idempotencyKey).digest("hex").slice(0, 8).toUpperCase()}`;

      const remIns = await client.query<{ id: string }>(
        `INSERT INTO remittances (
           household_id, sender_user_id, beneficiary_id, bank_account_id, quote_id,
           provider_code, provider_transfer_ref, corridor, source_currency, destination_currency,
           send_amount_minor, fee_minor, exchange_rate, recipient_amount_minor,
           fema_purpose_code, funding_method, payout_method, status, compliance_status,
           idempotency_key, is_sandbox, initiated_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9, 'INR',
           $10, $11, $12, $13, $14, $15, $16, 'COMPLIANCE_PENDING', 'PENDING',
           $17, TRUE, NOW()
         ) RETURNING id`,
        [
          input.householdId,
          auth.user.id,
          input.beneficiaryId || null,
          bankAccountId,
          q.id,
          q.provider_code,
          provRef,
          corridor,
          q.source_currency,
          q.send_amount_minor,
          q.transfer_fee_minor,
          q.exchange_rate,
          q.recipient_amount_minor,
          input.femaPurposeCode,
          q.funding_method,
          q.payout_method,
          input.idempotencyKey,
        ],
      );
      const remittanceId = remIns.rows[0].id;

      const compliance = await runSimulatedComplianceCheck(client, {
        userId: auth.user.id,
        householdId: input.householdId,
        remittanceId,
        corridor,
        sendAmountMinor: BigInt(q.send_amount_minor),
        femaPurposeCode: input.femaPurposeCode,
      });

      await client.query(
        "UPDATE remittances SET compliance_status = $1 WHERE id = $2",
        [compliance.complianceStatus, remittanceId],
      );

      if (compliance.complianceStatus === "SIMULATED_APPROVED") {
        await transitionRemittanceState(client, {
          remittanceId,
          targetState: "COMPLIANCE_APPROVED",
          actorUserId: auth.user.id,
        });
        await transitionRemittanceState(client, {
          remittanceId,
          targetState: "TRANSFER_INITIATED",
          actorUserId: auth.user.id,
          railReference: `SBX-RAIL-${provRef}`,
        });
      } else if (compliance.complianceStatus === "REJECTED") {
        await transitionRemittanceState(client, {
          remittanceId,
          targetState: "FAILED",
          actorUserId: auth.user.id,
          failureReason: "Rejected by simulated compliance rules.",
        });
      }

      const finalRow = await client.query(
        `SELECT *, send_amount_minor::text, fee_minor::text, exchange_rate::text, recipient_amount_minor::text
         FROM remittances WHERE id = $1`,
        [remittanceId],
      );

      return {
        status: 201 as const,
        deduplicated: false,
        remittance: finalRow.rows[0],
        compliance,
      };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result, { status: result.status });
  } catch (err) {
    console.error("[api/remittances POST]", err);
    return NextResponse.json({ error: "Failed to initiate remittance." }, { status: 500 });
  }
}
