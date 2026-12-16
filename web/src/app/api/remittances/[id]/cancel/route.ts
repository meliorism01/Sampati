import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import { transitionRemittanceState } from "@/lib/remittance/stateMachine";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;

  try {
    const result = await withTransaction(async (client) => {
      const remRes = await client.query<{ household_id: string }>(
        "SELECT household_id FROM remittances WHERE id = $1",
        [id],
      );
      if (remRes.rows.length === 0) {
        return { error: "Remittance not found.", status: 404 as const };
      }

      const rbac = await requireHouseholdMembership(
        auth.user.id,
        remRes.rows[0].household_id,
        "canRemit",
      );
      if (!rbac.ok) return { forbidden: rbac.response };

      const transitioned = await transitionRemittanceState(client, {
        remittanceId: id,
        targetState: "CANCELLED",
        actorUserId: auth.user.id,
        failureReason: "Cancelled by sender",
      });
      return { status: 200 as const, remittance: transitioned };
    });

    if ("forbidden" in result && result.forbidden) return result.forbidden;
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Cancellation failed.";
    const status = msg.includes("Illegal remittance state transition") ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
