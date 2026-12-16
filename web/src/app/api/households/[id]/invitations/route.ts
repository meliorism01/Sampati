import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { query, withTransaction } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import { hashSessionToken } from "@/lib/auth/session";

const inviteSchema = z.object({
  inviteeEmail: z.string().trim().email(),
  role: z.enum(["NRI_SENDER", "INDIAN_RECIPIENT", "HOUSEHOLD_ADMIN", "DEPENDANT"]),
  relationshipLabel: z.string().trim().min(2).max(80).default("Family Member"),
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
    `SELECT id, invitee_email, role, relationship_label, status, expires_at, created_at
     FROM invitations WHERE household_id = $1 ORDER BY created_at DESC`,
    [householdId],
  );
  return NextResponse.json({ invitations: res.rows });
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
    "canManageMembers",
  );
  if (!rbac.ok) return rbac.response;

  try {
    const body = await request.json();
    const parsed = inviteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid invitation payload." },
        { status: 400 },
      );
    }

    const rawToken = crypto.randomBytes(24).toString("hex");
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

    const invite = await withTransaction(async (client) => {
      const ins = await client.query<{ id: string }>(
        `INSERT INTO invitations (
           household_id, invited_by, invitee_email, role, relationship_label, token_hash, expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [
          householdId,
          auth.user.id,
          parsed.data.inviteeEmail.toLowerCase(),
          parsed.data.role,
          parsed.data.relationshipLabel,
          tokenHash,
          expiresAt.toISOString(),
        ],
      );

      await client.query(
        `INSERT INTO audit_logs (household_id, actor_user_id, action, entity_type, entity_id, metadata_json)
         VALUES ($1, $2, 'INVITATION_CREATED', 'INVITATION', $3, $4::jsonb)`,
        [
          householdId,
          auth.user.id,
          ins.rows[0].id,
          JSON.stringify({ role: parsed.data.role, email: parsed.data.inviteeEmail.toLowerCase() }),
        ],
      );
      return ins.rows[0];
    });

    return NextResponse.json(
      {
        invitation: {
          id: invite.id,
          token: rawToken,
          expiresAt: expiresAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("[api/households/invitations POST]", err);
    return NextResponse.json({ error: "Failed to create invitation." }, { status: 500 });
  }
}
