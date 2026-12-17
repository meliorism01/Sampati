import crypto from "node:crypto";
import { convertWithExactRate } from "@/lib/money";
import { isValidIfsc, isValidUpiVpa } from "@/lib/banks";
import type {
  BeneficiaryValidationInput,
  CorridorConfig,
  FundingMethod,
  PayoutMethod,
  ProviderQuote,
  ProviderTransferResult,
  QuoteRequest,
  RemittanceProvider,
  RemittanceState,
  WebhookParseResult,
} from "@/lib/remittance/provider";

const CORRIDORS: CorridorConfig[] = [
  {
    corridor: "US_IN",
    sourceCountry: "US",
    sourceCountryName: "United States",
    destinationCountry: "IN",
    sourceCurrency: "USD",
    destinationCurrency: "INR",
    status: "SANDBOX_ACTIVE",
    fundingMethods: ["ACH", "WIRE", "DEBIT_CARD"],
    payoutMethods: ["IMPS", "NEFT", "BANK_TRANSFER", "UPI"],
    indicativeRate: "85.400000",
    estimatedSettlement: "Sandbox instant / Production T+1 ACH",
    providerNotes: "SANDBOX SIMULATION ADAPTER. Production requires licensed US MSB / Wise / Remitly / Ripple Payments partner.",
  },
  {
    corridor: "AE_IN",
    sourceCountry: "AE",
    sourceCountryName: "United Arab Emirates",
    destinationCountry: "IN",
    sourceCurrency: "AED",
    destinationCurrency: "INR",
    status: "SANDBOX_ACTIVE",
    fundingMethods: ["UAE_BANK_TRANSFER", "DEBIT_CARD"],
    payoutMethods: ["IMPS", "NEFT", "BANK_TRANSFER", "UPI"],
    indicativeRate: "23.250000",
    estimatedSettlement: "Sandbox instant / Production same-day UAE FTS",
    providerNotes: "SANDBOX SIMULATION ADAPTER. Production requires CBUAE-licensed exchange house / ADCB / Wise / LuLu Exchange API.",
  },
  {
    corridor: "GB_IN",
    sourceCountry: "GB",
    sourceCountryName: "United Kingdom",
    destinationCountry: "IN",
    sourceCurrency: "GBP",
    destinationCurrency: "INR",
    status: "PLANNED_CONFIGURABLE",
    fundingMethods: ["LOCAL_BANK_TRANSFER", "DEBIT_CARD"],
    payoutMethods: ["IMPS", "NEFT", "UPI"],
    indicativeRate: "108.150000",
    estimatedSettlement: "Planned corridor (UK Faster Payments -> IMPS/UPI)",
    providerNotes: "Architecture ready; provider adapter not yet provisioned.",
  },
  {
    corridor: "CA_IN",
    sourceCountry: "CA",
    sourceCountryName: "Canada",
    destinationCountry: "IN",
    sourceCurrency: "CAD",
    destinationCurrency: "INR",
    status: "PLANNED_CONFIGURABLE",
    fundingMethods: ["LOCAL_BANK_TRANSFER", "DEBIT_CARD"],
    payoutMethods: ["IMPS", "NEFT"],
    indicativeRate: "61.200000",
    estimatedSettlement: "Planned corridor (Interac/EFT -> IMPS)",
    providerNotes: "Architecture ready; provider adapter not yet provisioned.",
  },
  {
    corridor: "AU_IN",
    sourceCountry: "AU",
    sourceCountryName: "Australia",
    destinationCountry: "IN",
    sourceCurrency: "AUD",
    destinationCurrency: "INR",
    status: "PLANNED_CONFIGURABLE",
    fundingMethods: ["LOCAL_BANK_TRANSFER", "DEBIT_CARD"],
    payoutMethods: ["IMPS", "NEFT"],
    indicativeRate: "54.900000",
    estimatedSettlement: "Planned corridor (NPP/PayID -> IMPS)",
    providerNotes: "Architecture ready; provider adapter not yet provisioned.",
  },
  {
    corridor: "SG_IN",
    sourceCountry: "SG",
    sourceCountryName: "Singapore",
    destinationCountry: "IN",
    sourceCurrency: "SGD",
    destinationCurrency: "INR",
    status: "PLANNED_CONFIGURABLE",
    fundingMethods: ["LOCAL_BANK_TRANSFER"],
    payoutMethods: ["UPI", "IMPS"],
    indicativeRate: "63.800000",
    estimatedSettlement: "Planned corridor (FAST/PayNow -> UPI)",
    providerNotes: "Architecture ready; provider adapter not yet provisioned.",
  },
  {
    corridor: "SA_IN",
    sourceCountry: "SA",
    sourceCountryName: "Saudi Arabia",
    destinationCountry: "IN",
    sourceCurrency: "SAR",
    destinationCurrency: "INR",
    status: "PLANNED_CONFIGURABLE",
    fundingMethods: ["LOCAL_BANK_TRANSFER"],
    payoutMethods: ["IMPS", "NEFT"],
    indicativeRate: "22.750000",
    estimatedSettlement: "Planned corridor (SARIE -> IMPS)",
    providerNotes: "Architecture ready; provider adapter not yet provisioned.",
  },
];

function computeSandboxFeeMinor(
  corridor: "US_IN" | "AE_IN",
  sendAmountMinor: bigint,
  fundingMethod: FundingMethod,
  payoutMethod: PayoutMethod,
): { transferFeeMinor: bigint; additionalChargesMinor: bigint } {
  // Fee schedule in source minor units (USD cents or AED fils)
  let baseFee = corridor === "US_IN" ? 499n : 1500n; // $4.99 ACH or AED 15.00
  if (fundingMethod === "WIRE") baseFee = 1500n; // $15.00
  if (fundingMethod === "DEBIT_CARD") {
    // 1.25% card processing surcharge + base
    baseFee += (sendAmountMinor * 125n) / 10000n;
  }
  const payoutSurcharge = payoutMethod === "UPI" ? 0n : 0n;
  return {
    transferFeeMinor: baseFee,
    additionalChargesMinor: payoutSurcharge,
  };
}

export class SandboxIndiaRemittanceProvider implements RemittanceProvider {
  readonly providerCode = "sandbox-remit-in";
  readonly displayName = "Sampati Sandbox Remittance Adapter (SIMULATED)";
  readonly isSandbox = true;

  getSupportedCurrencies(): string[] {
    return ["USD", "AED", "INR"];
  }

  getSupportedCorridors(): CorridorConfig[] {
    return CORRIDORS;
  }

  async getQuote(req: QuoteRequest): Promise<ProviderQuote> {
    const corridorCfg = CORRIDORS.find((c) => c.corridor === req.corridor);
    if (!corridorCfg || corridorCfg.status !== "SANDBOX_ACTIVE") {
      throw new Error(`Corridor ${req.corridor} is not active in sandbox.`);
    }
    if (!corridorCfg.fundingMethods.includes(req.fundingMethod)) {
      throw new Error(
        `Funding method ${req.fundingMethod} is not supported on ${req.corridor}.`,
      );
    }
    if (!corridorCfg.payoutMethods.includes(req.payoutMethod)) {
      throw new Error(
        `Payout method ${req.payoutMethod} is not supported on ${req.corridor}.`,
      );
    }

    const { transferFeeMinor, additionalChargesMinor } = computeSandboxFeeMinor(
      req.corridor,
      req.sendAmountMinor,
      req.fundingMethod,
      req.payoutMethod,
    );

    const netSendMinor =
      req.sendAmountMinor - transferFeeMinor - additionalChargesMinor;
    if (netSendMinor <= 0n) {
      throw new Error(
        "Sending amount must exceed transfer fees and charges.",
      );
    }

    const recipientAmountMinor = convertWithExactRate(
      netSendMinor,
      corridorCfg.indicativeRate,
    );

    return {
      providerCode: this.providerCode,
      providerQuoteRef: `SBX-Q-${req.corridor}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
      sourceCountry: corridorCfg.sourceCountry,
      destinationCountry: "IN",
      sourceCurrency: corridorCfg.sourceCurrency as "USD" | "AED",
      destinationCurrency: "INR",
      sendAmountMinor: req.sendAmountMinor,
      transferFeeMinor,
      additionalChargesMinor,
      exchangeRate: corridorCfg.indicativeRate,
      rateType: "EXECUTABLE",
      recipientAmountMinor,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      isSandbox: true,
    };
  }

  async validateBeneficiary(
    input: BeneficiaryValidationInput,
  ): Promise<{ valid: boolean; reason?: string }> {
    if (!input.fullName || input.fullName.trim().length < 2) {
      return { valid: false, reason: "Beneficiary full name is required." };
    }
    if (!isValidIfsc(input.ifscCode)) {
      return { valid: false, reason: "Invalid Indian IFSC code format." };
    }
    if (input.upiVpa && !isValidUpiVpa(input.upiVpa)) {
      return { valid: false, reason: "Invalid UPI VPA format." };
    }
    return { valid: true };
  }

  async createTransfer(args: {
    quote: ProviderQuote;
    beneficiary: BeneficiaryValidationInput;
    femaPurposeCode: string;
    idempotencyKey: string;
  }): Promise<ProviderTransferResult> {
    const suffix = crypto
      .createHash("sha256")
      .update(args.idempotencyKey)
      .digest("hex")
      .slice(0, 8)
      .toUpperCase();
    return {
      providerTransferRef: `SBX-TX-${suffix}`,
      status: "TRANSFER_INITIATED",
      railReference: `SBX-RAIL-${suffix}`,
      isSandbox: true,
    };
  }

  async getTransferStatus(
    providerTransferRef: string,
  ): Promise<{ status: RemittanceState }> {
    void providerTransferRef;
    return { status: "PROCESSING" };
  }

  async cancelTransfer(
    providerTransferRef: string,
  ): Promise<{ cancelled: boolean; status: RemittanceState }> {
    void providerTransferRef;
    return { cancelled: true, status: "CANCELLED" };
  }

  async processWebhook(payload: unknown): Promise<WebhookParseResult> {
    if (!payload || typeof payload !== "object") {
      throw new Error("Invalid webhook payload.");
    }
    const p = payload as Record<string, unknown>;
    const providerEventId = String(p.eventId || "");
    const providerTransferRef = String(p.providerTransferRef || "");
    const targetState = String(p.status || "") as RemittanceState;
    if (!providerEventId || !providerTransferRef || !targetState) {
      throw new Error(
        "Webhook payload must include eventId, providerTransferRef, and status.",
      );
    }
    return {
      providerEventId,
      providerTransferRef,
      targetState,
      railReference: p.railReference ? String(p.railReference) : undefined,
      failureReason: p.failureReason ? String(p.failureReason) : undefined,
    };
  }

  async reconcileTransfer(
    providerTransferRef: string,
  ): Promise<{ reconciled: boolean; status: RemittanceState }> {
    void providerTransferRef;
    return { reconciled: true, status: "COMPLETED" };
  }
}

export const defaultRemittanceProvider: RemittanceProvider =
  new SandboxIndiaRemittanceProvider();
