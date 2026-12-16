import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/pool";
import { defaultRemittanceProvider } from "@/lib/remittance/sandboxProvider";
import { transitionRemittanceState } from "@/lib/remittance/stateMachine";

/**
 * Provider-independent remittance webhook receiver.
 * Enforces idempotent deduplication via webhook_events(provider_code, provider_event_id)
 * so duplicate deliveries never double-credit the ledger.
 */
export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const parsed = await defaultRemittanceProvider.processWebhook(payload);

    const result = await withTransaction(async (client) => {
      const existingEvent = await client.query<{ id: string; status: string }>(
        `SELECT id, status FROM webhook_events
         WHERE provider_code = $1 AND provider_event_id = $2`,
        [defaultRemittanceProvider.providerCode, parsed.providerEventId],
      );

      if (existingEvent.rows.length > 0) {
        return {
          status: 200 as const,
          duplicate: true,
          eventId: parsed.providerEventId,
        };
      }

      const evIns = await client.query<{ id: string }>(
        `INSERT INTO webhook_events (provider_code, provider_event_id, event_type, payload_json, status)
         VALUES ($1, $2, $3, $4::jsonb, 'RECEIVED') RETURNING id`,
        [
          defaultRemittanceProvider.providerCode,
          parsed.providerEventId,
          `REMITTANCE_${parsed.targetState}`,
          JSON.stringify(payload),
        ],
      );

      const remRes = await client.query<{ id: string }>(
        "SELECT id FROM remittances WHERE provider_transfer_ref = $1 LIMIT 1",
        [parsed.providerTransferRef],
      );
      if (remRes.rows.length === 0) {
        await client.query(
          "UPDATE webhook_events SET status = 'FAILED', processed_at = NOW() WHERE id = $1",
          [evIns.rows[0].id],
        );
        return { error: "Remittance reference not found.", status: 404 as const };
      }

      const transitioned = await transitionRemittanceState(client, {
        remittanceId: remRes.rows[0].id,
        targetState: parsed.targetState,
        railReference: parsed.railReference,
        failureReason: parsed.failureReason,
      });

      await client.query(
        "UPDATE webhook_events SET status = 'PROCESSED', processed_at = NOW() WHERE id = $1",
        [evIns.rows[0].id],
      );

      return {
        status: 200 as const,
        duplicate: false,
        remittance: transitioned,
      };
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Webhook processing failed.";
    const status = msg.includes("Illegal remittance state transition") ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
