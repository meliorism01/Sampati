/**
 * Indian banking directory and validation utilities (IFSC, UPI VPA, phone numbers).
 * Provider-independent: does not hardcode a single remittance partner or bank.
 */

export const INDIAN_BANKS = [
  { code: "HDFC", name: "HDFC Bank", ifscPrefix: "HDFC" },
  { code: "ICICI", name: "ICICI Bank", ifscPrefix: "ICIC" },
  { code: "SBI", name: "State Bank of India", ifscPrefix: "SBIN" },
  { code: "AXIS", name: "Axis Bank", ifscPrefix: "UTIB" },
  { code: "KOTAK", name: "Kotak Mahindra Bank", ifscPrefix: "KKBK" },
  { code: "BOB", name: "Bank of Baroda", ifscPrefix: "BARB" },
  { code: "PNB", name: "Punjab National Bank", ifscPrefix: "PUNB" },
  { code: "INDUSIND", name: "IndusInd Bank", ifscPrefix: "INDB" },
  { code: "IDFC", name: "IDFC FIRST Bank", ifscPrefix: "IDFB" },
  { code: "YES", name: "YES Bank", ifscPrefix: "YESB" },
  { code: "CANARA", name: "Canara Bank", ifscPrefix: "CNRB" },
  { code: "FEDERAL", name: "Federal Bank", ifscPrefix: "FDRL" },
] as const;

export const BANKS = INDIAN_BANKS;
export type BankCode = (typeof BANKS)[number]["code"];

export function bankName(code: string): string {
  return BANKS.find((b) => b.code === code)?.name ?? code;
}

/** Standard RBI IFSC format: 4 uppercase letters + '0' + 6 alphanumeric characters. */
export function isValidIfsc(ifsc: string): boolean {
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc.trim().toUpperCase());
}

/** Basic UPI VPA format check: local@handle (no spaces, valid handle chars). */
export function isValidUpiVpa(vpa: string): boolean {
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/.test(vpa.trim());
}

/** Indian +91 10-digit mobile check or international E.164 check. */
export function isValidPhoneNumber(phone: string): boolean {
  const cleaned = phone.replace(/[\s-]/g, "");
  if (/^\+91[6-9]\d{9}$/.test(cleaned)) return true;
  return /^\+[1-9]\d{7,14}$/.test(cleaned);
}

/** Mask an account number keeping only the last 4 digits visible. */
export function maskAccountNumber(accountNumber: string): string {
  const digits = accountNumber.replace(/\s+/g, "");
  if (digits.length <= 4) return `XXXX${digits}`;
  return `${"X".repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}
