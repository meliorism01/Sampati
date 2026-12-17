from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException

from app.config import load_settings
from app.engine import SobreQwenEngine
from app.prompts import INDIA_CATEGORIES
from app.schemas import (
    IntentParseRequest,
    IntentParseResponse,
    ReceiptExtractRequest,
    ReceiptExtractResponse,
    ReceiptLineItemOut,
)

settings = load_settings()
engine = SobreQwenEngine(settings)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    engine.initialize()
    yield


app = FastAPI(
    title="Sampati India AI & OCR Service",
    version="1.0.0",
    description="Dedicated Indian GST receipt extraction and NRI intent parsing using local Qwen3-VL-2B-Instruct weights.",
    lifespan=lifespan,
)


@app.get("/health")
def health():
    return {
        "status": "ok" if engine.is_ready else "initializing",
        "ready": engine.is_ready,
        "model_id": settings.model_id,
        "model_dir": settings.model_dir,
        "device": engine.device_used,
        "quantization": engine.quantization_used,
        "startup_ms": engine.startup_ms,
    }


def _to_dec_str(val) -> str | None:
    if val is None or val == "":
        return None
    try:
        cleaned = str(val).replace("₹", "").replace(",", "").strip()
        num = float(cleaned)
        if num < 0:
            return None
        return f"{num:.2f}"
    except Exception:
        return None


@app.post("/v1/receipts/extract", response_model=ReceiptExtractResponse)
def extract_receipt(req: ReceiptExtractRequest):
    if not engine.is_ready:
        raise HTTPException(status_code=503, detail="AI engine is not ready yet.")
    try:
        raw, latency_ms, repaired = engine.extract_receipt(
            req.image_base64, req.envelope_names
        )
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Receipt extraction failed: {exc}")

    items_out = []
    for item in raw.get("items") or []:
        if not isinstance(item, dict) or not item.get("description"):
            continue
        items_out.append(
            ReceiptLineItemOut(
                description=str(item["description"])[:160],
                quantity=float(item.get("quantity") or 1),
                unit_price=_to_dec_str(item.get("unit_price")),
                line_total=_to_dec_str(item.get("line_total")),
                category=str(item.get("category") or "Other"),
            )
        )

    conf = raw.get("confidence", 0.5)
    try:
        conf_f = max(0.0, min(1.0, float(conf)))
    except Exception:
        conf_f = 0.5

    cat = str(raw.get("suggested_category") or "Other")
    if cat not in INDIA_CATEGORIES:
        cat = "Other"

    env = str(raw.get("suggested_envelope") or cat)
    requires_review = bool(raw.get("requires_review", True)) or conf_f < 0.75

    return ReceiptExtractResponse(
        merchant_name=raw.get("merchant_name"),
        gstin=raw.get("gstin"),
        invoice_number=raw.get("invoice_number"),
        invoice_date=raw.get("invoice_date"),
        currency="INR",
        subtotal=_to_dec_str(raw.get("subtotal")),
        cgst=_to_dec_str(raw.get("cgst")),
        sgst=_to_dec_str(raw.get("sgst")),
        igst=_to_dec_str(raw.get("igst")),
        cess=_to_dec_str(raw.get("cess")),
        total_amount=_to_dec_str(raw.get("total_amount")),
        payment_method=raw.get("payment_method"),
        transaction_reference=raw.get("transaction_reference"),
        items=items_out,
        suggested_category=cat,
        suggested_envelope=env,
        confidence=conf_f,
        requires_review=requires_review,
        model_id=settings.model_id,
        latency_ms=latency_ms,
        repaired_json=repaired,
    )


@app.post("/v1/intents/parse", response_model=IntentParseResponse)
def parse_intent(req: IntentParseRequest):
    if not engine.is_ready:
        raise HTTPException(status_code=503, detail="AI engine is not ready yet.")
    try:
        raw, latency_ms = engine.parse_intent(req.instruction, req.available_envelopes)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Intent parsing failed: {exc}")

    allowed_intents = {
        "ALLOCATE_ENVELOPE",
        "QUERY_CATEGORY_SPEND",
        "FILTER_EXPENSES_ABOVE",
        "QUERY_ENVELOPE_BALANCE",
        "SUMMARISE_SPENDING",
        "PREPARE_BUDGET",
        "UNKNOWN",
    }
    intent = str(raw.get("intent") or "UNKNOWN")
    if intent not in allowed_intents:
        intent = "UNKNOWN"

    conf = raw.get("confidence", 0.5)
    try:
        conf_f = max(0.0, min(1.0, float(conf)))
    except Exception:
        conf_f = 0.5

    return IntentParseResponse(
        intent=intent,  # type: ignore[arg-type]
        amount_inr=_to_dec_str(raw.get("amount_inr")),
        threshold_inr=_to_dec_str(raw.get("threshold_inr")),
        target_envelope=raw.get("target_envelope"),
        category=raw.get("category"),
        timeframe=str(raw.get("timeframe") or "current_month"),
        confidence=conf_f,
        requires_confirmation=True,
        rationale=str(raw.get("rationale") or ""),
        model_id=settings.model_id,
        latency_ms=latency_ms,
    )
