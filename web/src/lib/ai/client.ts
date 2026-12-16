import { z } from "zod";

const AI_BASE_URL =
  process.env.SOBRE_AI_SERVICE_URL || "http://127.0.0.1:8090";

export const receiptExtractResponseSchema = z.object({
  merchant_name: z.string().nullable().optional(),
  gstin: z.string().nullable().optional(),
  invoice_number: z.string().nullable().optional(),
  invoice_date: z.string().nullable().optional(),
  currency: z.string().default("INR"),
  subtotal: z.string().nullable().optional(),
  cgst: z.string().nullable().optional(),
  sgst: z.string().nullable().optional(),
  igst: z.string().nullable().optional(),
  cess: z.string().nullable().optional(),
  total_amount: z.string().nullable().optional(),
  payment_method: z.string().nullable().optional(),
  transaction_reference: z.string().nullable().optional(),
  items: z
    .array(
      z.object({
        description: z.string(),
        quantity: z.number().default(1),
        unit_price: z.string().nullable().optional(),
        line_total: z.string().nullable().optional(),
        category: z.string().nullable().optional(),
      }),
    )
    .default([]),
  suggested_category: z.string().default("Other"),
  suggested_envelope: z.string().default("Other"),
  confidence: z.number().min(0).max(1),
  requires_review: z.boolean(),
  model_id: z.string(),
  latency_ms: z.number(),
  repaired_json: z.boolean().optional(),
});

export type ExtractedReceiptPayload = z.infer<
  typeof receiptExtractResponseSchema
>;

export const intentParseResponseSchema = z.object({
  intent: z.enum([
    "ALLOCATE_ENVELOPE",
    "QUERY_CATEGORY_SPEND",
    "FILTER_EXPENSES_ABOVE",
    "QUERY_ENVELOPE_BALANCE",
    "SUMMARISE_SPENDING",
    "PREPARE_BUDGET",
    "UNKNOWN",
  ]),
  amount_inr: z.string().nullable().optional(),
  threshold_inr: z.string().nullable().optional(),
  target_envelope: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  timeframe: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1),
  requires_confirmation: z.boolean(),
  rationale: z.string(),
  model_id: z.string(),
  latency_ms: z.number(),
});

export type ParsedIntentPayload = z.infer<typeof intentParseResponseSchema>;

export async function callAiHealth() {
  const res = await fetch(`${AI_BASE_URL}/health`, {
    method: "GET",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`AI health check failed (${res.status})`);
  }
  return res.json();
}

export async function callReceiptExtract(args: {
  imageBase64: string;
  mimeType: string;
  envelopeNames: string[];
}): Promise<ExtractedReceiptPayload> {
  const res = await fetch(`${AI_BASE_URL}/v1/receipts/extract`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      image_base64: args.imageBase64,
      mime_type: args.mimeType,
      envelope_names: args.envelopeNames,
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "AI extraction error");
    throw new Error(`AI service error (${res.status}): ${errText}`);
  }
  const raw = await res.json();
  return receiptExtractResponseSchema.parse(raw);
}

export async function callIntentParse(args: {
  instruction: string;
  availableEnvelopes: string[];
}): Promise<ParsedIntentPayload> {
  const res = await fetch(`${AI_BASE_URL}/v1/intents/parse`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      instruction: args.instruction,
      available_envelopes: args.availableEnvelopes,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "AI intent error");
    throw new Error(`AI service error (${res.status}): ${errText}`);
  }
  const raw = await res.json();
  return intentParseResponseSchema.parse(raw);
}
