from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class ReceiptExtractRequest(BaseModel):
    image_base64: str = Field(..., min_length=8)
    mime_type: str = Field(default="image/jpeg")
    envelope_names: List[str] = Field(default_factory=list)


class ReceiptLineItemOut(BaseModel):
    description: str
    quantity: float = 1.0
    unit_price: Optional[str] = None
    line_total: Optional[str] = None
    category: Optional[str] = None


class ReceiptExtractResponse(BaseModel):
    merchant_name: Optional[str] = None
    gstin: Optional[str] = None
    invoice_number: Optional[str] = None
    invoice_date: Optional[str] = None
    currency: str = "INR"
    subtotal: Optional[str] = None
    cgst: Optional[str] = None
    sgst: Optional[str] = None
    igst: Optional[str] = None
    cess: Optional[str] = None
    total_amount: Optional[str] = None
    payment_method: Optional[str] = None
    transaction_reference: Optional[str] = None
    items: List[ReceiptLineItemOut] = Field(default_factory=list)
    suggested_category: str = "Other"
    suggested_envelope: str = "Other"
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    requires_review: bool = True
    model_id: str
    latency_ms: int
    repaired_json: bool = False


class IntentParseRequest(BaseModel):
    instruction: str = Field(..., min_length=2, max_length=600)
    available_envelopes: List[str] = Field(default_factory=list)


IntentActionType = Literal[
    "ALLOCATE_ENVELOPE",
    "QUERY_CATEGORY_SPEND",
    "FILTER_EXPENSES_ABOVE",
    "QUERY_ENVELOPE_BALANCE",
    "SUMMARISE_SPENDING",
    "PREPARE_BUDGET",
    "UNKNOWN",
]


class IntentParseResponse(BaseModel):
    intent: IntentActionType = "UNKNOWN"
    amount_inr: Optional[str] = None
    threshold_inr: Optional[str] = None
    target_envelope: Optional[str] = None
    category: Optional[str] = None
    timeframe: Optional[str] = "current_month"
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    requires_confirmation: bool = True
    rationale: str = ""
    model_id: str
    latency_ms: int
