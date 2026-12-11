"""Product matching, deterministic pricing, and stateless /process-message preview."""

from __future__ import annotations

from rapidfuzz import fuzz
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai_client import parse_message
from app.ai_schemas import ParsedOrderItem
from app.exceptions import APIError
from app.models import Customer, Product
from app.schemas import (
    CandidateProduct,
    ClarificationPrompt,
    ProcessMessageResponse,
    ProposedOrder,
    ProposedOrderLine,
    UnresolvedItem,
)
from app.services.ledger_service import get_customer_balance_paisa, udhaar_guard
from app.services.query_service import execute_business_query

FUZZY_MATCH_THRESHOLD = 75.0

# Same-unit linguistic normalization ONLY.
# Different measurement units (dozen/darjan, seer, pao, gram vs kg) are NEVER converted.
_UNIT_SYNONYMS: dict[str, str] = {
    "kg": "kg",
    "kilo": "kg",
    "kilos": "kg",
    "kilogram": "kg",
    "kilograms": "kg",
    "کلو": "kg",
    "liter": "liter",
    "liters": "liter",
    "litre": "liter",
    "litres": "liter",
    "l": "liter",
    "ltr": "liter",
    "pack": "pack",
    "packs": "pack",
    "packet": "pack",
    "packets": "pack",
    "piece": "piece",
    "pieces": "piece",
    "pc": "piece",
    "pcs": "piece",
    "adad": "piece",
    "bottle": "bottle",
    "bottles": "bottle",
    "box": "box",
    "boxes": "box",
    "tin": "tin",
    "tins": "tin",
    "bag": "bag",
    "bags": "bag",
    "g": "g",
    "gm": "g",
    "gram": "g",
    "grams": "g",
    "dozen": "dozen",
    "darjan": "dozen",
    "seer": "seer",
    "pao": "pao",
}


def compute_line_total_paisa(unit_price_paisa: int, quantity_milli: int) -> int:
    """Contract formula: line_total_paisa = round(unit_price_paisa * quantity_milli / 1000)."""
    return round(unit_price_paisa * quantity_milli / 1000)


def normalize_unit(unit: str | None) -> str | None:
    if not unit:
        return None
    cleaned = unit.strip().lower()
    return _UNIT_SYNONYMS.get(cleaned, cleaned)


def _product_search_terms(product: Product) -> list[str]:
    terms = [product.name.lower()]
    if product.variant:
        terms.append(f"{product.name} {product.variant}".lower())
        terms.append(product.variant.lower())
    for alias in product.aliases or []:
        if isinstance(alias, str) and alias.strip():
            terms.append(alias.strip().lower())
    return terms


def _score_product(query_text: str, product: Product) -> float:
    q = query_text.strip().lower()
    if not q:
        return 0.0
    terms = _product_search_terms(product)
    # Exact name or alias match -> 100
    for term in terms:
        if q == term:
            return 100.0
    # Fuzzy match using rapidfuzz WRatio against name, variant, and aliases
    return max((float(fuzz.WRatio(q, term)) for term in terms), default=0.0)


def _top_candidates(
    query_text: str, products: list[Product], limit: int = 3
) -> list[tuple[Product, float]]:
    scored = [(p, _score_product(query_text, p)) for p in products]
    scored.sort(key=lambda pair: (-pair[1], pair[0].id))
    return scored[:limit]


def _to_candidate_schema(product: Product, score: float) -> CandidateProduct:
    return CandidateProduct(
        product_id=product.id,
        product_name=product.name,
        variant=product.variant,
        unit=product.unit,
        price_paisa=product.price_paisa,
        stock_milli=product.stock_milli,
        score=round(score / 100.0, 3),
    )


def resolve_parsed_items(
    items: list[ParsedOrderItem], products: list[Product]
) -> tuple[list[ProposedOrderLine], list[UnresolvedItem]]:
    """Resolve AI-extracted items against active DB products with zero silent guessing."""
    proposed_lines: list[ProposedOrderLine] = []
    unresolved: list[UnresolvedItem] = []

    for item in items:
        query = (
            f"{item.product_name} {item.variant}".strip()
            if item.variant
            else item.product_name.strip()
        )
        ranked = _top_candidates(query, products, limit=3)

        if not ranked or ranked[0][1] < FUZZY_MATCH_THRESHOLD:
            unresolved.append(
                UnresolvedItem(
                    product_name=item.product_name,
                    variant=item.variant,
                    quantity=item.quantity,
                    unit=item.unit,
                    source_text=item.source_text,
                    reason="low_confidence" if ranked else "not_found",
                    message=(
                        f"Could not confidently match '{item.product_name}'. "
                        "Select the right product below."
                    ),
                    candidates=[_to_candidate_schema(p, s) for p, s in ranked],
                )
            )
            continue

        best_product, best_score = ranked[0]

        # Missing or invalid quantity
        if item.quantity is None or item.quantity <= 0:
            unresolved.append(
                UnresolvedItem(
                    product_name=item.product_name,
                    variant=item.variant,
                    quantity=item.quantity,
                    unit=item.unit,
                    source_text=item.source_text,
                    reason="missing_quantity",
                    message=(
                        f"Quantity is missing for {best_product.name} ({best_product.unit}). "
                        "Please clarify how much the customer wants."
                    ),
                    candidates=[_to_candidate_schema(p, s) for p, s in ranked],
                )
            )
            continue

        # Unit mismatch check (AI never converts units; backend asks for clarification)
        norm_item_unit = normalize_unit(item.unit)
        norm_prod_unit = normalize_unit(best_product.unit)
        if norm_item_unit is not None and norm_item_unit != norm_prod_unit:
            unresolved.append(
                UnresolvedItem(
                    product_name=item.product_name,
                    variant=item.variant,
                    quantity=item.quantity,
                    unit=item.unit,
                    source_text=item.source_text,
                    reason="unit_mismatch",
                    message=(
                        f"Customer asked for '{item.unit}', but {best_product.name} is sold in "
                        f"'{best_product.unit}'. Please confirm the quantity in {best_product.unit}."
                    ),
                    candidates=[_to_candidate_schema(best_product, best_score)],
                )
            )
            continue

        qty_milli = round(item.quantity * 1000)
        line_total = compute_line_total_paisa(best_product.price_paisa, qty_milli)
        proposed_lines.append(
            ProposedOrderLine(
                product_id=best_product.id,
                product_name=best_product.name,
                variant=best_product.variant,
                quantity=qty_milli / 1000,
                quantity_milli=qty_milli,
                unit=best_product.unit,
                unit_price_paisa=best_product.price_paisa,
                line_total_paisa=line_total,
                stock_milli=best_product.stock_milli,
                stock_ok=best_product.stock_milli >= qty_milli,
                match_confidence=round(best_score / 100.0, 3),
                source_text=item.source_text,
            )
        )

    return proposed_lines, unresolved


def process_customer_message(
    db: Session, *, text: str, customer_id: int | None = None
) -> ProcessMessageResponse:
    """Stateless preview of a customer message. Performs ZERO database writes."""
    customer: Customer | None = None
    if customer_id is not None:
        customer = db.get(Customer, customer_id)
        if customer is None:
            raise APIError(
                404, "CUSTOMER_NOT_FOUND", f"Customer #{customer_id} not found."
            )

    active_products = list(
        db.scalars(
            select(Product).where(Product.is_active.is_(True)).order_by(Product.id)
        ).all()
    )
    # Contract Rule 5: pass product NAMES only (no prices, no stock).
    catalog_names = [p.name for p in active_products]
    parsed = parse_message(text, catalog_names=catalog_names)

    proposed_order: ProposedOrder | None = None
    unresolved_items: list[UnresolvedItem] = []
    guard = None
    query_result = None

    if parsed.intent == "query_business" and parsed.query is not None:
        query_result = execute_business_query(db, parsed.query)

    if parsed.intent == "create_order" and parsed.order is not None:
        lines, unresolved_items = resolve_parsed_items(parsed.order.items, active_products)
        total_paisa = sum(line.line_total_paisa for line in lines)
        promised_paisa = (
            round(parsed.order.promised_payment_amount * 100)
            if parsed.order.promised_payment_amount is not None
            else None
        )
        proposed_order = ProposedOrder(
            lines=lines,
            total_paisa=total_paisa,
            promised_payment_paisa=promised_paisa,
            credit_requested=parsed.order.credit_requested,
        )

        # UdhaarGuard assumes full order is unpaid until owner verifies payment.
        if customer is not None:
            balance_before = get_customer_balance_paisa(db, customer.id)
            guard = udhaar_guard(
                balance_before_paisa=balance_before,
                order_unpaid_paisa=total_paisa,
                credit_limit_paisa=customer.credit_limit_paisa,
            )

    clarification_needed = parsed.clarification_needed
    clarification_question = parsed.clarification_question

    # Ask for clarification if unit mismatch occurred and AI did not already ask
    if not clarification_needed and any(
        u.reason == "unit_mismatch" for u in unresolved_items
    ):
        first_mismatch = next(
            u for u in unresolved_items if u.reason == "unit_mismatch"
        )
        clarification_needed = True
        clarification_question = first_mismatch.message

    clarification = (
        ClarificationPrompt(needed=True, question=clarification_question)
        if clarification_needed
        else None
    )

    return ProcessMessageResponse(
        parsed=parsed,
        proposed_order=proposed_order,
        unresolved_items=unresolved_items,
        clarification=clarification,
        guard=guard,
        query_result=query_result,
    )
