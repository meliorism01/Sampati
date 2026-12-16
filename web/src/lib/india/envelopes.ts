/**
 * Canonical 14 default purpose-based Indian NRI household envelopes.
 * Budgets and allocations are stored in integer paise (BIGINT).
 */

export interface DefaultIndiaEnvelope {
  slug: string;
  name: string;
  category: string;
  defaultMonthlyBudgetMinor: bigint;
  defaultAutoSplitBps: number;
  description: string;
}

export const DEFAULT_INDIA_ENVELOPES: readonly DefaultIndiaEnvelope[] = [
  {
    slug: "household-essentials",
    name: "Household Essentials",
    category: "Household Essentials",
    defaultMonthlyBudgetMinor: 1500000n, // ₹15,000
    defaultAutoSplitBps: 1500,
    description: "Daily domestic supplies, domestic help, and home upkeep.",
  },
  {
    slug: "groceries",
    name: "Groceries",
    category: "Groceries",
    defaultMonthlyBudgetMinor: 1800000n, // ₹18,000
    defaultAutoSplitBps: 2000,
    description: "Fresh produce, staples, dairy, kirana & supermarket orders.",
  },
  {
    slug: "education",
    name: "Education",
    category: "Education",
    defaultMonthlyBudgetMinor: 1500000n, // ₹15,000
    defaultAutoSplitBps: 1500,
    description: "School/college tuition, coaching, books, and exam fees.",
  },
  {
    slug: "healthcare",
    name: "Healthcare",
    category: "Healthcare",
    defaultMonthlyBudgetMinor: 1000000n, // ₹10,000
    defaultAutoSplitBps: 1000,
    description: "Doctor visits, diagnostics, pharmacy bills, and elder care.",
  },
  {
    slug: "rent-and-housing",
    name: "Rent and Housing",
    category: "Rent and Housing",
    defaultMonthlyBudgetMinor: 2500000n, // ₹25,000
    defaultAutoSplitBps: 1500,
    description: "Monthly house rent, society maintenance, and lease dues.",
  },
  {
    slug: "utilities",
    name: "Utilities",
    category: "Utilities",
    defaultMonthlyBudgetMinor: 600000n, // ₹6,000
    defaultAutoSplitBps: 500,
    description: "Electricity, piped gas / LPG, water, broadband, and mobile.",
  },
  {
    slug: "insurance",
    name: "Insurance",
    category: "Insurance",
    defaultMonthlyBudgetMinor: 500000n, // ₹5,000
    defaultAutoSplitBps: 500,
    description: "Health insurance, term life, and vehicle/home policies.",
  },
  {
    slug: "emis-and-loans",
    name: "EMIs and Loans",
    category: "EMIs and Loans",
    defaultMonthlyBudgetMinor: 1200000n, // ₹12,000
    defaultAutoSplitBps: 0,
    description: "Home loan, education loan, and household EMI schedules.",
  },
  {
    slug: "transportation",
    name: "Transportation",
    category: "Transportation",
    defaultMonthlyBudgetMinor: 400000n, // ₹4,000
    defaultAutoSplitBps: 0,
    description: "Fuel, metro/bus passes, cabs, and intercity travel.",
  },
  {
    slug: "emergency-fund",
    name: "Emergency Fund",
    category: "Emergency Fund",
    defaultMonthlyBudgetMinor: 1000000n, // ₹10,000
    defaultAutoSplitBps: 500,
    description: "Dedicated liquidity reserve for urgent family needs.",
  },
  {
    slug: "savings",
    name: "Savings",
    category: "Savings",
    defaultMonthlyBudgetMinor: 1500000n, // ₹15,000
    defaultAutoSplitBps: 1000,
    description: "Long-term family savings and recurring deposits.",
  },
  {
    slug: "personal-expenses",
    name: "Personal Expenses",
    category: "Personal Expenses",
    defaultMonthlyBudgetMinor: 500000n, // ₹5,000
    defaultAutoSplitBps: 0,
    description: "Clothing, personal care, family celebrations, and discretionary spend.",
  },
  {
    slug: "property-maintenance",
    name: "Property Maintenance",
    category: "Property Maintenance",
    defaultMonthlyBudgetMinor: 400000n, // ₹4,000
    defaultAutoSplitBps: 0,
    description: "Repairs, plumbing, electrical work, and annual property tax.",
  },
  {
    slug: "other",
    name: "Other Custom Categories",
    category: "Other",
    defaultMonthlyBudgetMinor: 300000n, // ₹3,000
    defaultAutoSplitBps: 0,
    description: "Miscellaneous and custom household allocations.",
  },
];

export const INDIA_ENVELOPE_CATEGORY_NAMES = DEFAULT_INDIA_ENVELOPES.map(
  (e) => e.category,
);

export function slugifyEnvelopeName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
