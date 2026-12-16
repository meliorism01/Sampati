import { NextResponse } from "next/server";
import {
  clearSessionCookie,
  revokeSessionToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";

export async function POST(request: Request) {
  const cookieHeader = request.headers.get("cookie") || "";
  for (const part of cookieHeader.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === SESSION_COOKIE_NAME) {
      const token = decodeURIComponent(rest.join("="));
      if (token) await revokeSessionToken(token);
      break;
    }
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
