import { NextResponse } from "next/server";
import { query } from "@/lib/db/pool";
import { getSessionUserFromRequest } from "@/lib/auth/session";

export async function GET(request: Request) {
  const user = await getSessionUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ user: null, households: [] }, { status: 401 });
  }

  const hhRes = await query<{
    id: string;
    name: string;
    primary_corridor: string;
    role: string;
    relationship_label: string;
    can_remit: boolean;
    can_allocate: boolean;
    can_spend: boolean;
    can_manage_members: boolean;
  }>(
    `SELECT h.id, h.name, h.primary_corridor,
            hm.role, hm.relationship_label, hm.can_remit, hm.can_allocate, hm.can_spend, hm.can_manage_members
     FROM household_members hm
     JOIN households h ON h.id = hm.household_id
     WHERE hm.user_id = $1 AND hm.status = 'ACTIVE'
     ORDER BY h.created_at ASC`,
    [user.id],
  );

  return NextResponse.json({ user, households: hhRes.rows });
}
