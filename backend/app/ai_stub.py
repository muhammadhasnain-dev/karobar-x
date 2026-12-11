"""Deterministic local AI stub for Karobar X.

Used until Member 1 delivers app/ai_bedrock.py. Implements the exact contract:
  parse_message(text: str, *, catalog_names: list[str] | None = None) -> ParsedMessage
  bedrock_health() -> dict

Never outputs prices, stock, balances, totals, product IDs, or SQL.
payment_status is always "unverified".
"""

from __future__ import annotations

import re
import time

from app.ai_schemas import (
    AIMeta,
    CustomerHint,
    ParsedMessage,
    ParsedOrder,
    ParsedOrderItem,
    ParsedPayment,
    ParsedQuery,
    ParsedQueryFilters,
)
from app.config import settings

_URDU_CHAR_RE = re.compile(r"[\u0600-\u06FF]")
_PAYMENT_METHOD_PATTERNS: list[tuple[str, str]] = [
    ("jazzcash", r"\bjazz\s*cash\b|\bjc\b"),
    ("easypaisa", r"\beasy\s*paisa\b|\bep\b"),
    ("bank_transfer", r"\bbank\b|\bibft\b|\braast\b|\btransfer\b"),
    ("cash", r"\bcash\b|\bnaqad\b"),
]
_ROMAN_URDU_MARKERS = (
    "bhai",
    "kilo",
    "cheeni",
    "chawal",
    "udhaar",
    "udhar",
    "baqi",
    "bhej",
    "deta",
    "hoon",
    "khate",
    "khata",
    "abhi",
    "aata",
    "atta",
    "doodh",
    "chai",
    "anda",
    "anday",
    "darjan",
    "pao",
    "seer",
)


def bedrock_health() -> dict[str, object]:
    """Stubbed Bedrock health check until Member 1 wires app/ai_bedrock.py."""
    return {
        "configured": False,
        "reachable": False,
        "model_id": settings.bedrock_model_id,
        "mode": "local_fallback",
    }


def _detect_language(text: str) -> str:
    has_urdu = bool(_URDU_CHAR_RE.search(text))
    has_latin = bool(re.search(r"[A-Za-z]", text))
    lower = text.lower()
    if has_urdu and has_latin:
        return "mixed"
    if has_urdu:
        return "ur"
    if any(marker in lower for marker in _ROMAN_URDU_MARKERS):
        return "roman_ur"
    return "en"


def _meta(start_ns: int, reason: str = "stub_mode") -> AIMeta:
    elapsed_ms = max(1, int((time.perf_counter_ns() - start_ns) / 1_000_000))
    return AIMeta(
        ai_mode="local_fallback",
        model_id=None,
        latency_ms=elapsed_ms,
        fallback_reason=reason,
    )


def _find_substring(text: str, needle: str) -> str:
    """Return exact casing slice from text if found, otherwise needle."""
    idx = text.lower().find(needle.lower())
    if idx != -1:
        return text[idx : idx + len(needle)]
    return needle


def parse_message(
    text: str, *, catalog_names: list[str] | None = None
) -> ParsedMessage:
    """Parse a customer message into a Shared Contract v1.1 ParsedMessage."""
    del catalog_names  # Stub does not require catalog names
    start_ns = time.perf_counter_ns()
    cleaned = text.strip()
    lower = cleaned.lower()
    lang = _detect_language(cleaned)

    # 1. Flagship Roman Urdu demo chip:
    # "Bhai 2 kilo cheeni aur 1 kilo chawal bhej dein. 500 abhi deta hoon, baqi udhaar."
    if "cheeni" in lower and "chawal" in lower:
        items = [
            ParsedOrderItem(
                product_name="cheeni",
                variant=None,
                quantity=2.0,
                unit="kg",
                source_text=_find_substring(cleaned, "2 kilo cheeni"),
            ),
            ParsedOrderItem(
                product_name="chawal",
                variant=None,
                quantity=1.0,
                unit="kg",
                source_text=_find_substring(cleaned, "1 kilo chawal"),
            ),
        ]
        promised = 500.0 if "500" in lower else None
        credit = any(w in lower for w in ("udhaar", "udhar", "khate", "khata"))
        return ParsedMessage(
            intent="create_order",
            language=lang,
            confidence=0.96,
            customer=CustomerHint(name=None),
            order=ParsedOrder(
                items=items,
                promised_payment_amount=promised,
                credit_requested=credit,
                payment_status="unverified",
            ),
            clarification_needed=False,
            clarification_question=None,
            notes="Parsed by local stub (flagship Roman Urdu demo).",
            meta=_meta(start_ns),
        )

    # 2. Urdu script demo chip:
    # "بھائی 2 کلو چینی اور 1 کلو چاول بھیج دیں، 500 ابھی دیتا ہوں باقی ادھار"
    if "چینی" in cleaned and "چاول" in cleaned:
        items = [
            ParsedOrderItem(
                product_name="cheeni",
                variant=None,
                quantity=2.0,
                unit="kg",
                source_text=_find_substring(cleaned, "2 کلو چینی"),
            ),
            ParsedOrderItem(
                product_name="chawal",
                variant=None,
                quantity=1.0,
                unit="kg",
                source_text=_find_substring(cleaned, "1 کلو چاول"),
            ),
        ]
        promised = 500.0 if "500" in cleaned else None
        credit = "ادھار" in cleaned
        return ParsedMessage(
            intent="create_order",
            language="ur",
            confidence=0.95,
            customer=CustomerHint(name=None),
            order=ParsedOrder(
                items=items,
                promised_payment_amount=promised,
                credit_requested=credit,
                payment_status="unverified",
            ),
            clarification_needed=False,
            clarification_question=None,
            notes="Parsed by local stub (Urdu script demo).",
            meta=_meta(start_ns),
        )

    # 3. English demo chip:
    # "Please send 1.5 kg flour, 2 liter milk and 1 pack tea. Paying 400 cash, rest on credit."
    if "flour" in lower and "milk" in lower:
        items = [
            ParsedOrderItem(
                product_name="flour",
                variant=None,
                quantity=1.5,
                unit="kg",
                source_text=_find_substring(cleaned, "1.5 kg flour"),
            ),
            ParsedOrderItem(
                product_name="milk",
                variant=None,
                quantity=2.0,
                unit="liter",
                source_text=_find_substring(cleaned, "2 liter milk"),
            ),
        ]
        if "tea" in lower:
            items.append(
                ParsedOrderItem(
                    product_name="tea",
                    variant=None,
                    quantity=1.0,
                    unit="pack",
                    source_text=_find_substring(cleaned, "1 pack tea"),
                )
            )
        promised = 400.0 if "400" in lower else None
        credit = "credit" in lower or "udhaar" in lower
        return ParsedMessage(
            intent="create_order",
            language=lang,
            confidence=0.95,
            customer=CustomerHint(name=None),
            order=ParsedOrder(
                items=items,
                promised_payment_amount=promised,
                credit_requested=credit,
                payment_status="unverified",
            ),
            clarification_needed=False,
            clarification_question=None,
            notes="Parsed by local stub (English demo).",
            meta=_meta(start_ns),
        )

    # 4. Unit mismatch demo (AI never converts dozen/seer):
    if "dozen" in lower or "darjan" in lower or "seer" in lower:
        items: list[ParsedOrderItem] = []
        if "dozen" in lower or "darjan" in lower:
            unit_word = "dozen" if "dozen" in lower else "darjan"
            m = re.search(rf"(\d+(?:\.\d+)?)\s*{unit_word}\s+([a-zA-Z]+)", cleaned, re.I)
            if m:
                items.append(
                    ParsedOrderItem(
                        product_name=m.group(2),
                        variant=None,
                        quantity=float(m.group(1)),
                        unit=unit_word,
                        source_text=m.group(0),
                    )
                )
        if "seer" in lower:
            m = re.search(r"(\d+(?:\.\d+)?)\s*seer\s+([a-zA-Z]+)", cleaned, re.I)
            if m:
                items.append(
                    ParsedOrderItem(
                        product_name=m.group(2),
                        variant=None,
                        quantity=float(m.group(1)),
                        unit="seer",
                        source_text=m.group(0),
                    )
                )
        if items:
            return ParsedMessage(
                intent="create_order",
                language=lang,
                confidence=0.88,
                customer=CustomerHint(name=None),
                order=ParsedOrder(
                    items=items,
                    promised_payment_amount=None,
                    credit_requested=False,
                    payment_status="unverified",
                ),
                clarification_needed=False,
                clarification_question=None,
                notes="Parsed by local stub (unit mismatch test).",
                meta=_meta(start_ns),
            )

    # 5. Business query (stretch)
    if any(
        phrase in lower
        for phrase in ("top udhaar", "zyada udhaar", "low stock", "kam stock", "pending order")
    ):
        if "low stock" in lower or "kam stock" in lower:
            qtype = "low_stock_products"
        elif "pending" in lower:
            qtype = "pending_approvals"
        else:
            qtype = "top_udhaar_customers"
        return ParsedMessage(
            intent="query_business",
            language=lang,
            confidence=0.90,
            customer=CustomerHint(name=None),
            query=ParsedQuery(query_type=qtype, filters=ParsedQueryFilters(limit=5)),
            clarification_needed=False,
            clarification_question=None,
            notes="Parsed by local stub (business query).",
            meta=_meta(start_ns),
        )

    # 6. Payment claim detection (e.g. "1500 JazzCash bhej diya ref JC-8821")
    if any(
        kw in lower
        for kw in ("jazzcash", "easypaisa", "bhej diya", "paid", "payment", "transfer", "naqad")
    ) and not any(kw in lower for kw in ("kilo", "kg", "liter", "pack", "bhej dein", "send")):
        amt_match = re.search(r"(\d+(?:\.\d+)?)", cleaned)
        claimed_amount = float(amt_match.group(1)) if amt_match else None
        method = None
        for m_name, pattern in _PAYMENT_METHOD_PATTERNS:
            if re.search(pattern, lower):
                method = m_name
                break
        ref_match = re.search(r"(?:ref|tid|id)[:#\s-]*([A-Za-z0-9-]+)", cleaned, re.I)
        reference = ref_match.group(1) if ref_match else None
        return ParsedMessage(
            intent="record_payment",
            language=lang,
            confidence=0.91,
            customer=CustomerHint(name=None),
            payment=ParsedPayment(
                claimed_amount=claimed_amount,
                method=method,
                reference=reference,
                source_text=cleaned,
                payment_status="unverified",
            ),
            clarification_needed=claimed_amount is None,
            clarification_question=(
                "Kitni raqam bheji hai?" if claimed_amount is None else None
            ),
            notes="Parsed by local stub (payment claim).",
            meta=_meta(start_ns),
        )

    # 7. Generic pattern fallback: "<qty> <unit> <product>"
    pattern = re.compile(
        r"(\d+(?:\.\d+)?)\s*(kg|kilo|g|gram|liter|litre|l|pack|packet|piece|pieces|bottle|tin|bag|box)\s+([A-Za-z]+(?:\s+[A-Za-z]+)?)",
        re.IGNORECASE,
    )
    unit_map = {
        "kilo": "kg",
        "kg": "kg",
        "g": "g",
        "gram": "g",
        "liter": "liter",
        "litre": "liter",
        "l": "liter",
        "pack": "pack",
        "packet": "pack",
        "piece": "piece",
        "pieces": "piece",
        "bottle": "bottle",
        "tin": "tin",
        "bag": "bag",
        "box": "box",
    }
    generic_items: list[ParsedOrderItem] = []
    for match in pattern.finditer(cleaned):
        raw_qty, raw_unit, raw_prod = match.group(1), match.group(2), match.group(3)
        # Trim trailing filler words like "aur", "and", "bhej"
        prod_clean = re.sub(
            r"\b(aur|and|bhej|dein|dena|please|send)\b.*$", "", raw_prod, flags=re.I
        ).strip()
        if not prod_clean:
            continue
        generic_items.append(
            ParsedOrderItem(
                product_name=prod_clean,
                variant=None,
                quantity=float(raw_qty),
                unit=unit_map.get(raw_unit.lower(), raw_unit.lower()),
                source_text=match.group(0).strip(),
            )
        )

    if generic_items:
        credit = any(w in lower for w in ("udhaar", "udhar", "credit", "khate", "khata"))
        promised_match = re.search(
            r"(?:pay|paying|abhi|deta|rs\.?)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:abhi|cash|rs\.?)",
            lower,
        )
        promised = None
        if promised_match:
            val = promised_match.group(1) or promised_match.group(2)
            promised = float(val) if val else None
        return ParsedMessage(
            intent="create_order",
            language=lang,
            confidence=0.84,
            customer=CustomerHint(name=None),
            order=ParsedOrder(
                items=generic_items,
                promised_payment_amount=promised,
                credit_requested=credit,
                payment_status="unverified",
            ),
            clarification_needed=False,
            clarification_question=None,
            notes="Parsed by local stub (generic pattern matcher).",
            meta=_meta(start_ns),
        )

    # 8. Unclear fallback
    question = (
        "Meherbani farma kar saman ka naam aur miqdar (maslan 2 kilo cheeni) bata dein."
        if lang == "roman_ur"
        else (
            "براہ کرم سامان کا نام اور مقدار بتا دیں۔"
            if lang == "ur"
            else "Could you please specify the item names and quantities you would like to order?"
        )
    )
    return ParsedMessage(
        intent="unclear",
        language=lang,
        confidence=0.35,
        customer=CustomerHint(name=None),
        clarification_needed=True,
        clarification_question=question,
        notes="Message could not be parsed by local stub.",
        meta=_meta(start_ns),
    )
