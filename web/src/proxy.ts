import { type NextRequest, NextResponse } from "next/server";

/**
 * Request proxy (Next.js 16 convention).
 * Local PostgreSQL sessions (`sobre_session`) are verified server-side in API routes
 * and Server Components without relying on hosted Supabase infrastructure.
 */
export async function proxy(request: NextRequest) {
  void request;
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
