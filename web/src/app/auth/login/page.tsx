"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Lock, Mail, ShieldCheck } from "lucide-react";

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
    <main className="min-h-screen bg-[#f6f7f5] text-[#111915] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-white border border-[#dfe5df] rounded-2xl p-8 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <Link href="/" className="text-xl font-semibold tracking-tight text-[#0d3b2e]">
            Sobre <span className="text-xs font-normal text-[#56635c] ml-1">India NRI</span>
          </Link>
          <span className="inline-flex items-center gap-1 text-xs font-medium bg-[#eaf4ef] text-[#0d5c46] px-2.5 py-1 rounded-full">
            <ShieldCheck className="w-3.5 h-3.5" /> Local Postgres Auth
          </span>
        </div>

        <h1 className="text-2xl font-semibold mb-1">Sign in to your household</h1>
        <p className="text-sm text-[#56635c] mb-6">
          Access your NRI remittance dashboard, INR envelopes, and family expense ledger.
        </p>

        <div className="mb-6 rounded-xl bg-[#f4f7f5] border border-[#dce4de] p-3.5">
          <p className="text-xs font-medium text-[#2c3a33] mb-2">
            Seeded Local Demo Accounts (Password: <code className="font-mono">SobreDemo@2026</code>)
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => fillDemo("arjun.sharma@sobre.in")}
              className="text-left text-xs px-3 py-2 rounded-lg bg-white border border-[#d4ddd6] hover:border-[#0d5c46] transition"
            >
              <div className="font-semibold text-[#0d3b2e]">Arjun Sharma</div>
              <div className="text-[#56635c]">NRI Sender (US)</div>
            </button>
            <button
              type="button"
              onClick={() => fillDemo("meera.sharma@sobre.in")}
              className="text-left text-xs px-3 py-2 rounded-lg bg-white border border-[#d4ddd6] hover:border-[#0d5c46] transition"
            >
              <div className="font-semibold text-[#0d3b2e]">Meera Sharma</div>
              <div className="text-[#56635c]">Recipient (Bengaluru)</div>
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-3 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="email">
              Email address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#6d7b73] absolute left-3 top-3" />
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="arjun.sharma@sobre.in"
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-[#cfd8d2] focus:outline-none focus:border-[#0d5c46]"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="password">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#6d7b73] absolute left-3 top-3" />
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-[#cfd8d2] focus:outline-none focus:border-[#0d5c46]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 bg-[#0d5c46] hover:bg-[#094736] text-white font-medium py-2.5 px-4 rounded-lg text-sm transition disabled:opacity-60"
          >
            {loading ? "Signing in..." : "Sign in"}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#56635c]">
          New to Sobre India?{" "}
          <Link href="/auth/register" className="text-[#0d5c46] font-medium hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </main>
  );
}
