import { NextResponse } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import { parseMajorToMinor } from "@/lib/money";
import { defaultRemittanceProvider } from "@/lib/remittance/sandboxProvider";

const quoteSchema = z.object({
  householdId: z.string().uuid(),
  corridor: z.enum(["US_IN", "AE_IN"]),
  sendAmount: z.union([z.string(), z.number()]),
  fundingMethod: z.enum(["ACH", "WIRE", "DEBIT_CARD", "UAE_BANK_TRANSFER"]),
  payoutMethod: z.enum(["IMPS", "NEFT", "BANK_TRANSFER", "UPI"]),
});

export async function POST(request: Request) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const parsed = quoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid quote request." },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const rbac = await requireHouseholdMembership(
      auth.user.id,
      input.householdId,
      "canRemit",
    );
    if (!rbac.ok) return rbac.response;

    const sendAmountMinor = parseMajorToMinor(input.sendAmount);
    if (sendAmountMinor <= 0n) {
      return NextResponse.json({ error: "Send amount must be positive." }, { status: 400 });
    }

    const quote = await defaultRemittanceProvider.getQuote({
      corridor: input.corridor,
      sendAmountMinor,
      fundingMethod: input.fundingMethod,
      payoutMethod: input.payoutMethod,
    });

    const saved = await withTransaction(async (client) => {
      const qRes = await client.query(
        `INSERT INTO remittance_quotes (
           household_id, requested_by, provider_code, provider_quote_ref,
           source_country, destination_country, source_currency, destination_currency,
           funding_method, payout_method, send_amount_minor, transfer_fee_minor,
           additional_charges_minor, exchange_rate, rate_type, recipient_amount_minor,
           is_sandbox, expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
         RETURNING id, provider_code, provider_quote_ref, source_country, destination_country,
                   source_currency, destination_currency, funding_method, payout_method,
                   send_amount_minor::text, transfer_fee_minor::text, additional_charges_minor::text,
                   exchange_rate::text, rate_type, recipient_amount_minor::text,
                   is_sandbox, expires_at, created_at`,
        [
          input.householdId,
          auth.user.id,
          quote.providerCode,
          quote.providerQuoteRef,
          quote.sourceCountry,
          quote.destinationCountry,
          quote.sourceCurrency,
          quote.destinationCurrency,
          input.fundingMethod,
          input.payoutMethod,
          quote.sendAmountMinor.toString(),
          quote.transferFeeMinor.toString(),
          quote.additionalChargesMinor.toString(),
          quote.exchangeRate,
          quote.rateType,
          quote.recipientAmountMinor.toString(),
          quote.isSandbox,
          quote.expiresAt.toISOString(),
        ],
      );

      await client.query(
        `INSERT INTO transfer_fees (quote_id, fee_type, amount_minor, currency, description)
         VALUES ($1, 'CORRIDOR_FEE', $2, $3, $4)`,
        [
          qRes.rows[0].id,
          quote.transferFeeMinor.toString(),
          quote.sourceCurrency,
          `${input.fundingMethod} corridor fee (SANDBOX)`,
        ],
      );

      return qRes.rows[0];
    });

    return NextResponse.json({ quote: saved }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate quote.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
