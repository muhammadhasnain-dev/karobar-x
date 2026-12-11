"""SQLAlchemy 2.0 ORM models for Karobar X.

All monetary values are stored as integer paisa (*_paisa).
All quantities and stock levels are stored as integer milli-units (*_milli),
where 1000 milli-units == 1 unit. No floating-point values are persisted.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base, utc_now


class Customer(Base):
    __tablename__ = "customers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(32), unique=True, nullable=True)
    credit_limit_paisa: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    orders: Mapped[list[Order]] = relationship("Order", back_populates="customer")
    payments: Mapped[list[Payment]] = relationship("Payment", back_populates="customer")
    ledger_entries: Mapped[list[CreditLedgerEntry]] = relationship(
        "CreditLedgerEntry", back_populates="customer"
    )

    __table_args__ = (
        CheckConstraint("credit_limit_paisa >= 0", name="ck_customers_credit_limit_nonneg"),
    )


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    variant: Mapped[str | None] = mapped_column(String(120), nullable=True)
    unit: Mapped[str] = mapped_column(String(32), nullable=False)
    price_paisa: Mapped[int] = mapped_column(Integer, nullable=False)
    stock_milli: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    low_stock_threshold_milli: Mapped[int] = mapped_column(
        Integer, nullable=False, default=5000
    )
    aliases: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    __table_args__ = (
        CheckConstraint("price_paisa >= 0", name="ck_products_price_nonneg"),
        CheckConstraint("stock_milli >= 0", name="ck_products_stock_nonneg"),
        CheckConstraint(
            "low_stock_threshold_milli >= 0",
            name="ck_products_low_stock_threshold_nonneg",
        ),
        Index("ix_products_name", "name"),
    )


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    customer_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("customers.id", ondelete="RESTRICT"), nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending_approval"
    )
    payment_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="unverified"
    )
    promised_payment_paisa: Mapped[int | None] = mapped_column(Integer, nullable=True)
    total_paisa: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    approved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    customer: Mapped[Customer] = relationship("Customer", back_populates="orders")
    items: Mapped[list[OrderItem]] = relationship(
        "OrderItem", back_populates="order", cascade="all, delete-orphan"
    )
    payments: Mapped[list[Payment]] = relationship("Payment", back_populates="order")

    __table_args__ = (
        CheckConstraint(
            "status IN ('pending_approval', 'approved', 'cancelled')",
            name="ck_orders_status_valid",
        ),
        CheckConstraint(
            "payment_status IN ('unverified', 'verified')",
            name="ck_orders_payment_status_valid",
        ),
        CheckConstraint("total_paisa >= 0", name="ck_orders_total_nonneg"),
        CheckConstraint(
            "promised_payment_paisa IS NULL OR promised_payment_paisa >= 0",
            name="ck_orders_promised_nonneg",
        ),
        Index("ix_orders_customer_id", "customer_id"),
        Index("ix_orders_status", "status"),
    )


class OrderItem(Base):
    __tablename__ = "order_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    order_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False
    )
    product_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("products.id", ondelete="RESTRICT"), nullable=False
    )
    quantity_milli: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_price_paisa: Mapped[int] = mapped_column(Integer, nullable=False)
    line_total_paisa: Mapped[int] = mapped_column(Integer, nullable=False)
    source_text: Mapped[str | None] = mapped_column(Text, nullable=True)

    order: Mapped[Order] = relationship("Order", back_populates="items")
    product: Mapped[Product] = relationship("Product")

    __table_args__ = (
        CheckConstraint("quantity_milli > 0", name="ck_order_items_qty_pos"),
        CheckConstraint("unit_price_paisa >= 0", name="ck_order_items_unit_price_nonneg"),
        CheckConstraint("line_total_paisa >= 0", name="ck_order_items_line_total_nonneg"),
        Index("ix_order_items_order_id", "order_id"),
    )


class Payment(Base):
    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    customer_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("customers.id", ondelete="RESTRICT"), nullable=False
    )
    order_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("orders.id", ondelete="RESTRICT"), nullable=True
    )
    amount_paisa: Mapped[int] = mapped_column(Integer, nullable=False)
    method: Mapped[str] = mapped_column(String(32), nullable=False)
    reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    idempotency_key: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    verified_by: Mapped[str] = mapped_column(String(64), nullable=False, default="owner")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    customer: Mapped[Customer] = relationship("Customer", back_populates="payments")
    order: Mapped[Order | None] = relationship("Order", back_populates="payments")

    __table_args__ = (
        CheckConstraint("amount_paisa > 0", name="ck_payments_amount_pos"),
        CheckConstraint(
            "method IN ('cash', 'jazzcash', 'easypaisa', 'bank_transfer', 'other')",
            name="ck_payments_method_valid",
        ),
        Index("ix_payments_customer_id", "customer_id"),
    )


class CreditLedgerEntry(Base):
    __tablename__ = "credit_ledger_entries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    customer_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("customers.id", ondelete="RESTRICT"), nullable=False
    )
    order_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("orders.id", ondelete="RESTRICT"), nullable=True
    )
    payment_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("payments.id", ondelete="RESTRICT"), nullable=True
    )
    entry_type: Mapped[str] = mapped_column(String(16), nullable=False)
    amount_paisa: Mapped[int] = mapped_column(Integer, nullable=False)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    customer: Mapped[Customer] = relationship("Customer", back_populates="ledger_entries")

    __table_args__ = (
        CheckConstraint(
            "entry_type IN ('debit', 'credit')",
            name="ck_ledger_entry_type_valid",
        ),
        CheckConstraint("amount_paisa > 0", name="ck_ledger_amount_pos"),
        Index("ix_ledger_customer_id", "customer_id"),
    )


class AuditLog(Base):
    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    event: Mapped[str] = mapped_column(String(64), nullable=False)
    entity: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_id: Mapped[int] = mapped_column(Integer, nullable=False)
    detail: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    __table_args__ = (Index("ix_audit_log_entity", "entity", "entity_id"),)
