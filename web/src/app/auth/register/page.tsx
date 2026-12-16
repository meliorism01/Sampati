"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [primaryRole, setPrimaryRole] = useState<
    "NRI_SENDER" | "INDIAN_RECIPIENT" | "HOUSEHOLD_ADMIN" | "DEPENDANT"
  >("NRI_SENDER");
  const [countryCode, setCountryCode] = useState("US");
  const [residencyStatus, setResidencyStatus] = useState<
    "NRI" | "OCI" | "PIO" | "RESIDENT_INDIAN" | "OTHER"
  >("NRI");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          email,
          password,
          phoneNumber: phoneNumber.trim() || undefined,
          primaryRole,
          countryCode,
          residencyStatus,
          preferredCurrency: primaryRole === "NRI_SENDER" && countryCode === "US" ? "USD" : primaryRole === "NRI_SENDER" && countryCode === "AE" ? "AED" : "INR",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Registration failed.");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error while registering.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f6f7f5] text-[#111915] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg bg-white border border-[#dfe5df] rounded-2xl p-8 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <Link href="/" className="text-xl font-semibold tracking-tight text-[#0d3b2e]">
            Sobre <span className="text-xs font-normal text-[#56635c] ml-1">India NRI</span>
          </Link>
        </div>

        <h1 className="text-2xl font-semibold mb-1">Create your Sobre account</h1>
        <p className="text-sm text-[#56635c] mb-6">
          Onboard as an NRI sender abroad or a family recipient in India.
        </p>

        {error && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-3 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Full name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Priya Nair"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#cfd8d2] focus:outline-none focus:border-[#0d5c46]"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Phone (E.164 optional)</label>
              <input
                type="text"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+919820112233"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#cfd8d2] focus:outline-none focus:border-[#0d5c46]"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Email address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="priya@example.com"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#cfd8d2] focus:outline-none focus:border-[#0d5c46]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Password (min 8 characters)</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Strong password"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#cfd8d2] focus:outline-none focus:border-[#0d5c46]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Role</label>
              <select
                value={primaryRole}
                onChange={(e) => setPrimaryRole(e.target.value as typeof primaryRole)}
                className="w-full px-2.5 py-2 text-sm rounded-lg border border-[#cfd8d2] bg-white"
              >
                <option value="NRI_SENDER">NRI Sender</option>
                <option value="INDIAN_RECIPIENT">Indian Recipient</option>
                <option value="HOUSEHOLD_ADMIN">Household Admin</option>
                <option value="DEPENDANT">Dependant</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Country</label>
              <select
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="w-full px-2.5 py-2 text-sm rounded-lg border border-[#cfd8d2] bg-white"
              >
                <option value="US">United States (USD)</option>
                <option value="AE">UAE (AED)</option>
                <option value="IN">India (INR)</option>
                <option value="GB">United Kingdom</option>
                <option value="CA">Canada</option>
                <option value="AU">Australia</option>
                <option value="SG">Singapore</option>
                <option value="SA">Saudi Arabia</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status</label>
              <select
                value={residencyStatus}
                onChange={(e) => setResidencyStatus(e.target.value as typeof residencyStatus)}
                className="w-full px-2.5 py-2 text-sm rounded-lg border border-[#cfd8d2] bg-white"
              >
                <option value="NRI">NRI</option>
                <option value="OCI">OCI</option>
                <option value="PIO">PIO</option>
                <option value="RESIDENT_INDIAN">Resident Indian</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 bg-[#0d5c46] hover:bg-[#094736] text-white font-medium py-2.5 px-4 rounded-lg text-sm transition disabled:opacity-60"
          >
            {loading ? "Creating account..." : "Create account"}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#56635c]">
          Already have an account?{" "}
          <Link href="/auth/login" className="text-[#0d5c46] font-medium hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
