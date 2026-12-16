import { NextResponse } from "next/server";
import { query } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const remRes = await query<{ household_id: string }>(
    `SELECT *, send_amount_minor::text, fee_minor::text, exchange_rate::text, recipient_amount_minor::text
     FROM remittances WHERE id = $1`,
    [id],
  );
  if (remRes.rows.length === 0) {
    return NextResponse.json({ error: "Remittance not found." }, { status: 404 });
  }

  const rbac = await requireHouseholdMembership(
    auth.user.id,
    remRes.rows[0].household_id,
  );
  if (!rbac.ok) return rbac.response;

  return NextResponse.json({ remittance: remRes.rows[0] });
}
