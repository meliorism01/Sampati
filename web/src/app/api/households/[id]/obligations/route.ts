import { NextResponse } from "next/server";
import { z } from "zod";
import { query, withTransaction } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import { parseMajorToMinor } from "@/lib/money";

const createObligationSchema = z.object({
  envelopeId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2).max(120),
  obligationType: z.enum([
    "ELECTRICITY",
    "WATER",
    "INTERNET",
    "SCHOOL_COLLEGE_FEES",
    "RENT",
    "INSURANCE",
    "LOAN_EMI",
    "MEDICAL",
    "PROPERTY_MAINTENANCE",
    "OTHER",
  ]),
  providerName: z.string().trim().max(120).optional(),
  consumerReference: z.string().trim().max(120).optional(),
  expectedAmountInr: z.union([z.string(), z.number()]),
  frequency: z.enum(["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY", "ONE_TIME"]).default("MONTHLY"),
  nextDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format."),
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
    `SELECT ro.*, ro.expected_amount_minor::text, e.name AS envelope_name
     FROM recurring_obligations ro
     LEFT JOIN envelopes e ON e.id = ro.envelope_id
     WHERE ro.household_id = $1
     ORDER BY ro.next_due_date ASC`,
    [householdId],
  );
  return NextResponse.json({ obligations: res.rows });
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
    const parsed = createObligationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid obligation payload." },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const expectedMinor = parseMajorToMinor(input.expectedAmountInr);
    if (expectedMinor <= 0n) {
      return NextResponse.json({ error: "Expected amount must be positive." }, { status: 400 });
    }

    const obligation = await withTransaction(async (client) => {
      const ins = await client.query(
        `INSERT INTO recurring_obligations (
           household_id, envelope_id, title, obligation_type, provider_name,
           consumer_reference, expected_amount_minor, frequency, next_due_date, status, created_by
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'UPCOMING', $10)
         RETURNING *, expected_amount_minor::text`,
        [
          householdId,
          input.envelopeId || null,
          input.title,
          input.obligationType,
          input.providerName || null,
          input.consumerReference || null,
          expectedMinor.toString(),
          input.frequency,
          input.nextDueDate,
          auth.user.id,
        ],
      );

      await client.query(
        `INSERT INTO audit_logs (household_id, actor_user_id, action, entity_type, entity_id, metadata_json)
         VALUES ($1, $2, 'OBLIGATION_CREATED', 'RECURRING_OBLIGATION', $3, $4::jsonb)`,
        [householdId, auth.user.id, ins.rows[0].id, JSON.stringify({ title: input.title })],
      );
      return ins.rows[0];
    });

    return NextResponse.json({ obligation }, { status: 201 });
  } catch (err) {
    console.error("[api/households/obligations POST]", err);
    return NextResponse.json({ error: "Failed to create obligation." }, { status: 500 });
  }
}
