import { NextResponse } from "next/server";
import { query } from "@/lib/db/pool";
import {
  getSessionUserFromRequest,
  type AuthenticatedUser,
  type PrimaryRole,
} from "@/lib/auth/session";

export interface HouseholdMembership {
  householdId: string;
  userId: string;
  role: PrimaryRole;
  relationshipLabel: string;
  canRemit: boolean;
  canAllocate: boolean;
  canSpend: boolean;
  canManageMembers: boolean;
  monthlySpendLimitMinor: string | null;
  status: string;
}

export async function requireAuthenticatedUser(
  request: Request,
): Promise<
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: NextResponse }
> {
  const user = await getSessionUserFromRequest(request);
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      ),
    };
  }
  return { ok: true, user };
}

export async function requireHouseholdMembership(
  userId: string,
  householdId: string,
  requiredPermission?: "canRemit" | "canAllocate" | "canSpend" | "canManageMembers",
): Promise<
  | { ok: true; membership: HouseholdMembership }
  | { ok: false; response: NextResponse }
> {
  const res = await query<{
    household_id: string;
    user_id: string;
    role: PrimaryRole;
    relationship_label: string;
    can_remit: boolean;
    can_allocate: boolean;
    can_spend: boolean;
    can_manage_members: boolean;
    monthly_spend_limit_minor: string | null;
    status: string;
  }>(
    `SELECT household_id, user_id, role, relationship_label,
            can_remit, can_allocate, can_spend, can_manage_members,
            monthly_spend_limit_minor::text, status
     FROM household_members
     WHERE household_id = $1 AND user_id = $2
     LIMIT 1`,
    [householdId, userId],
  );

  if (res.rows.length === 0 || res.rows[0].status !== "ACTIVE") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden: you are not an active member of this household." },
        { status: 403 },
      ),
    };
  }

  const r = res.rows[0];
  const membership: HouseholdMembership = {
    householdId: r.household_id,
    userId: r.user_id,
    role: r.role,
    relationshipLabel: r.relationship_label,
    canRemit: r.can_remit,
    canAllocate: r.can_allocate,
    canSpend: r.can_spend,
    canManageMembers: r.can_manage_members,
    monthlySpendLimitMinor: r.monthly_spend_limit_minor,
    status: r.status,
  };

  if (requiredPermission && !membership[requiredPermission]) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Forbidden: role "${membership.role}" lacks ${requiredPermission} permission.` },
        { status: 403 },
      ),
    };
  }

  return { ok: true, membership };
}
