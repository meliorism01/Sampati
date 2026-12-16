import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { query } from "@/lib/db/pool";

export const SESSION_COOKIE_NAME = "sobre_session";
const SESSION_TTL_DAYS = 7;

export type PrimaryRole =
  | "NRI_SENDER"
  | "INDIAN_RECIPIENT"
  | "HOUSEHOLD_ADMIN"
  | "DEPENDANT";

export interface AuthenticatedUser {
  id: string;
  email: string;
  primaryRole: PrimaryRole;
  fullName: string;
  countryCode: string;
  residencyStatus: string;
  preferredCurrency: string;
}

export function hashSessionToken(rawToken: string): string {
  const secret = process.env.SESSION_SECRET || "sobre-local-dev-secret";
  return crypto
    .createHmac("sha256", secret)
    .update(rawToken)
    .digest("hex");
}

export async function createSession(
  client: PoolClient,
  userId: string,
  meta?: { userAgent?: string | null; ipAddress?: string | null },
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await client.query(
    `INSERT INTO sessions (user_id, token_hash, expires_at, user_agent, ip_address)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, tokenHash, expiresAt.toISOString(), meta?.userAgent ?? null, meta?.ipAddress ?? null],
  );

  return { rawToken, expiresAt };
}

export function attachSessionCookie(
  response: NextResponse,
  rawToken: string,
  expiresAt: Date,
): void {
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    secure: process.env.NODE_ENV === "production",
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getSessionUserFromRequest(
  request?: Request,
): Promise<AuthenticatedUser | null> {
  let rawToken: string | undefined;

  if (request) {
    const cookieHeader = request.headers.get("cookie") || "";
    for (const part of cookieHeader.split(";")) {
      const [k, ...rest] = part.trim().split("=");
      if (k === SESSION_COOKIE_NAME) {
        rawToken = decodeURIComponent(rest.join("="));
        break;
      }
    }
  } else {
    const store = await cookies();
    rawToken = store.get(SESSION_COOKIE_NAME)?.value;
  }

  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const res = await query<{
    id: string;
    email: string;
    primary_role: PrimaryRole;
    full_name: string;
    country_code: string;
    residency_status: string;
    preferred_currency: string;
  }>(
    `SELECT u.id, u.email, u.primary_role, p.full_name, p.country_code, p.residency_status, p.preferred_currency
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     JOIN user_profiles p ON p.user_id = u.id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > NOW()
       AND u.is_active = TRUE
     LIMIT 1`,
    [tokenHash],
  );

  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  return {
    id: row.id,
    email: row.email,
    primaryRole: row.primary_role,
    fullName: row.full_name,
    countryCode: row.country_code,
    residencyStatus: row.residency_status,
    preferredCurrency: row.preferred_currency,
  };
}

export async function revokeSessionToken(rawToken: string): Promise<void> {
  const tokenHash = hashSessionToken(rawToken);
  await query("UPDATE sessions SET revoked_at = NOW() WHERE token_hash = $1", [
    tokenHash,
  ]);
}
