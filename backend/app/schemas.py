"""FastAPI Pydantic v2 request and response schemas for Karobar X.

Imports ParsedMessage from app.ai_schemas without redefining it (Contract Rule 6).
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.ai_schemas import ParsedMessage


# ---------------------------------------------------------------------------
# Error Envelope (Contract Rule 7)
# ---------------------------------------------------------------------------
class ErrorBody(BaseModel):
    code: str
    message: str
    details: Any = None


class ErrorResponse(BaseModel):
    error: ErrorBody


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------
class AIHealthStatus(BaseModel):
    configured: bool
    reachable: bool
    model_id: str | None = None
    mode: Literal["bedrock", "local_fallback"]


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"] = "ok"
    shop_name: str
    ai: AIHealthStatus


# ---------------------------------------------------------------------------
# Products
# ---------------------------------------------------------------------------
class ProductCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    variant: str | None = Field(default=None, max_length=120)
    unit: str = Field(min_length=1, max_length=32)
    price_paisa: int = Field(ge=0)
    stock_milli: int = Field(ge=0, default=0)
    low_stock_threshold_milli: int = Field(ge=0, default=5000)
    aliases: list[str] = Field(default_factory=list)
    is_active: bool = True


class ProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    variant: str | None = Field(default=None, max_length=120)
    unit: str | None = Field(default=None, min_length=1, max_length=32)
    price_paisa: int | None = Field(default=None, ge=0)
    stock_milli: int | None = Field(default=None, ge=0)
    low_stock_threshold_milli: int | None = Field(default=None, ge=0)
    aliases: list[str] | None = None
    is_active: bool | None = None


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    variant: str | None = None
    unit: str
    price_paisa: int
    stock_milli: int
    low_stock_threshold_milli: int
    aliases: list[str]
    is_active: bool
    stock_status: Literal["in_stock", "low_stock", "out_of_stock"] = "in_stock"
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Customers
# ---------------------------------------------------------------------------
class CustomerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str | None = Field(default=None, max_length=32)
    credit_limit_paisa: int = Field(ge=0, default=500000)


class CustomerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    phone: str | None = None
    credit_limit_paisa: int
    balance_paisa: int = 0
    created_at: datetime


# ---------------------------------------------------------------------------
# UdhaarGuard
# ---------------------------------------------------------------------------
class UdhaarGuardResult(BaseModel):
    balance_before_paisa: int
    order_unpaid_paisa: int
    balance_after_paisa: int
    credit_limit_paisa: int
    level: Literal["ok", "warning", "over_limit"]
    message: str


# ---------------------------------------------------------------------------
# Process Message (Stateless Preview)
# ---------------------------------------------------------------------------
class ProcessMessageRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    customer_id: int | None = None


class ProposedOrderLine(BaseModel):
    product_id: int
    product_name: str
    variant: str | None = None
    quantity: float
    quantity_milli: int
    unit: str
    unit_price_paisa: int
    line_total_paisa: int
    stock_milli: int
    stock_ok: bool
    match_confidence: float = Field(ge=0.0, le=1.0)
    source_text: str


class ProposedOrder(BaseModel):
    lines: list[ProposedOrderLine] = Field(default_factory=list)
    total_paisa: int = 0
    promised_payment_paisa: int | None = None
    credit_requested: bool | None = None


class CandidateProduct(BaseModel):
    product_id: int
    product_name: str
    variant: str | None = None
    unit: str
    price_paisa: int
    stock_milli: int
    score: float


class UnresolvedItem(BaseModel):
    product_name: str
    variant: str | None = None
    quantity: float | None = None
    unit: str | None = None
    source_text: str
    reason: Literal["low_confidence", "unit_mismatch", "missing_quantity", "not_found"]
    message: str
    candidates: list[CandidateProduct] = Field(default_factory=list)


class ClarificationPrompt(BaseModel):
    needed: bool
    question: str | None = None


class ProcessMessageResponse(BaseModel):
    parsed: ParsedMessage
    proposed_order: ProposedOrder | None = None
    unresolved_items: list[UnresolvedItem] = Field(default_factory=list)
    clarification: ClarificationPrompt | None = None
    guard: UdhaarGuardResult | None = None
    query_result: dict[str, Any] | None = None


# ---------------------------------------------------------------------------
# Orders & Approval
# ---------------------------------------------------------------------------
class OrderLineInput(BaseModel):
    product_id: int
    quantity: float | None = Field(default=None, gt=0)
    quantity_milli: int | None = Field(default=None, gt=0)
    source_text: str | None = None

    @model_validator(mode="after")
    def resolve_quantity_milli(self) -> OrderLineInput:
        if self.quantity_milli is None and self.quantity is None:
            raise ValueError("Either quantity or quantity_milli must be provided.")
        if self.quantity_milli is None and self.quantity is not None:
            self.quantity_milli = round(self.quantity * 1000)
        if self.quantity_milli is not None and self.quantity_milli <= 0:
            raise ValueError("quantity_milli must be greater than 0.")
        return self


class OrderCreateRequest(BaseModel):
    customer_id: int
    lines: list[OrderLineInput] = Field(min_length=1)
    promised_payment_paisa: int | None = Field(default=None, ge=0)
    notes: str | None = Field(default=None, max_length=1000)


class VerifiedPaymentInput(BaseModel):
    amount_paisa: int = Field(gt=0)
    method: Literal["cash", "jazzcash", "easypaisa", "bank_transfer", "other"]
    reference: str | None = Field(default=None, max_length=120)
    idempotency_key: str = Field(min_length=1, max_length=128)


class OrderApproveRequest(BaseModel):
    verified_payment: VerifiedPaymentInput | None = None


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    product_name: str
    variant: str | None = None
    unit: str
    quantity_milli: int
    unit_price_paisa: int
    line_total_paisa: int
    source_text: str | None = None


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    customer_id: int
    order_id: int | None = None
    amount_paisa: int
    method: str
    reference: str | None = None
    idempotency_key: str
    verified_by: str
    created_at: datetime


class ConfirmationDraft(BaseModel):
    en: str
    roman_ur: str


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    customer_id: int
    customer_name: str
    status: Literal["pending_approval", "approved", "cancelled"]
    payment_status: Literal["unverified", "verified"]
    promised_payment_paisa: int | None = None
    verified_paid_paisa: int = 0
    unpaid_paisa: int = 0
    total_paisa: int
    notes: str | None = None
    created_at: datetime
    approved_at: datetime | None = None
    items: list[OrderItemOut] = Field(default_factory=list)
    payments: list[PaymentOut] = Field(default_factory=list)
    guard: UdhaarGuardResult | None = None
    confirmation_draft: ConfirmationDraft | None = None


# ---------------------------------------------------------------------------
# Payments & Ledger
# ---------------------------------------------------------------------------
class PaymentCreateRequest(BaseModel):
    customer_id: int
    amount_paisa: int = Field(gt=0)
    method: Literal["cash", "jazzcash", "easypaisa", "bank_transfer", "other"]
    reference: str | None = Field(default=None, max_length=120)
    idempotency_key: str = Field(min_length=1, max_length=128)
    allow_advance: bool = False


class LedgerEntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    customer_id: int
    order_id: int | None = None
    payment_id: int | None = None
    entry_type: Literal["debit", "credit"]
    amount_paisa: int
    description: str
    created_at: datetime


class CustomerLedgerResponse(BaseModel):
    customer_id: int
    customer_name: str
    phone: str | None = None
    balance_paisa: int
    credit_limit_paisa: int
    entries: list[LedgerEntryOut] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------
class TopDebtorOut(BaseModel):
    customer_id: int
    customer_name: str
    phone: str | None = None
    balance_paisa: int
    credit_limit_paisa: int
    utilization_pct: float


class DashboardResponse(BaseModel):
    today_date_karachi: str
    today_approved_orders: int
    today_sales_paisa: int
    pending_approvals: int
    total_udhaar_paisa: int
    low_stock_count: int
    out_of_stock_count: int
    top_debtors: list[TopDebtorOut] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Stretch: Reminder Preview
# ---------------------------------------------------------------------------
class ReminderPreviewRequest(BaseModel):
    customer_id: int


class ReminderPreviewResponse(BaseModel):
    customer_id: int
    customer_name: str
    balance_paisa: int
    en: str
    roman_ur: str


# ---------------------------------------------------------------------------
# Tamper-Evident Khata Audit Chain
# ---------------------------------------------------------------------------
class SealedAuditEntryOut(BaseModel):
    id: int
    event: str
    entity: str
    entity_id: int
    summary: str
    prev_hash_short: str
    entry_hash_short: str
    created_at: datetime


class AuditChainVerifyResponse(BaseModel):
    valid: bool
    total_entries: int
    sealed_entries: int
    head_hash: str | None = None
    broken_at_id: int | None = None
    message: str
    recent_entries: list[SealedAuditEntryOut] = Field(default_factory=list)
