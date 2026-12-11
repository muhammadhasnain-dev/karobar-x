"""Shared Contract v1.1 AI output schemas.

Owned by Member 1. The backend imports ParsedMessage from this module and never
redefines it. The AI never emits prices, stock, balances, totals, product IDs,
or SQL, and never verifies a payment (payment_status is always "unverified").
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class CustomerHint(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = None


class ParsedOrderItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_name: str
    variant: str | None = None
    quantity: float | None = None
    unit: str | None = None
    source_text: str


class ParsedOrder(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[ParsedOrderItem] = Field(default_factory=list)
    promised_payment_amount: float | None = None
    credit_requested: bool | None = None
    payment_status: Literal["unverified"] = "unverified"


class ParsedPayment(BaseModel):
    model_config = ConfigDict(extra="forbid")

    claimed_amount: float | None = None
    method: Literal["cash", "jazzcash", "easypaisa", "bank_transfer", "other"] | None = None
    reference: str | None = None
    source_text: str
    payment_status: Literal["unverified"] = "unverified"


class ParsedQueryFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    customer_name: str | None = None
    product_name: str | None = None
    period: Literal["today", "yesterday", "this_week", "this_month"] | None = None
    order_status: Literal["approved", "pending_approval"] | None = None
    limit: int | None = None


class ParsedQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query_type: Literal[
        "customer_balance",
        "top_udhaar_customers",
        "orders_by_period",
        "low_stock_products",
        "product_stock",
        "pending_approvals",
    ]
    filters: ParsedQueryFilters = Field(default_factory=ParsedQueryFilters)


class AIMeta(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ai_mode: Literal["bedrock", "local_fallback"]
    model_id: str | None = None
    latency_ms: int = Field(ge=0)
    fallback_reason: str | None = None


class ParsedMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal["1.1"] = "1.1"
    intent: Literal["create_order", "record_payment", "query_business", "unclear"]
    language: Literal["en", "roman_ur", "ur", "mixed"]
    confidence: float = Field(ge=0.0, le=1.0)
    customer: CustomerHint = Field(default_factory=CustomerHint)
    order: ParsedOrder | None = None
    payment: ParsedPayment | None = None
    query: ParsedQuery | None = None
    clarification_needed: bool = False
    clarification_question: str | None = None
    notes: str | None = None
    meta: AIMeta

    @model_validator(mode="after")
    def validate_intent_payload(self) -> ParsedMessage:
        """Rule 1: Exactly one of order/payment/query matches intent; all null for unclear."""
        expected = {
            "create_order": (self.order is not None, self.payment is None, self.query is None),
            "record_payment": (self.order is None, self.payment is not None, self.query is None),
            "query_business": (self.order is None, self.payment is None, self.query is not None),
            "unclear": (self.order is None, self.payment is None, self.query is None),
        }
        if not all(expected[self.intent]):
            raise ValueError(
                f"Payload fields must match intent '{self.intent}' "
                "(exactly one of order/payment/query non-null, or all null for unclear)."
            )
        return self
