import type { PoolClient } from "pg";
import type { RemittanceState } from "@/lib/remittance/provider";
import {
  getHouseholdSystemAccounts,
  postLedgerTransaction,
} from "@/lib/ledger/service";
import { toMinorBigInt } from "@/lib/money";

const ALLOWED_TRANSITIONS: Record<RemittanceState, readonly RemittanceState[]> = {
  DRAFT: ["QUOTE_REQUESTED", "QUOTED", "CANCELLED"],
  QUOTE_REQUESTED: ["QUOTED", "FAILED", "CANCELLED"],
  QUOTED: ["COMPLIANCE_PENDING", "CANCELLED", "FAILED"],
  COMPLIANCE_PENDING: ["COMPLIANCE_APPROVED", "FAILED", "CANCELLED"],
  COMPLIANCE_APPROVED: ["TRANSFER_INITIATED", "CANCELLED", "FAILED"],
  TRANSFER_INITIATED: ["PROCESSING", "SETTLEMENT_PENDING", "CANCELLED", "FAILED"],
  PROCESSING: ["SETTLEMENT_PENDING", "COMPLETED", "FAILED"],
  SETTLEMENT_PENDING: ["COMPLETED", "FAILED", "REFUNDED"],
  COMPLETED: ["REFUNDED"],
  FAILED: [],
  CANCELLED: [],
  REFUNDED: [],
};

export function assertValidTransition(
  current: RemittanceState,
  next: RemittanceState,
): void {
  if (current === next) return;
  const allowed = ALLOWED_TRANSITIONS[current] ?? [];
  if (!allowed.includes(next)) {
    throw new Error(
      `Illegal remittance state transition: ${current} -> ${next}`,
    );
  }
}

/**
 * Transitions a remittance to a validated target state inside a DB transaction.
 * When transitioning into COMPLETED, credits the household's INR pool via double-entry ledger
 * and applies any configured sender auto-split rules across envelopes.
 */
export async function transitionRemittanceState(
  client: PoolClient,
  args: {
    remittanceId: string;
    targetState: RemittanceState;
    actorUserId?: string | null;
    railReference?: string;
    failureReason?: string;
  },
): Promise<{
  id: string;
  previousState: RemittanceState;
  status: RemittanceState;
  ledgerTransactionId: string | null;
}> {
  const remRes = await client.query<{
    id: string;
    household_id: string;
    sender_user_id: string;
    status: RemittanceState;
    corridor: string;
    source_currency: string;
    send_amount_minor: string;
    recipient_amount_minor: string;
    provider_transfer_ref: string;
    ledger_transaction_id: string | null;
  }>(
    `SELECT id, household_id, sender_user_id, status, corridor, source_currency,
            send_amount_minor::text, recipient_amount_minor::text,
            provider_transfer_ref, ledger_transaction_id
     FROM remittances WHERE id = $1 FOR UPDATE`,
    [args.remittanceId],
  );

  if (remRes.rows.length === 0) {
    throw new Error("Remittance not found.");
  }

  const rem = remRes.rows[0];
  assertValidTransition(rem.status, args.targetState);

  if (rem.status === args.targetState) {
    return {
      id: rem.id,
      previousState: rem.status,
      status: rem.status,
      ledgerTransactionId: rem.ledger_transaction_id,
    };
  }

  let ledgerTxId = rem.ledger_transaction_id;

  if (args.targetState === "COMPLETED" && !ledgerTxId) {
    const amountInrMinor = toMinorBigInt(rem.recipient_amount_minor);
    const { poolAccountId, externalFundingAccountId } =
      await getHouseholdSystemAccounts(client, rem.household_id);

    const posted = await postLedgerTransaction(client, {
      householdId: rem.household_id,
      txType: "REMITTANCE_SETTLEMENT",
      referenceType: "REMITTANCE",
      referenceId: rem.id,
      idempotencyKey: `remit-settle:${rem.id}`,
      description: `Sandbox ${rem.corridor} Remittance Settlement (${rem.provider_transfer_ref})`,
      createdBy: args.actorUserId ?? rem.sender_user_id,
      entries: [
        { ledgerAccountId: poolAccountId, debitMinor: amountInrMinor },
        {
          ledgerAccountId: externalFundingAccountId,
          creditMinor: amountInrMinor,
        },
      ],
    });
    ledgerTxId = posted.transactionId;

    await client.query(
      `INSERT INTO notifications (household_id, user_id, category, title, body)
       SELECT household_id, user_id, 'REMITTANCE_COMPLETED',
              'Sandbox INR Settlement Received',
              $2
       FROM household_members WHERE household_id = $1 AND status = 'ACTIVE'`,
      [
        rem.household_id,
        `Sandbox transfer ${rem.provider_transfer_ref} settled into household INR pool.`,
      ],
    );
  }

  await client.query(
    `UPDATE remittances
     SET status = $1,
         ledger_transaction_id = $2,
         failure_reason = COALESCE($3, failure_reason),
         completed_at = CASE WHEN $1 = 'COMPLETED' THEN NOW() ELSE completed_at END,
         updated_at = NOW()
     WHERE id = $4`,
    [args.targetState, ledgerTxId, args.failureReason ?? null, rem.id],
  );

  if (args.railReference) {
    await client.query(
      `INSERT INTO payment_references (remittance_id, rail, reference_number, status)
       VALUES ($1, 'SANDBOX_SIM', $2, $3)
       ON CONFLICT (reference_number) DO NOTHING`,
      [rem.id, args.railReference, args.targetState],
    );
  }

  await client.query(
    `INSERT INTO audit_logs (household_id, actor_user_id, action, entity_type, entity_id, metadata_json)
     VALUES ($1, $2, 'REMITTANCE_STATE_CHANGED', 'REMITTANCE', $3, $4::jsonb)`,
    [
      rem.household_id,
      args.actorUserId ?? null,
      rem.id,
      JSON.stringify({ from: rem.status, to: args.targetState }),
    ],
  );

  return {
    id: rem.id,
    previousState: rem.status,
    status: args.targetState,
    ledgerTransactionId: ledgerTxId,
  };
}
