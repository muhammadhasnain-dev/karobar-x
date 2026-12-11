"""Stretch query_service: fixed map from ParsedQuery.query_type to parameterized SQLAlchemy queries.

Zero string-built SQL. Dates for today/yesterday/this_week/this_month are
computed in Asia/Karachi and converted to UTC for querying.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai_schemas import ParsedQuery
from app.db import KARACHI_TZ, karachi_now
from app.models import Customer, Order, Product
from app.services.ledger_service import (
    get_all_customer_balances,
    get_customer_balance_paisa,
)


def _period_utc_bounds(period: str | None) -> tuple[datetime, datetime]:
    now_pk = karachi_now()
    start_today_pk = now_pk.replace(hour=0, minute=0, second=0, microsecond=0)

    if period == "yesterday":
        start_pk = start_today_pk - timedelta(days=1)
        end_pk = start_today_pk
    elif period == "this_week":
        start_pk = start_today_pk - timedelta(days=start_today_pk.weekday())
        end_pk = now_pk + timedelta(seconds=1)
    elif period == "this_month":
        start_pk = start_today_pk.replace(day=1)
        end_pk = now_pk + timedelta(seconds=1)
    else:
        start_pk = start_today_pk
        end_pk = now_pk + timedelta(seconds=1)

    return start_pk.astimezone(timezone.utc), end_pk.astimezone(timezone.utc)


def _q_customer_balance(db: Session, query: ParsedQuery) -> dict[str, Any]:
    name = (query.filters.customer_name or "").strip()
    stmt = select(Customer)
    if name:
        stmt = stmt.where(Customer.name.ilike(f"%{name}%"))
    customers = list(db.scalars(stmt.limit(query.filters.limit or 5)).all())
    return {
        "query_type": "customer_balance",
        "results": [
            {
                "customer_id": c.id,
                "customer_name": c.name,
                "balance_paisa": get_customer_balance_paisa(db, c.id),
                "credit_limit_paisa": c.credit_limit_paisa,
            }
            for c in customers
        ],
    }


def _q_top_udhaar_customers(db: Session, query: ParsedQuery) -> dict[str, Any]:
    limit = max(1, min(query.filters.limit or 5, 20))
    balances = get_all_customer_balances(db)
    customers = {c.id: c for c in db.scalars(select(Customer)).all()}
    ranked = [
        (cid, bal) for cid, bal in balances.items() if bal > 0 and cid in customers
    ]
    ranked.sort(key=lambda pair: (-pair[1], pair[0]))
    return {
        "query_type": "top_udhaar_customers",
        "results": [
            {
                "customer_id": cid,
                "customer_name": customers[cid].name,
                "balance_paisa": bal,
                "credit_limit_paisa": customers[cid].credit_limit_paisa,
            }
            for cid, bal in ranked[:limit]
        ],
    }


def _q_orders_by_period(db: Session, query: ParsedQuery) -> dict[str, Any]:
    start_utc, end_utc = _period_utc_bounds(query.filters.period)
    stmt = select(Order).where(
        Order.created_at >= start_utc, Order.created_at < end_utc
    )
    if query.filters.order_status:
        stmt = stmt.where(Order.status == query.filters.order_status)
    orders = list(db.scalars(stmt.order_by(Order.created_at.desc())).all())
    return {
        "query_type": "orders_by_period",
        "period": query.filters.period or "today",
        "count": len(orders),
        "total_paisa": sum(o.total_paisa for o in orders),
    }


def _q_low_stock_products(db: Session, query: ParsedQuery) -> dict[str, Any]:
    limit = max(1, min(query.filters.limit or 10, 50))
    products = list(
        db.scalars(
            select(Product)
            .where(
                Product.is_active.is_(True),
                Product.stock_milli <= Product.low_stock_threshold_milli,
            )
            .order_by(Product.stock_milli.asc())
            .limit(limit)
        ).all()
    )
    return {
        "query_type": "low_stock_products",
        "results": [
            {
                "product_id": p.id,
                "product_name": p.name,
                "unit": p.unit,
                "stock_milli": p.stock_milli,
                "low_stock_threshold_milli": p.low_stock_threshold_milli,
            }
            for p in products
        ],
    }


def _q_product_stock(db: Session, query: ParsedQuery) -> dict[str, Any]:
    name = (query.filters.product_name or "").strip()
    stmt = select(Product).where(Product.is_active.is_(True))
    if name:
        stmt = stmt.where(Product.name.ilike(f"%{name}%"))
    products = list(db.scalars(stmt.limit(query.filters.limit or 5)).all())
    return {
        "query_type": "product_stock",
        "results": [
            {
                "product_id": p.id,
                "product_name": p.name,
                "unit": p.unit,
                "stock_milli": p.stock_milli,
                "price_paisa": p.price_paisa,
            }
            for p in products
        ],
    }


def _q_pending_approvals(db: Session, query: ParsedQuery) -> dict[str, Any]:
    limit = max(1, min(query.filters.limit or 10, 50))
    orders = list(
        db.scalars(
            select(Order)
            .where(Order.status == "pending_approval")
            .order_by(Order.created_at.desc())
            .limit(limit)
        ).all()
    )
    return {
        "query_type": "pending_approvals",
        "count": len(orders),
        "order_ids": [o.id for o in orders],
    }


_QUERY_DISPATCH = {
    "customer_balance": _q_customer_balance,
    "top_udhaar_customers": _q_top_udhaar_customers,
    "orders_by_period": _q_orders_by_period,
    "low_stock_products": _q_low_stock_products,
    "product_stock": _q_product_stock,
    "pending_approvals": _q_pending_approvals,
}


def execute_business_query(db: Session, query: ParsedQuery) -> dict[str, Any]:
    handler = _QUERY_DISPATCH[query.query_type]
    return handler(db, query)
