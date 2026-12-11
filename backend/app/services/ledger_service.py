"""Credit ledger, UdhaarGuard, verified repayments, and templated reminder drafts.

Rules:
- Append-only ledger: balance_paisa = SUM(debits) - SUM(credits).
- Promised payments NEVER change the balance.
- Only verified payments with an idempotency_key post a credit.
- All amounts are integer paisa.
"""

from __future__ import annotations

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.exceptions import APIError
from app.models import AuditLog, CreditLedgerEntry, Customer, Payment
from app.schemas import (
    CustomerLedgerResponse,
    LedgerEntryOut,
    ReminderPreviewResponse,
    UdhaarGuardResult,
)
from app.services.audit_service import append_sealed_audit


def format_pkr(paisa: int) -> str:
    """Format integer paisa to clean PKR display string, e.g. 'Rs 1,234' or 'Rs 1,234.50'."""
    sign = "-" if paisa < 0 else ""
    abs_p = abs(paisa)
    rupees, rem = divmod(abs_p, 100)
    if rem == 0:
        return f"{sign}Rs {rupees:,}"
    return f"{sign}Rs {rupees:,}.{rem:02d}"


def get_customer_balance_paisa(db: Session, customer_id: int) -> int:
    """Compute customer balance deterministically as SUM(debits) - SUM(credits)."""
    stmt = select(
        func.coalesce(
            func.sum(
                case(
                    (CreditLedgerEntry.entry_type == "debit", CreditLedgerEntry.amount_paisa),
                    else_=-CreditLedgerEntry.amount_paisa,
                )
            ),
            0,
        )
    ).where(CreditLedgerEntry.customer_id == customer_id)
    result = db.scalar(stmt)
    return int(result or 0)


def get_all_customer_balances(db: Session) -> dict[int, int]:
    """Return a map of customer_id -> balance_paisa for all customers with ledger activity."""
    stmt = select(
        CreditLedgerEntry.customer_id,
        func.coalesce(
            func.sum(
                case(
                    (CreditLedgerEntry.entry_type == "debit", CreditLedgerEntry.amount_paisa),
                    else_=-CreditLedgerEntry.amount_paisa,
                )
            ),
            0,
        ).label("balance"),
    ).group_by(CreditLedgerEntry.customer_id)
    return {int(row[0]): int(row[1] or 0) for row in db.execute(stmt).all()}


def udhaar_guard(
    *,
    balance_before_paisa: int,
    order_unpaid_paisa: int,
    credit_limit_paisa: int,
) -> UdhaarGuardResult:
    """Pure Python UdhaarGuard evaluation.

    Thresholds:
    - ok: balance_after < 80% of credit_limit
    - warning: 80% <= balance_after <= 100% of credit_limit
    - over_limit: balance_after > 100% of credit_limit

    Never blocks approval; informs the shopkeeper clearly in plain English.
    """
    balance_after_paisa = balance_before_paisa + order_unpaid_paisa

    if credit_limit_paisa <= 0:
        if balance_after_paisa <= 0:
            level = "ok"
            message = "No credit balance after this order."
        else:
            level = "over_limit"
            message = (
                f"Customer has no credit limit set. Balance will become "
                f"{format_pkr(balance_after_paisa)}."
            )
    else:
        ratio = balance_after_paisa / credit_limit_paisa
        pct = round(ratio * 100)
        if ratio > 1.0:
            over_by = balance_after_paisa - credit_limit_paisa
            level = "over_limit"
            message = (
                f"Over credit limit by {format_pkr(over_by)} ({pct}% of "
                f"{format_pkr(credit_limit_paisa)} limit). You may still approve if you trust this customer."
            )
        elif ratio >= 0.8:
            level = "warning"
            message = (
                f"Approaching credit limit ({pct}% of {format_pkr(credit_limit_paisa)}). "
                f"New balance will be {format_pkr(balance_after_paisa)}."
            )
        else:
            level = "ok"
            message = (
                f"Within credit limit ({pct}% of {format_pkr(credit_limit_paisa)}). "
                f"New balance will be {format_pkr(balance_after_paisa)}."
            )

    return UdhaarGuardResult(
        balance_before_paisa=balance_before_paisa,
        order_unpaid_paisa=order_unpaid_paisa,
        balance_after_paisa=balance_after_paisa,
        credit_limit_paisa=credit_limit_paisa,
        level=level,
        message=message,
    )


def record_verified_payment(
    db: Session,
    *,
    customer_id: int,
    amount_paisa: int,
    method: str,
    reference: str | None,
    idempotency_key: str,
    allow_advance: bool = False,
) -> Payment:
    """Record a standalone verified repayment with strict idempotency."""
    existing = db.scalar(
        select(Payment).where(Payment.idempotency_key == idempotency_key)
    )
    if existing is not None:
        if existing.customer_id != customer_id:
            raise APIError(
                409,
                "IDEMPOTENCY_CONFLICT",
                "This idempotency key was already used for a different customer.",
            )
        return existing

    customer = db.get(Customer, customer_id)
    if customer is None:
        raise APIError(404, "CUSTOMER_NOT_FOUND", f"Customer #{customer_id} not found.")

    current_balance = get_customer_balance_paisa(db, customer_id)
    if not allow_advance and amount_paisa > current_balance:
        raise APIError(
            409,
            "OVERPAYMENT_NOT_ALLOWED",
            (
                f"Payment of {format_pkr(amount_paisa)} exceeds current udhaar balance "
                f"of {format_pkr(current_balance)}. Enable allow_advance to record an advance."
            ),
            details={
                "balance_paisa": current_balance,
                "attempted_amount_paisa": amount_paisa,
            },
        )

    payment = Payment(
        customer_id=customer_id,
        order_id=None,
        amount_paisa=amount_paisa,
        method=method,
        reference=reference,
        idempotency_key=idempotency_key,
        verified_by="owner",
    )
    db.add(payment)
    db.flush()

    ref_suffix = f" (Ref: {reference})" if reference else ""
    db.add(
        CreditLedgerEntry(
            customer_id=customer_id,
            order_id=None,
            payment_id=payment.id,
            entry_type="credit",
            amount_paisa=amount_paisa,
            description=f"Verified repayment via {method}{ref_suffix}",
        )
    )
    append_sealed_audit(
        db,
        event="payment_recorded",
        entity="payment",
        entity_id=payment.id,
        payload={
            "customer_id": customer_id,
            "amount_paisa": amount_paisa,
            "method": method,
            "reference": reference,
            "idempotency_key": idempotency_key,
            "allow_advance": allow_advance,
        },
    )
    db.commit()
    db.refresh(payment)
    return payment


def get_customer_ledger(db: Session, customer_id: int) -> CustomerLedgerResponse:
    customer = db.get(Customer, customer_id)
    if customer is None:
        raise APIError(404, "CUSTOMER_NOT_FOUND", f"Customer #{customer_id} not found.")

    entries = list(
        db.scalars(
            select(CreditLedgerEntry)
            .where(CreditLedgerEntry.customer_id == customer_id)
            .order_by(CreditLedgerEntry.created_at.desc(), CreditLedgerEntry.id.desc())
        ).all()
    )
    balance_paisa = get_customer_balance_paisa(db, customer_id)
    return CustomerLedgerResponse(
        customer_id=customer.id,
        customer_name=customer.name,
        phone=customer.phone,
        balance_paisa=balance_paisa,
        credit_limit_paisa=customer.credit_limit_paisa,
        entries=[LedgerEntryOut.model_validate(e) for e in entries],
    )


def build_reminder_preview(db: Session, customer_id: int) -> ReminderPreviewResponse:
    """Build templated udhaar reminder drafts from DB data (never LLM-generated amounts)."""
    customer = db.get(Customer, customer_id)
    if customer is None:
        raise APIError(404, "CUSTOMER_NOT_FOUND", f"Customer #{customer_id} not found.")

    balance = get_customer_balance_paisa(db, customer_id)
    shop = settings.shop_name
    formatted = format_pkr(balance)

    if balance <= 0:
        en = (
            f"Assalam-o-Alaikum {customer.name}, your account at {shop} is completely clear "
            f"(Rs 0 due). Thank you for shopping with us."
        )
        roman_ur = (
            f"Assalam-o-Alaikum {customer.name} sahab, {shop} par aap ka khata bilkul clear hai "
            f"(Rs 0 baqi). Shukriya."
        )
    else:
        en = (
            f"Assalam-o-Alaikum {customer.name}, this is a gentle reminder from {shop}. "
            f"Your current udhaar balance is {formatted}. Please settle at your convenience. Thank you."
        )
        roman_ur = (
            f"Assalam-o-Alaikum {customer.name} sahab, {shop} ki taraf se yaad dehani hai ke "
            f"aap ke khate mein {formatted} udhaar baqi hain. Meherbani farma kar waqt milne par "
            f"adaigi kar dein. Shukriya."
        )

    return ReminderPreviewResponse(
        customer_id=customer.id,
        customer_name=customer.name,
        balance_paisa=balance,
        en=en,
        roman_ur=roman_ur,
    )
