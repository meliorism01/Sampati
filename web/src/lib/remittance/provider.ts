export type CorridorCode =
  | "US_IN"
  | "AE_IN"
  | "GB_IN"
  | "CA_IN"
  | "AU_IN"
  | "SG_IN"
  | "SA_IN";

export type FundingMethod =
  | "ACH"
  | "WIRE"
  | "DEBIT_CARD"
  | "UAE_BANK_TRANSFER"
  | "LOCAL_BANK_TRANSFER";

export type PayoutMethod = "IMPS" | "NEFT" | "BANK_TRANSFER" | "UPI";

export type RemittanceState =
  | "DRAFT"
  | "QUOTE_REQUESTED"
  | "QUOTED"
  | "COMPLIANCE_PENDING"
  | "COMPLIANCE_APPROVED"
  | "TRANSFER_INITIATED"
  | "PROCESSING"
  | "SETTLEMENT_PENDING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED"
  | "REFUNDED";

export interface CorridorConfig {
  corridor: CorridorCode;
  sourceCountry: string;
  sourceCountryName: string;
  destinationCountry: "IN";
  sourceCurrency: string;
  destinationCurrency: "INR";
  status: "SANDBOX_ACTIVE" | "PLANNED_CONFIGURABLE";
  fundingMethods: FundingMethod[];
  payoutMethods: PayoutMethod[];
  indicativeRate: string;
  estimatedSettlement: string;
  providerNotes: string;
}

export interface QuoteRequest {
  corridor: "US_IN" | "AE_IN";
  sendAmountMinor: bigint;
  fundingMethod: FundingMethod;
  payoutMethod: PayoutMethod;
}

export interface ProviderQuote {
  providerCode: string;
  providerQuoteRef: string;
  sourceCountry: string;
  destinationCountry: "IN";
  sourceCurrency: "USD" | "AED";
  destinationCurrency: "INR";
  sendAmountMinor: bigint;
  transferFeeMinor: bigint;
  additionalChargesMinor: bigint;
  exchangeRate: string;
  rateType: "INDICATIVE" | "EXECUTABLE";
  recipientAmountMinor: bigint;
  expiresAt: Date;
  isSandbox: boolean;
}

export interface BeneficiaryValidationInput {
  fullName: string;
  ifscCode: string;
  accountNumberMasked: string;
  upiVpa?: string | null;
}

export interface ProviderTransferResult {
  providerTransferRef: string;
  status: RemittanceState;
  railReference: string;
  isSandbox: boolean;
}

export interface WebhookParseResult {
  providerEventId: string;
  providerTransferRef: string;
  targetState: RemittanceState;
  railReference?: string;
  failureReason?: string;
}

export interface RemittanceProvider {
  readonly providerCode: string;
  readonly displayName: string;
  readonly isSandbox: boolean;
  getSupportedCurrencies(): string[];
  getSupportedCorridors(): CorridorConfig[];
  getQuote(req: QuoteRequest): Promise<ProviderQuote>;
  validateBeneficiary(input: BeneficiaryValidationInput): Promise<{ valid: boolean; reason?: string }>;
  createTransfer(args: {
    quote: ProviderQuote;
    beneficiary: BeneficiaryValidationInput;
    femaPurposeCode: string;
    idempotencyKey: string;
  }): Promise<ProviderTransferResult>;
  getTransferStatus(providerTransferRef: string): Promise<{ status: RemittanceState }>;
  cancelTransfer(providerTransferRef: string): Promise<{ cancelled: boolean; status: RemittanceState }>;
  processWebhook(payload: unknown): Promise<WebhookParseResult>;
  reconcileTransfer(providerTransferRef: string): Promise<{ reconciled: boolean; status: RemittanceState }>;
}
