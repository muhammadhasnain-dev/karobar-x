"""Order creation, atomic BEGIN IMMEDIATE approval, invoice serialization, and templates."""

from __future__ import annotations

from sqlalchemy import select, text
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.db import utc_now
from app.exceptions import APIError
from app.models import (
    AuditLog,
    CreditLedgerEntry,
    Customer,
    Order,
    OrderItem,
    Payment,
    Product,
)
from app.schemas import (
    ConfirmationDraft,
    OrderApproveRequest,
    OrderCreateRequest,
    OrderItemOut,
    OrderOut,
    PaymentOut,
)
from app.services.audit_service import append_sealed_audit
from app.services.billing_service import compute_line_total_paisa
from app.services.ledger_service import (
    format_pkr,
    get_customer_balance_paisa,
    udhaar_guard,
)


def _build_confirmation_draft(order: Order, verified_paid_paisa: int, balance_paisa: int) -> ConfirmationDraft:
    """Template order confirmation drafts strictly from DB data (never LLM-generated)."""
    shop = settings.shop_name
    item_summary = ", ".join(
        f"{item.quantity_milli / 1000:g} {item.product.unit} {item.product.name}"
        for item in order.items
    )
    unpaid = max(0, order.total_paisa - verified_paid_paisa)

    en = (
        f"Assalam-o-Alaikum {order.customer.name},\n"
        f"{shop} — Order #{order.id} Confirmed\n\n"
        f"Items: {item_summary}\n"
        f"Total Bill: {format_pkr(order.total_paisa)}\n"
        f"Verified Paid: {format_pkr(verified_paid_paisa)}\n"
        f"Added to Udhaar: {format_pkr(unpaid)}\n"
        f"Updated Balance: {format_pkr(balance_paisa)}\n\n"
        f"Thank you for shopping with us."
    )
    roman_ur = (
        f"Assalam-o-Alaikum {order.customer.name} sahab,\n"
        f"{shop} — Order #{order.id} Confirm\n\n"
        f"Saman: {item_summary}\n"
        f"Kul Bill: {format_pkr(order.total_paisa)}\n"
        f"Wusool Shuda: {format_pkr(verified_paid_paisa)}\n"
        f"Khate Mein Udhaar: {format_pkr(unpaid)}\n"
        f"Naya Kul Udhaar: {format_pkr(balance_paisa)}\n\n"
        f"Shukriya."
    )
    return ConfirmationDraft(en=en, roman_ur=roman_ur)


def serialize_order(
    db: Session, order: Order, *, include_guard: bool = False, include_draft: bool = False
) -> OrderOut:
    verified_paid = sum(p.amount_paisa for p in order.payments)
    unpaid = max(0, order.total_paisa - verified_paid)

    guard = None
    if include_guard:
        balance_before = get_customer_balance_paisa(db, order.customer_id)
        guard = udhaar_guard(
            balance_before_paisa=balance_before,
            order_unpaid_paisa=unpaid if order.status == "pending_approval" else 0,
            credit_limit_paisa=order.customer.credit_limit_paisa,
        )

    draft = None
    if include_draft and order.status == "approved":
        current_balance = get_customer_balance_paisa(db, order.customer_id)
        draft = _build_confirmation_draft(order, verified_paid, current_balance)

    return OrderOut(
        id=order.id,
        customer_id=order.customer_id,
        customer_name=order.customer.name,
        status=order.status,
        payment_status=order.payment_status,
        promised_payment_paisa=order.promised_payment_paisa,
        verified_paid_paisa=verified_paid,
        unpaid_paisa=unpaid,
        total_paisa=order.total_paisa,
        notes=order.notes,
        created_at=order.created_at,
        approved_at=order.approved_at,
        items=[
            OrderItemOut(
                id=item.id,
                product_id=item.product_id,
                product_name=item.product.name,
                variant=item.product.variant,
                unit=item.product.unit,
                quantity_milli=item.quantity_milli,
                unit_price_paisa=item.unit_price_paisa,
                line_total_paisa=item.line_total_paisa,
                source_text=item.source_text,
            )
            for item in order.items
        ],
        payments=[PaymentOut.model_validate(p) for p in order.payments],
        guard=guard,
        confirmation_draft=draft,
    )


def _load_order_with_relations(db: Session, order_id: int) -> Order | None:
    stmt = (
        select(Order)
        .options(
            selectinload(Order.customer),
            selectinload(Order.items).selectinload(OrderItem.product),
            selectinload(Order.payments),
        )
        .where(Order.id == order_id)
        .execution_options(populate_existing=True)
    )
    return db.scalar(stmt)


def create_order(db: Session, req: OrderCreateRequest) -> OrderOut:
    """Create a pending_approval order priced strictly from DB products."""
    customer = db.get(Customer, req.customer_id)
    if customer is None:
        raise APIError(
            404, "CUSTOMER_NOT_FOUND", f"Customer #{req.customer_id} not found."
        )

    product_ids = {line.product_id for line in req.lines}
    products = {
        p.id: p
        for p in db.scalars(select(Product).where(Product.id.in_(product_ids))).all()
    }

    order_items: list[OrderItem] = []
    total_paisa = 0
    for line in req.lines:
        product = products.get(line.product_id)
        if product is None or not product.is_active:
            raise APIError(
                404,
                "PRODUCT_NOT_FOUND",
                f"Active product #{line.product_id} not found.",
            )
        qty_milli = int(line.quantity_milli)
        line_total = compute_line_total_paisa(product.price_paisa, qty_milli)
        total_paisa += line_total
        order_items.append(
            OrderItem(
                product_id=product.id,
                quantity_milli=qty_milli,
                unit_price_paisa=product.price_paisa,
                line_total_paisa=line_total,
                source_text=line.source_text,
            )
        )

    order = Order(
        customer_id=customer.id,
        status="pending_approval",
        payment_status="unverified",
        promised_payment_paisa=req.promised_payment_paisa,
        total_paisa=total_paisa,
        notes=req.notes,
        items=order_items,
    )
    db.add(order)
    db.commit()

    loaded = _load_order_with_relations(db, order.id)
    assert loaded is not None
    return serialize_order(db, loaded, include_guard=True, include_draft=False)


def approve_order(
    db: Session, order_id: int, req: OrderApproveRequest | None = None
) -> OrderOut:
    """Atomically approve an order in one BEGIN IMMEDIATE transaction.

    - Re-checks stock (409 INSUFFICIENT_STOCK rolls back completely).
    - Deducts stock once.
    - Records verified_payment if provided (unique idempotency_key).
    - Posts (total - verified_payment) as a debit to credit_ledger_entries.
    - Idempotent: calling approve again on an already-approved order returns the
      same approved order + invoice with zero duplicate deductions or ledger rows.
    """
    # Ensure we acquire an immediate SQLite write lock before any reads.
    if db.in_transaction():
        db.rollback()

    bind = db.get_bind()
    is_sqlite = bind.dialect.name == "sqlite"

    try:
        if is_sqlite:
            # Acquire SQLite reserved write lock atomically before reading state.
            db.connection().exec_driver_sql("BEGIN IMMEDIATE")

        order = _load_order_with_relations(db, order_id)
        if order is None:
            raise APIError(404, "ORDER_NOT_FOUND", f"Order #{order_id} not found.")

        if order.status == "cancelled":
            raise APIError(
                409,
                "ORDER_CANCELLED",
                f"Order #{order_id} is cancelled and cannot be approved.",
            )

        if order.status == "approved":
            # Idempotent return: no second stock deduction or ledger entry.
            db.rollback()
            loaded = _load_order_with_relations(db, order_id)
            assert loaded is not None
            return serialize_order(db, loaded, include_guard=False, include_draft=True)

        # Aggregate required stock per product_id in case duplicate lines exist
        required_by_product: dict[int, int] = {}
        for item in order.items:
            required_by_product[item.product_id] = (
                required_by_product.get(item.product_id, 0) + item.quantity_milli
            )

        shortages: list[dict[str, object]] = []
        products_by_id: dict[int, Product] = {}
        for pid, needed_milli in required_by_product.items():
            product = db.get(Product, pid)
            if product is None:
                raise APIError(
                    404, "PRODUCT_NOT_FOUND", f"Product #{pid} no longer exists."
                )
            products_by_id[pid] = product
            if product.stock_milli < needed_milli:
                shortages.append(
                    {
                        "product_id": product.id,
                        "product_name": product.name,
                        "unit": product.unit,
                        "requested_milli": needed_milli,
                        "available_milli": product.stock_milli,
                    }
                )

        if shortages:
            raise APIError(
                409,
                "INSUFFICIENT_STOCK",
                "Insufficient stock to approve this order. No stock or ledger changes were made.",
                details={"shortages": shortages},
            )

        verified_paid_paisa = 0
        vp = req.verified_payment if req is not None else None
        if vp is not None:
            if vp.amount_paisa > order.total_paisa:
                raise APIError(
                    400,
                    "OVERPAYMENT_ON_ORDER",
                    (
                        f"Verified payment ({format_pkr(vp.amount_paisa)}) exceeds order total "
                        f"({format_pkr(order.total_paisa)}). Record extra repayments via /payments."
                    ),
                )
            existing_pay = db.scalar(
                select(Payment).where(Payment.idempotency_key == vp.idempotency_key)
            )
            if existing_pay is not None:
                raise APIError(
                    409,
                    "IDEMPOTENCY_CONFLICT",
                    "This payment idempotency key has already been used.",
                )
            payment = Payment(
                customer_id=order.customer_id,
                order_id=order.id,
                amount_paisa=vp.amount_paisa,
                method=vp.method,
                reference=vp.reference,
                idempotency_key=vp.idempotency_key,
                verified_by="owner",
            )
            db.add(payment)
            db.flush()
            verified_paid_paisa = vp.amount_paisa

        # Deduct stock
        for pid, needed_milli in required_by_product.items():
            products_by_id[pid].stock_milli -= needed_milli

        # Post unpaid portion to append-only credit ledger
        unpaid_paisa = order.total_paisa - verified_paid_paisa
        if unpaid_paisa > 0:
            db.add(
                CreditLedgerEntry(
                    customer_id=order.customer_id,
                    order_id=order.id,
                    payment_id=None,
                    entry_type="debit",
                    amount_paisa=unpaid_paisa,
                    description=f"Order #{order.id} unpaid balance",
                )
            )

        order.status = "approved"
        order.payment_status = "verified" if verified_paid_paisa > 0 else "unverified"
        order.approved_at = utc_now()

        append_sealed_audit(
            db,
            event="order_approved",
            entity="order",
            entity_id=order.id,
            payload={
                "customer_id": order.customer_id,
                "total_paisa": order.total_paisa,
                "verified_paid_paisa": verified_paid_paisa,
                "unpaid_paisa": unpaid_paisa,
            },
        )

        db.commit()
    except Exception:
        db.rollback()
        raise

    loaded = _load_order_with_relations(db, order_id)
    assert loaded is not None
    return serialize_order(db, loaded, include_guard=False, include_draft=True)


def list_orders(
    db: Session, *, status: str | None = None, customer_id: int | None = None
) -> list[OrderOut]:
    stmt = (
        select(Order)
        .options(
            selectinload(Order.customer),
            selectinload(Order.items).selectinload(OrderItem.product),
            selectinload(Order.payments),
        )
        .order_by(Order.created_at.desc(), Order.id.desc())
    )
    if status:
        stmt = stmt.where(Order.status == status)
    if customer_id:
        stmt = stmt.where(Order.customer_id == customer_id)

    orders = list(db.scalars(stmt).all())
    return [serialize_order(db, o, include_guard=False, include_draft=False) for o in orders]


def get_order_invoice(db: Session, order_id: int) -> OrderOut:
    order = _load_order_with_relations(db, order_id)
    if order is None:
        raise APIError(404, "ORDER_NOT_FOUND", f"Order #{order_id} not found.")
    return serialize_order(
        db,
        order,
        include_guard=(order.status == "pending_approval"),
        include_draft=(order.status == "approved"),
    )
