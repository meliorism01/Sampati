import { NextResponse } from "next/server";
import { z } from "zod";
import { query, withTransaction } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import { parseMajorToMinor } from "@/lib/money";

const createGoalSchema = z.object({
  title: z.string().trim().min(2).max(120),
  envelopeId: z.string().uuid().optional().nullable(),
  targetAmountInr: z.union([z.string(), z.number()]),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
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
    `SELECT fg.*, fg.target_amount_minor::text, fg.current_amount_minor::text, e.name AS envelope_name
     FROM financial_goals fg
     LEFT JOIN envelopes e ON e.id = fg.envelope_id
     WHERE fg.household_id = $1
     ORDER BY fg.created_at ASC`,
    [householdId],
  );
  return NextResponse.json({ goals: res.rows });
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
    const parsed = createGoalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid goal payload." },
        { status: 400 },
      );
    }

    const targetMinor = parseMajorToMinor(parsed.data.targetAmountInr);
    if (targetMinor <= 0n) {
      return NextResponse.json({ error: "Target amount must be positive." }, { status: 400 });
    }

    const goal = await withTransaction(async (client) => {
      const ins = await client.query(
        `INSERT INTO financial_goals (
           household_id, envelope_id, title, target_amount_minor, target_date, created_by
         ) VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *, target_amount_minor::text, current_amount_minor::text`,
        [
          householdId,
          parsed.data.envelopeId || null,
          parsed.data.title,
          targetMinor.toString(),
          parsed.data.targetDate || null,
          auth.user.id,
        ],
      );
      return ins.rows[0];
    });

    return NextResponse.json({ goal }, { status: 201 });
  } catch (err) {
    console.error("[api/households/goals POST]", err);
    return NextResponse.json({ error: "Failed to create goal." }, { status: 500 });
  }
}
