import assert from "node:assert/strict";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(path.resolve(process.cwd(), "package.json"));
const { Pool } = require("pg");

const BASE_URL = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
const AI_URL = process.env.SOBRE_AI_SERVICE_URL || "http://127.0.0.1:8090";
const DB_URL =
  process.env.DATABASE_URL ||
  "postgresql://sobre:sobre_dev@127.0.0.1:5433/sobre_in";

class CookieClient {
  constructor() {
    this.cookie = "";
  }
  async req(method, urlPath, body) {
    const headers = { "Content-Type": "application/json" };
    if (this.cookie) headers.Cookie = this.cookie;
    const res = await fetch(`${BASE_URL}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) {
      const first = setCookie.split(";")[0];
      if (first.includes("sobre_session=")) {
        this.cookie = first.endsWith("=") ? "" : first;
      }
    }
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    return { status: res.status, json };
  }
}

function generateSyntheticIndianReceiptBase64() {
  const pyExe =
    "C:\\Users\\MANIK MEHRA\\ordexa\\ai-service\\.venv\\Scripts\\python.exe";
  const pyCode = `
import base64, io
from PIL import Image, ImageDraw
img = Image.new("RGB", (680, 520), "white")
d = ImageDraw.Draw(img)
lines = [
  "APOLLO PHARMACY INDIA",
  "GSTIN: 29AAACA5443N1Z4",
  "Invoice No: INV-2026-9912",
  "Date: 2026-12-16",
  "1. BP Monitor Digital   Qty 1   1000.00",
  "2. Vitamin D3 Strips    Qty 2    100.00",
  "Subtotal: Rs. 1200.00",
  "CGST 9%: Rs. 108.00",
  "SGST 9%: Rs. 108.00",
  "TOTAL AMOUNT: Rs. 1416.00",
  "Paid via UPI Ref: UPI9988776655",
]
y = 24
for line in lines:
    d.text((28, y), line, fill="black")
    y += 38
buf = io.BytesIO()
img.save(buf, format="PNG")
print(base64.b64encode(buf.getvalue()).decode("ascii"))
`;
  return execFileSync(pyExe, ["-c", pyCode], { encoding: "utf8" }).trim();
}

async function main() {
  console.log("=== Sobre India NRI Platform Integration Test Suite ===");

  // 0. AI health check
  const aiHealthRes = await fetch(`${AI_URL}/health`);
  assert.equal(aiHealthRes.status, 200, "AI service /health must return 200");
  const aiHealth = await aiHealthRes.json();
  assert.equal(aiHealth.ready, true, "Qwen3-VL engine must be ready");
  console.log(`[PASS] AI Service ready (${aiHealth.model_id} on ${aiHealth.device})`);

  // 1. Unauthenticated rejection
  const anon = new CookieClient();
  const unauthMe = await anon.req("GET", "/api/auth/me");
  assert.equal(unauthMe.status, 401, "Unauthenticated /api/auth/me must return 401");
  const unauthHh = await anon.req("GET", "/api/households");
  assert.equal(unauthHh.status, 401, "Unauthenticated /api/households must return 401");
  console.log("[PASS] Unauthenticated requests rejected with 401");

  // 2. Register User A (NRI Sender) & User B (Dependant / Isolated User)
  const suffix = Date.now().toString(36);
  const clientA = new CookieClient();
  const regA = await clientA.req("POST", "/api/auth/register", {
    email: `nri.sender.${suffix}@sobre.in`,
    password: "TestPassword@2026",
    fullName: "Vikram Iyer",
    primaryRole: "NRI_SENDER",
    phoneNumber: "+14155550199",
    countryCode: "US",
    residencyStatus: "NRI",
    preferredCurrency: "USD",
  });
  assert.equal(regA.status, 201, `Register A failed: ${JSON.stringify(regA.json)}`);

  const clientB = new CookieClient();
  const regB = await clientB.req("POST", "/api/auth/register", {
    email: `family.dep.${suffix}@sobre.in`,
    password: "TestPassword@2026",
    fullName: "Kabir Iyer",
    primaryRole: "DEPENDANT",
    phoneNumber: "+919820998877",
    countryCode: "IN",
    residencyStatus: "RESIDENT_INDIAN",
    preferredCurrency: "INR",
  });
  assert.equal(regB.status, 201);
  console.log("[PASS] User registration & session cookies issued");

  // 3. Household creation & 14 default Indian envelopes
  const hhCreate = await clientA.req("POST", "/api/households", {
    name: `Iyer Family ${suffix}`,
    primaryCorridor: "US_IN",
    monthlyTargetInr: "120000.00",
  });
  assert.equal(hhCreate.status, 201);
  const householdId = hhCreate.json.household.id;

  const dashA = await clientA.req("GET", `/api/households/${householdId}/dashboard`);
  assert.equal(dashA.status, 200);
  assert.equal(dashA.json.envelopes.length, 14, "Must auto-provision 14 Indian envelopes");
  console.log("[PASS] Household created with 14 default Indian envelopes");

  // 4. Cross-household isolation (User B cannot access User A's household)
  const crossAccess = await clientB.req("GET", `/api/households/${householdId}/dashboard`);
  assert.equal(crossAccess.status, 403, "User B must receive 403 on User A's household");
  console.log("[PASS] Cross-household access blocked (403)");

  // 5. Invite User B as DEPENDANT and verify RBAC permission boundaries
  const invRes = await clientA.req("POST", `/api/households/${householdId}/invitations`, {
    inviteeEmail: `family.dep.${suffix}@sobre.in`,
    role: "DEPENDANT",
    relationshipLabel: "Son",
  });
  assert.equal(invRes.status, 201);
  const acceptRes = await clientB.req(
    "POST",
    `/api/invitations/${invRes.json.invitation.token}/accept`,
  );
  assert.equal(acceptRes.status, 200);

  const envUtilities = dashA.json.envelopes.find((e) => e.slug === "utilities");
  const envGroceries = dashA.json.envelopes.find((e) => e.slug === "groceries");
  const forbiddenAlloc = await clientB.req(
    "POST",
    `/api/households/${householdId}/envelopes/allocate`,
    {
      envelopeId: envGroceries.id,
      amountInr: "1000.00",
      idempotencyKey: `rbac-test-${suffix}`,
    },
  );
  assert.equal(forbiddenAlloc.status, 403, "DEPENDANT must be blocked from allocating funds");
  console.log("[PASS] Invitation acceptance & RBAC role boundaries enforced");

  // 6. Add Indian beneficiary with IFSC validation
  const badIfsc = await clientA.req("POST", `/api/households/${householdId}/beneficiaries`, {
    fullName: "Lakshmi Iyer",
    relationship: "Mother",
    phoneNumber: "+919845011223",
    bankCode: "HDFC",
    ifscCode: "INVALID",
    accountNumber: "501002938471",
  });
  assert.equal(badIfsc.status, 400, "Invalid IFSC must be rejected");

  const goodBen = await clientA.req("POST", `/api/households/${householdId}/beneficiaries`, {
    fullName: "Lakshmi Iyer",
    relationship: "Mother",
    phoneNumber: "+919845011223",
    bankCode: "HDFC",
    ifscCode: "HDFC0000240",
    accountNumber: "501002938471",
    upiVpa: "lakshmi@okhdfcbank",
  });
  assert.equal(goodBen.status, 201);
  const beneficiaryId = goodBen.json.beneficiary.id;
  console.log("[PASS] Indian beneficiary & IFSC validation passed");

  // 7. US->India and UAE->India quotes + idempotent transfer + state machine + webhook dedup
  const usQuote = await clientA.req("POST", "/api/remittances/quotes", {
    householdId,
    corridor: "US_IN",
    sendAmount: "1000.00",
    fundingMethod: "ACH",
    payoutMethod: "IMPS",
  });
  assert.equal(usQuote.status, 201);
  assert.equal(usQuote.json.quote.source_currency, "USD");
  assert.equal(usQuote.json.quote.destination_currency, "INR");

  const aeQuote = await clientA.req("POST", "/api/remittances/quotes", {
    householdId,
    corridor: "AE_IN",
    sendAmount: "2000.00",
    fundingMethod: "UAE_BANK_TRANSFER",
    payoutMethod: "UPI",
  });
  assert.equal(aeQuote.status, 201);
  assert.equal(aeQuote.json.quote.source_currency, "AED");

  const remitKey = `remit-idem-${suffix}`;
  const remCreate1 = await clientA.req("POST", "/api/remittances", {
    householdId,
    quoteId: usQuote.json.quote.id,
    beneficiaryId,
    femaPurposeCode: "P1301",
    idempotencyKey: remitKey,
  });
  assert.equal(remCreate1.status, 201);
  const remId = remCreate1.json.remittance.id;
  const provRef = remCreate1.json.remittance.provider_transfer_ref;

  // Duplicate idempotency key must return existing transfer without duplicating
  const remCreate2 = await clientA.req("POST", "/api/remittances", {
    householdId,
    quoteId: usQuote.json.quote.id,
    beneficiaryId,
    femaPurposeCode: "P1301",
    idempotencyKey: remitKey,
  });
  assert.equal(remCreate2.status, 200);
  assert.equal(remCreate2.json.deduplicated, true);
  assert.equal(remCreate2.json.remittance.id, remId);

  // Illegal state jump TRANSFER_INITIATED -> REFUNDED must return 409
  const badTransition = await clientA.req(
    "POST",
    `/api/remittances/${remId}/sandbox-advance`,
    { targetState: "REFUNDED" },
  );
  assert.equal(badTransition.status, 409, "Illegal state transition must return 409");

  // Advance via webhook and verify webhook deduplication
  const procRes = await clientA.req("POST", `/api/remittances/${remId}/sandbox-advance`, {
    targetState: "PROCESSING",
  });
  assert.equal(procRes.status, 200);

  const wh1 = await anon.req("POST", "/api/remittances/webhook", {
    eventId: `evt-${suffix}`,
    providerTransferRef: provRef,
    status: "COMPLETED",
    railReference: `IMPS-${suffix}`,
  });
  assert.equal(wh1.status, 200);
  assert.equal(wh1.json.duplicate, false);
  assert.equal(wh1.json.remittance.status, "COMPLETED");

  const wh2 = await anon.req("POST", "/api/remittances/webhook", {
    eventId: `evt-${suffix}`,
    providerTransferRef: provRef,
    status: "COMPLETED",
  });
  assert.equal(wh2.status, 200);
  assert.equal(wh2.json.duplicate, true, "Duplicate webhook must be ignored");
  console.log("[PASS] US->IN & AE->IN quotes, idempotency, state machine (409), & webhook dedup passed");

  // 8. Envelope allocation, transfer, lock enforcement, and expense posting
  const allocRes = await clientA.req(
    "POST",
    `/api/households/${householdId}/envelopes/allocate`,
    {
      envelopeId: envGroceries.id,
      amountInr: "20000.00",
      allocationType: "MONTHLY",
      idempotencyKey: `alloc-groc-${suffix}`,
    },
  );
  assert.equal(allocRes.status, 200);

  const xferRes = await clientA.req(
    "POST",
    `/api/households/${householdId}/envelopes/transfer`,
    {
      fromEnvelopeId: envGroceries.id,
      toEnvelopeId: envUtilities.id,
      amountInr: "5000.00",
      idempotencyKey: `xfer-${suffix}`,
    },
  );
  assert.equal(xferRes.status, 200);

  // Lock Utilities envelope and confirm expense is blocked (409)
  const lockRes = await clientA.req(
    "PATCH",
    `/api/households/${householdId}/envelopes/${envUtilities.id}`,
    { isLocked: true },
  );
  assert.equal(lockRes.status, 200);

  const blockedExp = await clientB.req(
    "POST",
    `/api/households/${householdId}/expenses`,
    {
      envelopeId: envUtilities.id,
      merchantName: "BESCOM",
      category: "Utilities",
      amountInr: "500.00",
      idempotencyKey: `locked-exp-${suffix}`,
    },
  );
  assert.equal(blockedExp.status, 409, "Expense on locked envelope must return 409");

  await clientA.req(
    "PATCH",
    `/api/households/${householdId}/envelopes/${envUtilities.id}`,
    { isLocked: false },
  );

  const okExp = await clientB.req("POST", `/api/households/${householdId}/expenses`, {
    envelopeId: envGroceries.id,
    merchantName: "BigBasket India",
    category: "Groceries",
    amountInr: "2500.00",
    paymentMethod: "UPI",
    paymentReference: `UPI/${suffix}`,
    idempotencyKey: `ok-exp-${suffix}`,
  });
  assert.equal(okExp.status, 201);
  console.log("[PASS] Allocations, envelope transfers, lock guard (409), and expenses passed");

  // 9. Live Qwen3-VL Indian GST Receipt OCR + SHA-256 dedup + Human confirmation
  const receiptB64 = generateSyntheticIndianReceiptBase64();
  const extractRes = await clientB.req("POST", "/api/ai/receipts/extract", {
    householdId,
    imageBase64: receiptB64,
    mimeType: "image/png",
  });
  assert.equal(extractRes.status, 201, `AI receipt extract failed: ${JSON.stringify(extractRes.json)}`);
  assert.equal(extractRes.json.status, "PENDING_REVIEW");
  assert.equal(extractRes.json.ledgerPosted, false, "AI must never auto-post to ledger");
  const receiptId = extractRes.json.receiptId;
  console.log(
    `[PASS] Qwen3-VL extracted receipt (merchant=${extractRes.json.extracted.merchant_name}, total=${extractRes.json.extracted.total_amount}, latency=${extractRes.json.extracted.latency_ms}ms)`,
  );

  const dupReceipt = await clientB.req("POST", "/api/ai/receipts/extract", {
    householdId,
    imageBase64: receiptB64,
    mimeType: "image/png",
  });
  assert.equal(dupReceipt.status, 409, "Duplicate receipt SHA-256 must return 409");

  const confirmRec = await clientB.req("POST", `/api/ai/receipts/${receiptId}/confirm`, {
    action: "CONFIRM",
    envelopeId: envGroceries.id,
    merchantName: extractRes.json.extracted.merchant_name || "Apollo Pharmacy",
    amountInr: extractRes.json.extracted.total_amount || "1416.00",
  });
  assert.equal(confirmRec.status, 200);
  assert.equal(confirmRec.json.receiptStatus, "CONFIRMED");
  console.log("[PASS] Receipt duplicate check (409) & human confirmation to ledger passed");

  // 10. Live Qwen3-VL Natural-Language Intent Verification
  const intentRes = await clientA.req("POST", "/api/ai/intents", {
    householdId,
    instruction: "Allocate ₹3,000 for Utilities",
  });
  assert.equal(intentRes.status, 200, `AI intent failed: ${JSON.stringify(intentRes.json)}`);
  assert.equal(intentRes.json.executedMutatingAction, false, "AI must never auto-execute mutations");
  console.log(
    `[PASS] Qwen3-VL intent parsed (${intentRes.json.parsedIntent.intent}, latency=${intentRes.json.parsedIntent.latency_ms}ms)`,
  );

  // 11. Direct PostgreSQL Double-Entry Ledger Integrity Verification
  const pool = new Pool({ connectionString: DB_URL });
  try {
    const balCheck = await pool.query(
      "SELECT COALESCE(SUM(debit_minor), 0)::text AS debits, COALESCE(SUM(credit_minor), 0)::text AS credits FROM ledger_entries",
    );
    const { debits, credits } = balCheck.rows[0];
    assert.equal(debits, credits, `Ledger unbalanced! debits=${debits}, credits=${credits}`);
    console.log(`[PASS] PostgreSQL double-entry ledger balanced: debits == credits == ${debits} paise`);
  } finally {
    await pool.end();
  }

  // 12. Logout & verify session revoked
  const logoutRes = await clientA.req("POST", "/api/auth/logout");
  assert.equal(logoutRes.status, 200);
  const afterLogout = await clientA.req("GET", "/api/auth/me");
  assert.equal(afterLogout.status, 401);
  console.log("[PASS] Logout revokes session (401 on subsequent request)");

  console.log("\nALL INTEGRATION TESTS PASSED!");
}

main().catch((err) => {
  console.error("\nTEST FAILED:", err);
  process.exit(1);
});
