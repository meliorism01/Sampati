import json
import re
from typing import Any, Dict, Tuple

INDIA_CATEGORIES = [
    "Household Essentials",
    "Groceries",
    "Education",
    "Healthcare",
    "Rent and Housing",
    "Utilities",
    "Insurance",
    "EMIs and Loans",
    "Transportation",
    "Emergency Fund",
    "Savings",
    "Personal Expenses",
    "Property Maintenance",
    "Other",
]

RECEIPT_SYSTEM_PROMPT = (
    "You are an Indian receipt & GST tax invoice extraction assistant for Sampati, "
    "an NRI family financial management platform. Extract structured JSON strictly "
    "matching the requested fields. Never invent GSTIN or totals not visible. "
    "Use INR for Indian rupees (₹ / Rs). Output ONLY valid JSON with no markdown."
)


def build_receipt_user_prompt(envelope_names: list[str]) -> str:
    envs = ", ".join(envelope_names) if envelope_names else ", ".join(INDIA_CATEGORIES)
    return (
        "Extract this Indian receipt/invoice into a single JSON object with keys:\n"
        "- merchant_name (string or null)\n"
        "- gstin (15-char Indian GSTIN if printed, else null)\n"
        "- invoice_number (string or null)\n"
        "- invoice_date (YYYY-MM-DD if readable, else null)\n"
        "- currency ('INR')\n"
        "- subtotal (decimal string like '1200.00' or null)\n"
        "- cgst (decimal string or null)\n"
        "- sgst (decimal string or null)\n"
        "- igst (decimal string or null)\n"
        "- cess (decimal string or null)\n"
        "- total_amount (decimal string or null)\n"
        "- payment_method (string like 'UPI', 'CASH', 'CARD', or null)\n"
        "- transaction_reference (UPI/UTR/RRN ref if printed, else null)\n"
        "- items (array of {description, quantity, unit_price, line_total, category})\n"
        f"- suggested_category (one of: {', '.join(INDIA_CATEGORIES)})\n"
        f"- suggested_envelope (best match from: {envs})\n"
        "- confidence (number between 0.0 and 1.0)\n"
        "- requires_review (boolean; true if anything is uncertain or handwritten)\n"
        "Return ONLY valid JSON."
    )


INTENT_SYSTEM_PROMPT = (
    "You convert natural-language Indian NRI family wallet instructions into canonical JSON intents. "
    "Output ONLY valid JSON with no markdown or extra commentary."
)


def build_intent_user_prompt(instruction: str, available_envelopes: list[str]) -> str:
    envs = ", ".join(available_envelopes) if available_envelopes else ", ".join(INDIA_CATEGORIES)
    return (
        f'Instruction: "{instruction}"\n'
        f"Available household envelopes: {envs}\n"
        f"Allowed categories: {', '.join(INDIA_CATEGORIES)}\n"
        "Allowed intent values:\n"
        "- ALLOCATE_ENVELOPE (e.g. 'Allocate ₹15,000 for my parents household expenses')\n"
        "- QUERY_CATEGORY_SPEND (e.g. 'How much did my family spend on healthcare this month?')\n"
        "- FILTER_EXPENSES_ABOVE (e.g. 'Show all expenses above ₹5,000')\n"
        "- QUERY_ENVELOPE_BALANCE (e.g. 'How much money is left for education?')\n"
        "- SUMMARISE_SPENDING (e.g. 'Summarise my family spending')\n"
        "- PREPARE_BUDGET (e.g. 'Prepare next month household budget')\n"
        "- UNKNOWN\n\n"
        "Return JSON with keys:\n"
        "- intent\n"
        "- amount_inr (decimal string without commas/symbol, or null)\n"
        "- threshold_inr (decimal string without commas/symbol, or null)\n"
        "- target_envelope (best matching envelope name or null)\n"
        "- category (best matching category or null)\n"
        "- timeframe ('current_month' | 'last_30_days' | 'next_month' | 'all_time')\n"
        "- confidence (0.0 to 1.0)\n"
        "- rationale (short 1-sentence explanation)\n"
    )


def extract_and_repair_json(raw_text: str) -> Tuple[Dict[str, Any], bool]:
    cleaned = raw_text.strip()
    repaired = False

    # Strip markdown code fences if model emitted them
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned, re.IGNORECASE)
    if fence_match:
        cleaned = fence_match.group(1).strip()
        repaired = True

    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        if start > 0 or end < len(cleaned) - 1:
            repaired = True
        cleaned = cleaned[start : end + 1]

    # Remove trailing commas before } or ]
    no_trailing = re.sub(r",\s*([}\]])", r"\1", cleaned)
    if no_trailing != cleaned:
        repaired = True
        cleaned = no_trailing

    return json.loads(cleaned), repaired
