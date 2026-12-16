import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { withTransaction } from "@/lib/db/pool";
import { attachSessionCookie, createSession } from "@/lib/auth/session";

const registerSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(2).max(120),
  primaryRole: z
    .enum(["NRI_SENDER", "INDIAN_RECIPIENT", "HOUSEHOLD_ADMIN", "DEPENDANT"])
    .default("NRI_SENDER"),
  phoneNumber: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{7,14}$/, "Use E.164 format, e.g. +919820112233 or +14155550142")
    .optional()
    .or(z.literal("")),
  countryCode: z.string().trim().length(2).toUpperCase().default("US"),
  residencyStatus: z
    .enum(["NRI", "OCI", "PIO", "RESIDENT_INDIAN", "OTHER"])
    .default("NRI"),
  preferredCurrency: z.enum(["INR", "USD", "AED"]).default("INR"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid registration payload." },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const normalizedEmail = input.email.toLowerCase();
    const passwordHash = await bcrypt.hash(input.password, 10);

    const result = await withTransaction(async (client) => {
      const exists = await client.query(
        "SELECT id FROM users WHERE email = $1",
        [normalizedEmail],
      );
      if (exists.rows.length > 0) {
        return { conflict: true as const };
      }

      const userRes = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, primary_role)
         VALUES ($1, $2, $3) RETURNING id`,
        [normalizedEmail, passwordHash, input.primaryRole],
      );
      const userId = userRes.rows[0].id;

      await client.query(
        `INSERT INTO user_profiles (
           user_id, full_name, phone_number, country_code, residency_status, preferred_currency
         ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          userId,
          input.fullName,
          input.phoneNumber || null,
          input.countryCode,
          input.residencyStatus,
          input.preferredCurrency,
        ],
      );

      await client.query(
        `INSERT INTO auth_identities (user_id, provider, provider_subject)
         VALUES ($1, 'LOCAL_PASSWORD', $2)`,
        [userId, normalizedEmail],
      );

      await client.query(
        `INSERT INTO compliance_records (
           user_id, kyc_status, aml_status, sanctions_status, is_simulated, reviewer_notes
         ) VALUES ($1, 'UNVERIFIED', 'SIMULATED_CLEAR', 'SIMULATED_CLEAR', TRUE, 'Registered locally; sandbox KYC pending')`,
        [userId],
      );

      await client.query(
        `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata_json)
         VALUES ($1, 'USER_REGISTERED', 'USER', $2, $3::jsonb)`,
        [userId, userId, JSON.stringify({ role: input.primaryRole, country: input.countryCode })],
      );

      const session = await createSession(client, userId, {
        userAgent: request.headers.get("user-agent"),
      });

      return {
        conflict: false as const,
        userId,
        session,
      };
    });

    if (result.conflict) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 },
      );
    }

    const res = NextResponse.json(
      {
        user: {
          id: result.userId,
          email: normalizedEmail,
          fullName: input.fullName,
          primaryRole: input.primaryRole,
          countryCode: input.countryCode,
          residencyStatus: input.residencyStatus,
          preferredCurrency: input.preferredCurrency,
        },
      },
      { status: 201 },
    );
    attachSessionCookie(res, result.session.rawToken, result.session.expiresAt);
    return res;
  } catch (err) {
    console.error("[api/auth/register]", err);
    return NextResponse.json(
      { error: "Registration failed." },
      { status: 500 },
    );
  }
}
