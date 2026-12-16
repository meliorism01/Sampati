import type { PoolClient } from "pg";
import { toMinorBigInt } from "@/lib/money";

export type LedgerTxType =
  | "REMITTANCE_SETTLEMENT"
  | "ENVELOPE_ALLOCATION"
  | "ENVELOPE_TRANSFER"
  | "HOUSEHOLD_EXPENSE"
  | "OBLIGATION_PAYMENT"
  | "GOAL_CONTRIBUTION"
  | "REVERSAL"
  | "SEED_FUNDING";

export interface LedgerEntryInput {
  ledgerAccountId: string;
  debitMinor?: bigint;
  creditMinor?: bigint;
}

export interface PostLedgerTxInput {
  householdId: string;
  txType: LedgerTxType;
  referenceType?: string;
  referenceId?: string;
  idempotencyKey?: string;
  description: string;
  createdBy?: string | null;
  reversalOfId?: string | null;
  entries: LedgerEntryInput[];
}

/**
 * Posts a strictly balanced double-entry transaction inside the caller's PostgreSQL transaction.
 * Enforces: SUM(debit_minor) === SUM(credit_minor) > 0, idempotency deduplication, and audit logging.
 */
export async function postLedgerTransaction(
  client: PoolClient,
  input: PostLedgerTxInput,
): Promise<{ transactionId: string; deduplicated: boolean }> {
  if (input.idempotencyKey) {
    const existing = await client.query<{ id: string }>(
      "SELECT id FROM ledger_transactions WHERE idempotency_key = $1",
      [input.idempotencyKey],
    );
    if (existing.rows.length > 0) {
      return { transactionId: existing.rows[0].id, deduplicated: true };
    }
  }

  if (input.entries.length < 2) {
    throw new Error("A double-entry transaction requires at least 2 entries.");
  }

  let totalDebit = 0n;
  let totalCredit = 0n;

  for (const e of input.entries) {
    const d = e.debitMinor ?? 0n;
    const c = e.creditMinor ?? 0n;
    if ((d > 0n && c > 0n) || (d === 0n && c === 0n) || d < 0n || c < 0n) {
      throw new Error(
        "Each ledger entry must have strictly one positive side (debit OR credit).",
      );
    }
    totalDebit += d;
    totalCredit += c;
  }

  if (totalDebit !== totalCredit || totalDebit <= 0n) {
    throw new Error(
      `Unbalanced double-entry transaction: debit=${totalDebit}, credit=${totalCredit}`,
    );
  }

  const txRes = await client.query<{ id: string }>(
    `INSERT INTO ledger_transactions (
       household_id, tx_type, status, reference_type, reference_id,
       idempotency_key, description, reversal_of_id, created_by
     ) VALUES ($1, $2, 'POSTED', $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      input.householdId,
      input.txType,
      input.referenceType ?? null,
      input.referenceId ?? null,
      input.idempotencyKey ?? null,
      input.description,
      input.reversalOfId ?? null,
      input.createdBy ?? null,
    ],
  );
  const transactionId = txRes.rows[0].id;

  for (const e of input.entries) {
    await client.query(
      `INSERT INTO ledger_entries (transaction_id, ledger_account_id, debit_minor, credit_minor, currency)
       VALUES ($1, $2, $3, $4, 'INR')`,
      [
        transactionId,
        e.ledgerAccountId,
        (e.debitMinor ?? 0n).toString(),
        (e.creditMinor ?? 0n).toString(),
      ],
    );
  }

  await client.query(
    `INSERT INTO audit_logs (household_id, actor_user_id, action, entity_type, entity_id, metadata_json)
     VALUES ($1, $2, $3, 'LEDGER_TRANSACTION', $4, $5::jsonb)`,
    [
      input.householdId,
      input.createdBy ?? null,
      `LEDGER_${input.txType}`,
      transactionId,
      JSON.stringify({
        amount_minor: totalDebit.toString(),
        description: input.description,
      }),
    ],
  );

  return { transactionId, deduplicated: false };
}

/**
 * Reverses a previously posted transaction by creating a compensating inverse entry set.
 * Historical ledger_entries rows are never mutated or deleted.
 */
export async function reverseLedgerTransaction(
  client: PoolClient,
  originalTxId: string,
  actorUserId: string,
  reason: string,
): Promise<{ reversalTransactionId: string }> {
  const origTx = await client.query<{
    id: string;
    household_id: string;
    status: string;
    description: string;
  }>(
    "SELECT id, household_id, status, description FROM ledger_transactions WHERE id = $1 FOR UPDATE",
    [originalTxId],
  );
  if (origTx.rows.length === 0) {
    throw new Error("Original ledger transaction not found.");
  }
  const tx = origTx.rows[0];
  if (tx.status === "REVERSED") {
    throw new Error("Transaction is already reversed.");
  }

  const origEntries = await client.query<{
    ledger_account_id: string;
    debit_minor: string;
    credit_minor: string;
  }>(
    "SELECT ledger_account_id, debit_minor::text, credit_minor::text FROM ledger_entries WHERE transaction_id = $1",
    [originalTxId],
  );

  const invertedEntries: LedgerEntryInput[] = origEntries.rows.map((e) => ({
    ledgerAccountId: e.ledger_account_id,
    debitMinor: toMinorBigInt(e.credit_minor),
    creditMinor: toMinorBigInt(e.debit_minor),
  }));

  const { transactionId } = await postLedgerTransaction(client, {
    householdId: tx.household_id,
    txType: "REVERSAL",
    referenceType: "LEDGER_TRANSACTION",
    referenceId: originalTxId,
    idempotencyKey: `reversal:${originalTxId}`,
    description: `Reversal of "${tx.description}" — ${reason}`,
    reversalOfId: originalTxId,
    createdBy: actorUserId,
    entries: invertedEntries,
  });

  await client.query(
    "UPDATE ledger_transactions SET status = 'REVERSED' WHERE id = $1",
    [originalTxId],
  );

  return { reversalTransactionId: transactionId };
}

/**
 * Computes authoritative ASSET account balance (SUM(debit_minor) - SUM(credit_minor)) from ledger_entries.
 */
export async function getAssetAccountBalanceMinor(
  client: PoolClient,
  ledgerAccountId: string,
): Promise<bigint> {
  const res = await client.query<{ balance_minor: string }>(
    `SELECT COALESCE(SUM(le.debit_minor) - SUM(le.credit_minor), 0)::text AS balance_minor
     FROM ledger_entries le
     JOIN ledger_transactions lt ON lt.id = le.transaction_id
     WHERE le.ledger_account_id = $1 AND lt.status IN ('POSTED', 'REVERSED')`,
    [ledgerAccountId],
  );
  return toMinorBigInt(res.rows[0]?.balance_minor ?? "0");
}

/**
 * Fetches authoritative system ledger accounts (POOL_INR, EXPENSE_SINK, EXT_FUNDING) for a household.
 */
export async function getHouseholdSystemAccounts(
  client: PoolClient,
  householdId: string,
): Promise<{
  poolAccountId: string;
  expenseSinkAccountId: string;
  externalFundingAccountId: string;
}> {
  const res = await client.query<{ code: string; id: string }>(
    `SELECT code, id FROM ledger_accounts
     WHERE household_id = $1 AND code IN ('POOL_INR', 'EXPENSE_SINK', 'EXT_FUNDING')`,
    [householdId],
  );
  const map = new Map(res.rows.map((r) => [r.code, r.id]));
  const poolAccountId = map.get("POOL_INR");
  const expenseSinkAccountId = map.get("EXPENSE_SINK");
  const externalFundingAccountId = map.get("EXT_FUNDING");
  if (!poolAccountId || !expenseSinkAccountId || !externalFundingAccountId) {
    throw new Error(`Household ${householdId} is missing core ledger accounts.`);
  }
  return { poolAccountId, expenseSinkAccountId, externalFundingAccountId };
}
