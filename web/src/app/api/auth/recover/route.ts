import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db/pool";

const recoverSchema = z.object({
  email: z.string().trim().email(),
});

/**
 * Local account recovery workflow. Generates a short-lived recovery audit record
 * without exposing whether an account exists, and without weakening production password rules.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = recoverSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Valid email required." }, { status: 400 });
    }

    const email = parsed.data.email.toLowerCase();
    await withTransaction(async (client) => {
      const res = await client.query<{ id: string }>(
        "SELECT id FROM users WHERE email = $1 LIMIT 1",
        [email],
      );
      if (res.rows.length > 0) {
        const userId = res.rows[0].id;
        const recoveryRef = crypto.randomBytes(12).toString("hex");
        await client.query(
          `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata_json)
           VALUES ($1, 'RECOVERY_REQUESTED', 'USER', $2, $3::jsonb)`,
          [userId, userId, JSON.stringify({ recoveryRef, mode: "LOCAL_SANDBOX" })],
        );
      }
    });

    return NextResponse.json({
      ok: true,
      message:
        "If an account exists for that email, a local recovery request has been logged for administrator review.",
    });
  } catch (err) {
    console.error("[api/auth/recover]", err);
    return NextResponse.json({ error: "Recovery request failed." }, { status: 500 });
  }
}
