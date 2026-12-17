"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Lock, Mail, ShieldCheck } from "lucide-react";
import { SiteHeader } from "@/components/sobre/SiteHeader";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed.");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(roleEmail: string) {
    setEmail(roleEmail);
    setPassword("SobreDemo@2026");
    setError(null);
  }

  return (
    <div className="sobre-app">
      <SiteHeader
        variant="landing"
        right={
          <Link href="/auth/register" className="sobre-btn-nav sobre-btn-nav-soft">
            Create account
          </Link>
        }
      />

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div
          className="sobre-card-flat w-full max-w-md"
          style={{ padding: "32px 28px", borderRadius: 16, boxShadow: "var(--sobre-shadow-sm)" }}
        >
          <div className="flex items-center justify-between gap-2 mb-4">
            <span className="sobre-label" style={{ color: "var(--sobre-accent)" }}>
              Sampati • Bringing Family Wealth Together
            </span>
            <span
              className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full"
              style={{
                background: "var(--sobre-accent-soft)",
                color: "var(--sobre-accent)",
              }}
            >
              <ShieldCheck className="w-3.5 h-3.5" /> PostgreSQL Auth
            </span>
          </div>

          <h1
            className="font-serif"
            style={{ fontSize: 28, lineHeight: 1.15, marginBottom: 8 }}
          >
            Sign in to Sampati
          </h1>
          <p style={{ fontSize: 14, color: "var(--sobre-text-2)", marginBottom: 22 }}>
            Access your NRI remittance dashboard, 14 INR envelopes, and shared household ledger.
          </p>

          <div
            className="mb-6 rounded-xl p-3.5"
            style={{
              background: "var(--sobre-surface-alt)",
              border: "1px solid var(--sobre-border)",
            }}
          >
            <p
              className="text-xs font-semibold mb-2"
              style={{ color: "var(--sobre-text-2)" }}
            >
              Seeded Local Demo Accounts (Password: <code className="tabular">SobreDemo@2026</code>)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fillDemo("arjun.sharma@sobre.in")}
                className="text-left text-xs px-3 py-2 rounded-lg transition"
                style={{
                  background: "var(--sobre-surface)",
                  border: "1px solid var(--sobre-border)",
                }}
              >
                <div className="font-semibold" style={{ color: "var(--sobre-accent)" }}>
                  Arjun Sharma
                </div>
                <div style={{ color: "var(--sobre-text-2)" }}>NRI Sender (US)</div>
              </button>
              <button
                type="button"
                onClick={() => fillDemo("meera.sharma@sobre.in")}
                className="text-left text-xs px-3 py-2 rounded-lg transition"
                style={{
                  background: "var(--sobre-surface)",
                  border: "1px solid var(--sobre-border)",
                }}
              >
                <div className="font-semibold" style={{ color: "var(--sobre-accent)" }}>
                  Meera Sharma
                </div>
                <div style={{ color: "var(--sobre-text-2)" }}>Recipient (Bengaluru)</div>
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg px-3 py-2.5 text-sm"
              style={{
                background: "var(--sobre-danger-soft, #fdecec)",
                border: "1px solid var(--sobre-danger)",
                color: "var(--sobre-danger)",
              }}
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1.5" htmlFor="email">
                Email address
              </label>
              <div className="relative">
                <Mail
                  className="w-4 h-4 absolute left-3 top-3"
                  style={{ color: "var(--sobre-text-3)" }}
                />
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="arjun.sharma@sobre.in"
                  className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg"
                  style={{
                    border: "1px solid var(--sobre-border-strong)",
                    background: "var(--sobre-surface)",
                  }}
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1.5" htmlFor="password">
                Password
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 absolute left-3 top-3"
                  style={{ color: "var(--sobre-text-3)" }}
                />
                <input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg"
                  style={{
                    border: "1px solid var(--sobre-border-strong)",
                    background: "var(--sobre-surface)",
                  }}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="sobre-btn sobre-btn-primary w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium"
              style={{ borderRadius: "var(--r-btn)" }}
            >
              {loading ? "Signing in..." : "Sign in"}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <p className="mt-6 text-center text-sm" style={{ color: "var(--sobre-text-2)" }}>
            New to Sampati?{" "}
            <Link
              href="/auth/register"
              style={{ color: "var(--sobre-accent)", fontWeight: 600 }}
            >
              Create an account
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
