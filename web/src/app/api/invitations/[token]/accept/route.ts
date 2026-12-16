import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/pool";
import { requireAuthenticatedUser } from "@/lib/auth/rbac";
import { hashSessionToken } from "@/lib/auth/session";

const ROLE_PERMISSIONS = {
  HOUSEHOLD_ADMIN: { canRemit: true, canAllocate: true, canSpend: true, canManageMembers: true },
  NRI_SENDER: { canRemit: true, canAllocate: true, canSpend: false, canManageMembers: false },
  INDIAN_RECIPIENT: { canRemit: false, canAllocate: true, canSpend: true, canManageMembers: false },
  DEPENDANT: { canRemit: false, canAllocate: false, canSpend: true, canManageMembers: false },
} as const;

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { token } = await context.params;
  const tokenHash = hashSessionToken(token);

  try {
    const result = await withTransaction(async (client) => {
      const invRes = await client.query<{
        id: string;
        household_id: string;
        role: keyof typeof ROLE_PERMISSIONS;
        relationship_label: string;
        status: string;
        expires_at: string;
      }>(
        `SELECT id, household_id, role, relationship_label, status, expires_at
         FROM invitations WHERE token_hash = $1 FOR UPDATE`,
        [tokenHash],
      );

      if (invRes.rows.length === 0) {
        return { error: "Invitation not found.", status: 404 as const };
      }

      const inv = invRes.rows[0];
      if (inv.status !== "PENDING") {
        return { error: `Invitation is already ${inv.status.toLowerCase()}.`, status: 409 as const };
      }
      if (new Date(inv.expires_at).getTime() < Date.now()) {
        await client.query("UPDATE invitations SET status = 'EXPIRED' WHERE id = $1", [inv.id]);
        return { error: "Invitation has expired.", status: 410 as const };
      }

      const perms = ROLE_PERMISSIONS[inv.role];
      await client.query(
        `INSERT INTO household_members (
           household_id, user_id, role, relationship_label,
           can_remit, can_allocate, can_spend, can_manage_members
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (household_id, user_id) DO NOTHING`,
        [
          inv.household_id,
          auth.user.id,
          inv.role,
          inv.relationship_label,
          perms.canRemit,
          perms.canAllocate,
          perms.canSpend,
          perms.canManageMembers,
        ],
      );

      await client.query(
        `UPDATE invitations SET status = 'ACCEPTED', accepted_by = $1, accepted_at = NOW() WHERE id = $2`,
        [auth.user.id, inv.id],
      );

      await client.query(
        `INSERT INTO audit_logs (household_id, actor_user_id, action, entity_type, entity_id, metadata_json)
         VALUES ($1, $2, 'INVITATION_ACCEPTED', 'INVITATION', $3, $4::jsonb)`,
        [inv.household_id, auth.user.id, inv.id, JSON.stringify({ role: inv.role })],
      );

      return { status: 200 as const, householdId: inv.household_id, role: inv.role };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error("[api/invitations/accept POST]", err);
    return NextResponse.json({ error: "Failed to accept invitation." }, { status: 500 });
  }
}
