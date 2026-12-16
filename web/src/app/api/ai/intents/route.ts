import { NextResponse } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db/pool";
import {
  requireAuthenticatedUser,
  requireHouseholdMembership,
} from "@/lib/auth/rbac";
import { callIntentParse } from "@/lib/ai/client";
import { formatINR, parseMajorToMinor, toMinorBigInt } from "@/lib/money";

const intentRequestSchema = z.object({
  householdId: z.string().uuid(),
  instruction: z.string().trim().min(2).max(600),
});

/**
 * Natural-language financial intent parser & deterministic validator.
 * AI parses the instruction into a canonical intent; deterministic backend logic
 * enforces RBAC, household membership, envelope existence, and balance checks.
 * Read-only queries run safely against PostgreSQL; balance-changing intents NEVER
 * execute autonomously and return a validated confirmation plan instead.
 */
export async function POST(request: Request) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const parsed = intentRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid instruction." },
        { status: 400 },
      );
    }

    const { householdId, instruction } = parsed.data;
    const rbac = await requireHouseholdMembership(auth.user.id, householdId);
    if (!rbac.ok) return rbac.response;

    const envRes = await query<{
      id: string;
      name: string;
      category: string;
      is_locked: boolean;
      monthly_budget_minor: string;
      balance_minor: string;
    }>(
      `SELECT e.id, e.name, e.category, e.is_locked, e.monthly_budget_minor::text,
              COALESCE((
                SELECT SUM(le.debit_minor) - SUM(le.credit_minor)
                FROM ledger_entries le
                JOIN ledger_transactions lt ON lt.id = le.transaction_id
                WHERE le.ledger_account_id = e.ledger_account_id
                  AND lt.status IN ('POSTED', 'REVERSED')
              ), 0)::text AS balance_minor
       FROM envelopes e
       WHERE e.household_id = $1
       ORDER BY e.sort_order ASC`,
      [householdId],
    );

    const parsedIntent = await callIntentParse({
      instruction,
      availableEnvelopes: envRes.rows.map((e) => e.name),
    });

    const poolRes = await query<{ balance_minor: string }>(
      `SELECT COALESCE(SUM(le.debit_minor) - SUM(le.credit_minor), 0)::text AS balance_minor
       FROM ledger_accounts la
       LEFT JOIN ledger_entries le ON le.ledger_account_id = la.id
       WHERE la.household_id = $1 AND la.code = 'POOL_INR'`,
      [householdId],
    );
    const poolBalanceMinor = toMinorBigInt(poolRes.rows[0]?.balance_minor ?? "0");

    // Match envelope deterministically
    const targetName = (parsedIntent.target_envelope || parsedIntent.category || "").toLowerCase();
    const matchedEnvelope = envRes.rows.find(
      (e) =>
        e.name.toLowerCase() === targetName ||
        e.category.toLowerCase() === targetName ||
        (targetName && e.name.toLowerCase().includes(targetName)),
    );

    let answerText = "";
    let validation: {
      permitted: boolean;
      executableAction: boolean;
      reason?: string;
      proposedAction?: {
        endpoint: string;
        method: "POST";
        body: Record<string, unknown>;
      };
      data?: unknown;
    } = {
      permitted: true,
      executableAction: false,
    };

    if (parsedIntent.intent === "ALLOCATE_ENVELOPE") {
      if (!rbac.membership.canAllocate) {
        validation = {
          permitted: false,
          executableAction: false,
          reason: `Role "${rbac.membership.role}" is not permitted to allocate envelope funds.`,
        };
        answerText = validation.reason!;
      } else if (!matchedEnvelope) {
        validation = {
          permitted: false,
          executableAction: false,
          reason: `Could not match a household envelope for "${parsedIntent.target_envelope || "unknown"}".`,
        };
        answerText = validation.reason!;
      } else if (!parsedIntent.amount_inr) {
        validation = {
          permitted: false,
          executableAction: false,
          reason: "No monetary amount detected in instruction.",
        };
        answerText = validation.reason!;
      } else {
        const amountMinor = parseMajorToMinor(parsedIntent.amount_inr);
        if (amountMinor <= 0n || amountMinor > poolBalanceMinor) {
          validation = {
            permitted: false,
            executableAction: false,
            reason: `Requested ${formatINR(amountMinor)} exceeds unallocated pool balance (${formatINR(poolBalanceMinor)}).`,
          };
          answerText = validation.reason!;
        } else {
          validation = {
            permitted: true,
            executableAction: true,
            proposedAction: {
              endpoint: `/api/households/${householdId}/envelopes/allocate`,
              method: "POST",
              body: {
                envelopeId: matchedEnvelope.id,
                amountInr: parsedIntent.amount_inr,
                allocationType: "ONE_TIME",
                note: `Confirmed from AI intent: ${instruction.slice(0, 80)}`,
                idempotencyKey: `intent-alloc-${Date.now()}`,
              },
            },
          };
          answerText = `Validated allocation of ${formatINR(amountMinor)} to "${matchedEnvelope.name}". Explicit user confirmation is required before modifying the ledger.`;
        }
      }
    } else if (parsedIntent.intent === "QUERY_CATEGORY_SPEND") {
      const catFilter = parsedIntent.category || matchedEnvelope?.category || null;
      const spendRes = await query<{ total_minor: string; count: string }>(
        `SELECT COALESCE(SUM(amount_minor), 0)::text AS total_minor, COUNT(*)::text AS count
         FROM expense_records
         WHERE household_id = $1
           AND ($2::text IS NULL OR LOWER(category) = LOWER($2))
           AND incurred_at >= date_trunc('month', NOW())`,
        [householdId, catFilter],
      );
      const total = toMinorBigInt(spendRes.rows[0]?.total_minor ?? "0");
      answerText = `This month's spending${catFilter ? ` on ${catFilter}` : ""}: ${formatINR(total)} across ${spendRes.rows[0]?.count ?? 0} transaction(s).`;
      validation.data = spendRes.rows[0];
    } else if (parsedIntent.intent === "FILTER_EXPENSES_ABOVE") {
      const thresholdMinor = parsedIntent.threshold_inr
        ? parseMajorToMinor(parsedIntent.threshold_inr)
        : 0n;
      const expRes = await query(
        `SELECT er.merchant_name, er.category, er.amount_minor::text, er.incurred_at, e.name AS envelope_name
         FROM expense_records er
         JOIN envelopes e ON e.id = er.envelope_id
         WHERE er.household_id = $1 AND er.amount_minor > $2
         ORDER BY er.amount_minor DESC LIMIT 25`,
        [householdId, thresholdMinor.toString()],
      );
      answerText = `Found ${expRes.rows.length} expense(s) above ${formatINR(thresholdMinor)}.`;
      validation.data = expRes.rows;
    } else if (parsedIntent.intent === "QUERY_ENVELOPE_BALANCE") {
      if (matchedEnvelope) {
        const bal = toMinorBigInt(matchedEnvelope.balance_minor);
        answerText = `"${matchedEnvelope.name}" currently holds ${formatINR(bal)} (monthly budget: ${formatINR(matchedEnvelope.monthly_budget_minor)}).`;
        validation.data = matchedEnvelope;
      } else {
        answerText = `Total unallocated pool: ${formatINR(poolBalanceMinor)}. Specify an envelope name for a per-envelope balance.`;
      }
    } else if (parsedIntent.intent === "SUMMARISE_SPENDING") {
      const summaryRes = await query<{ category: string; total_minor: string }>(
        `SELECT category, SUM(amount_minor)::text AS total_minor
         FROM expense_records
         WHERE household_id = $1 AND incurred_at >= date_trunc('month', NOW())
         GROUP BY category ORDER BY SUM(amount_minor) DESC`,
        [householdId],
      );
      const lines = summaryRes.rows.map(
        (r) => `${r.category}: ${formatINR(r.total_minor)}`,
      );
      answerText =
        lines.length > 0
          ? `Monthly spending breakdown — ${lines.join(" | ")}`
          : "No expenses recorded for the current month.";
      validation.data = summaryRes.rows;
    } else if (parsedIntent.intent === "PREPARE_BUDGET") {
      const totalBudget = envRes.rows.reduce(
        (acc, e) => acc + toMinorBigInt(e.monthly_budget_minor),
        0n,
      );
      answerText = `Current household monthly budget across ${envRes.rows.length} envelopes totals ${formatINR(totalBudget)}. Review envelope targets in the Envelopes panel to adjust next month's plan.`;
      validation.data = envRes.rows;
    } else {
      answerText =
        "I couldn't map that instruction to a supported financial query or allocation. Try asking about envelope balances, category spending, expenses above an amount, or allocating funds.";
    }

    await query(
      `INSERT INTO audit_logs (household_id, actor_user_id, action, entity_type, metadata_json)
       VALUES ($1, $2, 'AI_INTENT_EVALUATED', 'AI_INTENT', $3::jsonb)`,
      [
        householdId,
        auth.user.id,
        JSON.stringify({
          intent: parsedIntent.intent,
          permitted: validation.permitted,
          executableAction: validation.executableAction,
        }),
      ],
    );

    return NextResponse.json({
      parsedIntent,
      validation,
      answerText,
      executedMutatingAction: false,
    });
  } catch (err) {
    console.error("[api/ai/intents POST]", err);
    const msg = err instanceof Error ? err.message : "Intent verification failed.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
