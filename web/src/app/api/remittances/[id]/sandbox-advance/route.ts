import { NextResponse } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import { transitionRemittanceState } from "@/lib/remittance/stateMachine";

const advanceSchema = z.object({
  targetState: z.enum([
    "COMPLIANCE_APPROVED",
    "TRANSFER_INITIATED",
    "PROCESSING",
    "SETTLEMENT_PENDING",
    "COMPLETED",
    "FAILED",
    "REFUNDED",
  ]),
  failureReason: z.string().trim().max(200).optional(),
});

/**
 * Sandbox-only lifecycle advancement endpoint so local testers can simulate
 * provider settlement/webhook progression and verify strict state-machine validation.
 * Rejects any non-sandbox remittance.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;

  try {
    const body = await request.json();
    const parsed = advanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid targetState." },
        { status: 400 },
      );
    }

    const result = await withTransaction(async (client) => {
      const remRes = await client.query<{
        household_id: string;
        is_sandbox: boolean;
        provider_transfer_ref: string;
      }>(
        "SELECT household_id, is_sandbox, provider_transfer_ref FROM remittances WHERE id = $1 FOR UPDATE",
        [id],
      );
      if (remRes.rows.length === 0) {
        return { error: "Remittance not found.", status: 404 as const };
      }
      const rem = remRes.rows[0];
      if (!rem.is_sandbox) {
        return { error: "Sandbox advancement is disabled for non-sandbox transfers.", status: 403 as const };
      }

      const rbac = await requireHouseholdMembership(
        auth.user.id,
        rem.household_id,
        "canRemit",
      );
      if (!rbac.ok) return { forbidden: rbac.response };

      if (parsed.data.targetState === "COMPLIANCE_APPROVED") {
        await client.query(
          "UPDATE remittances SET compliance_status = 'SIMULATED_APPROVED' WHERE id = $1",
          [id],
        );
      }

      const updated = await transitionRemittanceState(client, {
        remittanceId: id,
        targetState: parsed.data.targetState,
        actorUserId: auth.user.id,
        railReference: `SBX-SETL-${rem.provider_transfer_ref}-${Date.now().toString(36)}`,
        failureReason: parsed.data.failureReason,
      });

      return { status: 200 as const, remittance: updated, isSandbox: true };
    });

    if ("forbidden" in result && result.forbidden) return result.forbidden;
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to advance sandbox transfer.";
    const status = msg.includes("Illegal remittance state transition") ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
