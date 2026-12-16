import { NextResponse } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import { parseMajorToMinor } from "@/lib/money";

const patchEnvelopeSchema = z.object({
  isLocked: z.boolean().optional(),
  monthlyBudgetInr: z.union([z.string(), z.number()]).optional(),
  spendingLimitInr: z.union([z.string(), z.number()]).nullable().optional(),
  autoSplitBps: z.number().int().min(0).max(10000).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; envelopeId: string }> },
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { id: householdId, envelopeId } = await context.params;
  const rbac = await requireHouseholdMembership(
    auth.user.id,
    householdId,
    "canAllocate",
  );
  if (!rbac.ok) return rbac.response;

  try {
    const body = await request.json();
    const parsed = patchEnvelopeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid update payload." },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const updated = await withTransaction(async (client) => {
      const existing = await client.query<{
        id: string;
        is_locked: boolean;
        monthly_budget_minor: string;
        spending_limit_minor: string | null;
        auto_split_bps: number;
      }>(
        `SELECT id, is_locked, monthly_budget_minor::text, spending_limit_minor::text, auto_split_bps
         FROM envelopes WHERE id = $1 AND household_id = $2 FOR UPDATE`,
        [envelopeId, householdId],
      );
      if (existing.rows.length === 0) return null;
      const cur = existing.rows[0];

      const nextLocked = input.isLocked ?? cur.is_locked;
      const nextBudget =
        input.monthlyBudgetInr !== undefined
          ? parseMajorToMinor(input.monthlyBudgetInr).toString()
          : cur.monthly_budget_minor;
      const nextLimit =
        input.spendingLimitInr === undefined
          ? cur.spending_limit_minor
          : input.spendingLimitInr === null || input.spendingLimitInr === ""
            ? null
            : parseMajorToMinor(input.spendingLimitInr).toString();
      const nextBps = input.autoSplitBps ?? cur.auto_split_bps;

      const res = await client.query(
        `UPDATE envelopes
         SET is_locked = $1, monthly_budget_minor = $2, spending_limit_minor = $3,
             auto_split_bps = $4, updated_at = NOW()
         WHERE id = $5 AND household_id = $6
         RETURNING id, name, is_locked, monthly_budget_minor::text, spending_limit_minor::text, auto_split_bps`,
        [nextLocked, nextBudget, nextLimit, nextBps, envelopeId, householdId],
      );

      await client.query(
        `INSERT INTO audit_logs (household_id, actor_user_id, action, entity_type, entity_id, metadata_json)
         VALUES ($1, $2, 'ENVELOPE_UPDATED', 'ENVELOPE', $3, $4::jsonb)`,
        [householdId, auth.user.id, envelopeId, JSON.stringify(input)],
      );
      return res.rows[0];
    });

    if (!updated) {
      return NextResponse.json({ error: "Envelope not found." }, { status: 404 });
    }
    return NextResponse.json({ envelope: updated });
  } catch (err) {
    console.error("[api/households/envelopes/id PATCH]", err);
    return NextResponse.json({ error: "Failed to update envelope." }, { status: 500 });
  }
}
