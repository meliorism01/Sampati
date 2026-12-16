/**
 * Exact integer minor-unit monetary arithmetic (paise for INR, cents for USD, fils for AED).
 * Never uses IEEE-754 floating-point arithmetic for balances, allocations, fees, or FX conversion.
 */

export type SupportedCurrency = "INR" | "USD" | "AED";

const CURRENCY_SYMBOLS: Record<SupportedCurrency, string> = {
  INR: "₹",
  USD: "$",
  AED: "AED ",
};

/** Parse a decimal string (e.g. "15000.50" or "1,25,000") into exact minor units (BigInt). */
export function parseMajorToMinor(input: string | number): bigint {
  const raw =
    typeof input === "number"
      ? input.toFixed(2)
      : input.replace(/[₹$,\s]/g, "").trim();

  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error(`Invalid monetary amount: "${input}"`);
  }

  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [whole, frac = ""] = unsigned.split(".");
  const paddedFrac = (frac + "00").slice(0, 2);
  const minor = BigInt(whole) * 100n + BigInt(paddedFrac);
  return negative ? -minor : minor;
}

/** Convert minor units (BigInt | string | number) safely to BigInt. */
export function toMinorBigInt(value: bigint | string | number): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new Error(`Unsafe integer minor unit: ${value}`);
    }
    return BigInt(value);
  }
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    throw new Error(`Invalid minor-unit integer string: "${value}"`);
  }
  return BigInt(trimmed);
}

/** Format minor units into Indian numbering format (e.g. 12500050n -> "₹1,25,000.50"). */
export function formatINR(paise: bigint | string | number): string {
  return formatCurrency(paise, "INR");
}

/** Format minor units in the specified currency using exact integer division/remainder. */
export function formatCurrency(
  minorInput: bigint | string | number,
  currency: SupportedCurrency = "INR",
): string {
  const minor = toMinorBigInt(minorInput);
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, "0");

  const wholeStr = whole.toString();
  const formattedWhole =
    currency === "INR" ? formatIndianGrouping(wholeStr) : formatWesternGrouping(wholeStr);

  const prefix = CURRENCY_SYMBOLS[currency];
  return `${negative ? "-" : ""}${prefix}${formattedWhole}.${frac}`;
}

/** Format integer string using Indian 3,2,2,... digit grouping (1234567 -> "12,34,567"). */
export function formatIndianGrouping(digits: string): string {
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${groupedRest},${lastThree}`;
}

function formatWesternGrouping(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Convert source minor units to INR paise using an integer-scaled FX rate (6 decimal places, scale = 1_000_000n).
 * Example: rate = "85.400000" -> scaledRate = 85_400_000n.
 * Result = (sendMinusFeeMinor * scaledRate) / 1_000_000n (truncated to nearest lower paise).
 */
export function convertWithExactRate(
  netSendMinor: bigint,
  rateDecimalStr: string,
): bigint {
  const trimmed = rateDecimalStr.trim();
  if (!/^\d+(\.\d{1,6})?$/.test(trimmed)) {
    throw new Error(`Invalid FX rate string: "${rateDecimalStr}"`);
  }
  const [whole, frac = ""] = trimmed.split(".");
  const scaledRate = BigInt(whole) * 1_000_000n + BigInt((frac + "000000").slice(0, 6));
  return (netSendMinor * scaledRate) / 1_000_000n;
}

/** Format an ISO timestamp or Date in Indian date/time conventions (IST, DD/MM/YYYY). */
export function formatIndianDate(input: string | Date): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return String(input);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function formatIndianDateTime(input: string | Date): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return String(input);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}
