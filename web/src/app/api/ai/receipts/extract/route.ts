import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { query, withTransaction } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import { callReceiptExtract } from "@/lib/ai/client";
import { parseMajorToMinor } from "@/lib/money";

const extractRequestSchema = z.object({
  householdId: z.string().uuid(),
  imageBase64: z.string().min(8),
  mimeType: z.string().default("image/jpeg"),
});

function safeMinorOrNull(val: string | null | undefined): string | null {
  if (!val) return null;
  try {
    const m = parseMajorToMinor(val);
    return m >= 0n ? m.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Extracts structured Indian GST receipt data via local Qwen3-VL-2B-Instruct.
 * Enforces SHA-256 duplicate receipt detection and NEVER posts to the financial
 * ledger automatically — persists with status = 'PENDING_REVIEW' for human review.
 */
export async function POST(request: Request) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const parsed = extractRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid receipt payload." },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const rbac = await requireHouseholdMembership(
      auth.user.id,
      input.householdId,
      "canSpend",
    );
    if (!rbac.ok) return rbac.response;

    const cleanB64 = input.imageBase64.replace(/^data:[^;]+;base64,/, "");
    const sha256Hash = crypto
      .createHash("sha256")
      .update(Buffer.from(cleanB64, "base64"))
      .digest("hex");

    const dupCheck = await query(
      `SELECT id, merchant_name, total_amount_minor::text, status, created_at
       FROM receipts WHERE household_id = $1 AND sha256_hash = $2 LIMIT 1`,
      [input.householdId, sha256Hash],
    );
    if (dupCheck.rows.length > 0) {
      return NextResponse.json(
        {
          error: "Duplicate receipt detected (matching SHA-256 hash in this household).",
          duplicateReceipt: dupCheck.rows[0],
        },
        { status: 409 },
      );
    }

    const envRes = await query<{ name: string }>(
      "SELECT name FROM envelopes WHERE household_id = $1 ORDER BY sort_order ASC",
      [input.householdId],
    );
    const envelopeNames = envRes.rows.map((e) => e.name);

    const extracted = await callReceiptExtract({
      imageBase64: cleanB64,
      mimeType: input.mimeType,
      envelopeNames,
    });

    const saved = await withTransaction(async (client) => {
      const invoiceDate =
        extracted.invoice_date && /^\d{4}-\d{2}-\d{2}$/.test(extracted.invoice_date)
          ? extracted.invoice_date
          : null;

      const ins = await client.query<{ id: string }>(
        `INSERT INTO receipts (
           household_id, uploaded_by, sha256_hash, mime_type, merchant_name, gstin,
           invoice_number, invoice_date, currency, subtotal_minor, cgst_minor, sgst_minor,
           igst_minor, cess_minor, total_amount_minor, payment_method, transaction_reference,
           suggested_category, suggested_envelope, confidence, requires_review, status,
           extraction_model, raw_ai_json
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, 'INR', $9, $10, $11,
           $12, $13, $14, $15, $16,
           $17, $18, $19, TRUE, 'PENDING_REVIEW',
           $20, $21::jsonb
         ) RETURNING id`,
        [
          input.householdId,
          auth.user.id,
          sha256Hash,
          input.mimeType,
          extracted.merchant_name || null,
          extracted.gstin || null,
          extracted.invoice_number || null,
          invoiceDate,
          safeMinorOrNull(extracted.subtotal),
          safeMinorOrNull(extracted.cgst),
          safeMinorOrNull(extracted.sgst),
          safeMinorOrNull(extracted.igst),
          safeMinorOrNull(extracted.cess),
          safeMinorOrNull(extracted.total_amount),
          extracted.payment_method || null,
          extracted.transaction_reference || null,
          extracted.suggested_category,
          extracted.suggested_envelope,
          extracted.confidence.toFixed(3),
          extracted.model_id,
          JSON.stringify(extracted),
        ],
      );
      const receiptId = ins.rows[0].id;

      for (const item of extracted.items) {
        const unitMinor = safeMinorOrNull(item.unit_price) ?? "0";
        const lineMinor = safeMinorOrNull(item.line_total) ?? unitMinor;
        await client.query(
          `INSERT INTO receipt_line_items (receipt_id, description, quantity, unit_price_minor, line_total_minor, category)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [receiptId, item.description, item.quantity, unitMinor, lineMinor, item.category || extracted.suggested_category],
        );
      }

      await client.query(
        `INSERT INTO audit_logs (household_id, actor_user_id, action, entity_type, entity_id, metadata_json)
         VALUES ($1, $2, 'AI_RECEIPT_EXTRACTED', 'RECEIPT', $3, $4::jsonb)`,
        [
          input.householdId,
          auth.user.id,
          receiptId,
          JSON.stringify({
            model: extracted.model_id,
            confidence: extracted.confidence,
            status: "PENDING_REVIEW",
          }),
        ],
      );

      return receiptId;
    });

    return NextResponse.json(
      {
        receiptId: saved,
        status: "PENDING_REVIEW",
        ledgerPosted: false,
        extracted,
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("[api/ai/receipts/extract POST]", err);
    const msg = err instanceof Error ? err.message : "Receipt extraction failed.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
