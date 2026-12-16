import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { withTransaction } from "@/lib/db/pool";
import { attachSessionCookie, createSession } from "@/lib/auth/session";

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Valid email and password are required." },
        { status: 400 },
      );
    }

    const normalizedEmail = parsed.data.email.toLowerCase();

    const result = await withTransaction(async (client) => {
      const userRes = await client.query<{
        id: string;
        email: string;
        password_hash: string;
        primary_role: string;
        is_active: boolean;
        full_name: string;
        country_code: string;
        residency_status: string;
        preferred_currency: string;
      }>(
        `SELECT u.id, u.email, u.password_hash, u.primary_role, u.is_active,
                p.full_name, p.country_code, p.residency_status, p.preferred_currency
         FROM users u
         JOIN user_profiles p ON p.user_id = u.id
         WHERE u.email = $1
         LIMIT 1`,
        [normalizedEmail],
      );

      if (userRes.rows.length === 0) {
        return null;
      }

      const row = userRes.rows[0];
      if (!row.is_active) {
        return { inactive: true as const };
      }

      const valid = await bcrypt.compare(parsed.data.password, row.password_hash);
      if (!valid) {
        return null;
      }

      const session = await createSession(client, row.id, {
        userAgent: request.headers.get("user-agent"),
      });

      await client.query(
        `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id)
         VALUES ($1, 'USER_LOGIN', 'USER', $2)`,
        [row.id, row.id],
      );

      return {
        inactive: false as const,
        user: {
          id: row.id,
          email: row.email,
          primaryRole: row.primary_role,
          fullName: row.full_name,
          countryCode: row.country_code,
          residencyStatus: row.residency_status,
          preferredCurrency: row.preferred_currency,
        },
        session,
      };
    });

    if (!result) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 },
      );
    }
    if (result.inactive) {
      return NextResponse.json(
        { error: "Account is deactivated." },
        { status: 403 },
      );
    }

    const res = NextResponse.json({ user: result.user });
    attachSessionCookie(res, result.session.rawToken, result.session.expiresAt);
    return res;
  } catch (err) {
    console.error("[api/auth/login]", err);
    return NextResponse.json({ error: "Login failed." }, { status: 500 });
  }
}
