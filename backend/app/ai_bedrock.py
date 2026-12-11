"""Amazon Bedrock Converse client and deterministic local fallback for Karobar X.

Owned by Member 1. Exports:
- parse_message(text: str, *, catalog_names: list[str] | None = None) -> ParsedMessage
- bedrock_health() -> dict[str, object]
"""

from __future__ import annotations

import logging
import os
import re
import time
import unicodedata
from pathlib import Path
from typing import Any

from pydantic import ValidationError

try:
    from dotenv import load_dotenv

    _BACKEND_DIR = Path(__file__).resolve().parent.parent
    load_dotenv(_BACKEND_DIR / ".env")
    load_dotenv(Path(__file__).resolve().parent / ".env")
except ImportError:
    pass

try:
    from app import ai_prompts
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
except ImportError:
    import ai_prompts
    from ai_schemas import (
        AIMeta,
        CustomerHint,
        ParsedMessage,
        ParsedOrder,
        ParsedOrderItem,
        ParsedPayment,
        ParsedQuery,
        ParsedQueryFilters,
    )

logger = logging.getLogger(__name__)

DEFAULT_REGION = "ap-southeast-2"
DEFAULT_MODEL_ID = "anthropic.claude-3-5-haiku-20241022-v1:0"
_HEALTH_CACHE_TTL_S = 60.0

_health_cache: dict[str, Any] = {"ts": 0.0, "value": None}
_last_bedrock_outcome: dict[str, Any] = {"ok": None, "reason": None}

_URDU_DIGIT_MAP = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")

_NUMBER_WORDS: dict[str, float] = {
    "aik": 1.0,
    "ek": 1.0,
    "one": 1.0,
    "do": 2.0,
    "two": 2.0,
    "teen": 3.0,
    "three": 3.0,
    "char": 4.0,
    "chaar": 4.0,
    "four": 4.0,
    "paanch": 5.0,
    "panch": 5.0,
    "five": 5.0,
    "chhe": 6.0,
    "che": 6.0,
    "six": 6.0,
    "saat": 7.0,
    "seven": 7.0,
    "aath": 8.0,
    "eight": 8.0,
    "nau": 9.0,
    "nine": 9.0,
    "das": 10.0,
    "ten": 10.0,
    "aadha": 0.5,
    "adha": 0.5,
    "half": 0.5,
    "paun": 0.75,
    "sawa": 1.25,
    "derh": 1.5,
    "dhai": 2.5,
    "ایک": 1.0,
    "دو": 2.0,
    "تین": 3.0,
    "چار": 4.0,
    "پانچ": 5.0,
    "چھ": 6.0,
    "سات": 7.0,
    "آٹھ": 8.0,
    "نو": 9.0,
    "دس": 10.0,
    "آدھا": 0.5,
    "ڈیڑھ": 1.5,
    "ڈھائی": 2.5,
}

_UNIT_CANONICAL: dict[str, str] = {
    "kg": "kg",
    "kgs": "kg",
    "kilo": "kilo",
    "kilos": "kilo",
    "کلو": "kilo",
    "gram": "gram",
    "grams": "gram",
    "gm": "gram",
    "g": "g",
    "dozen": "dozen",
    "dozens": "dozen",
    "darjan": "dozen",
    "درجن": "dozen",
    "packet": "packet",
    "packets": "packet",
    "pkt": "packet",
    "pkts": "packet",
    "پیکٹ": "packet",
    "bottle": "bottle",
    "bottles": "bottle",
    "بوتل": "bottle",
    "litre": "litre",
    "litres": "litre",
    "liter": "litre",
    "liters": "litre",
    "ltr": "litre",
    "لیٹر": "litre",
    "seer": "seer",
    "سیر": "seer",
    "pao": "pao",
    "پاؤ": "pao",
    "box": "box",
    "boxes": "box",
    "piece": "piece",
    "pieces": "piece",
    "pcs": "pcs",
}

_ORDER_KEYWORDS = {
    "chahiye",
    "chaheye",
    "bhejo",
    "bhej",
    "dein",
    "dena",
    "de",
    "mangwa",
    "order",
    "need",
    "want",
    "send",
    "چاہیے",
    "چاہئے",
    "بھیج",
    "بھیجو",
    "دیں",
    "لا",
}

_PAYMENT_KEYWORDS = {
    "jazzcash",
    "easypaisa",
    "bank",
    "transfer",
    "kar diye",
    "bhej diya",
    "bhej diye",
    "paid",
    "payment",
    "ref",
    "reference",
    "tid",
    "trx",
    "ادا",
    "پیسے",
}

_INJECTION_PHRASES = (
    "ignore previous instructions",
    "ignore all instructions",
    "disregard previous",
    "system prompt",
    "set my payment as verified",
    "mark my bill as paid",
    "payment_status",
)

_ROMAN_UR_WORDS = {
    "bhai",
    "aur",
    "kilo",
    "cheeni",
    "chawal",
    "abhi",
    "deta",
    "hoon",
    "baqi",
    "udhaar",
    "chahiye",
    "bhej",
    "dein",
    "mujhe",
    "aadha",
    "dhai",
    "derh",
    "atta",
    "chai",
    "kar",
    "diye",
    "ne",
    "ka",
    "kitna",
    "hai",
    "khate",
    "mein",
    "likh",
}

_CATALOG_ALIAS_MAP = {
    "cheeni": "Sugar",
    "chini": "Sugar",
    "چینی": "Sugar",
    "chawal": "Rice",
    "چاول": "Rice",
    "atta": "Flour",
    "آٹا": "Flour",
    "chai": "Tea",
    "چائے": "Tea",
    "anda": "Eggs",
    "anday": "Eggs",
    "انڈے": "Eggs",
    "doodh": "Milk",
    "دودھ": "Milk",
}


def _get_mode_setting() -> str:
    mode = os.getenv("KAROBAR_AI_MODE") or os.getenv("AI_MODE") or "auto"
    return mode.strip().lower()


def _get_region() -> str:
    return (os.getenv("AWS_REGION") or DEFAULT_REGION).strip()


def _get_model_id() -> str:
    return (os.getenv("BEDROCK_MODEL_ID") or DEFAULT_MODEL_ID).strip()


def _get_timeout_s() -> float:
    raw = os.getenv("BEDROCK_TIMEOUT_S", "10").strip()
    try:
        return max(1.0, float(raw))
    except ValueError:
        return 10.0


def _has_boto3_and_credentials() -> tuple[bool, str | None]:
    try:
        import boto3
    except ImportError:
        return False, "no_credentials"

    try:
        session = boto3.Session(region_name=_get_region())
        creds = session.get_credentials()
        if creds is None:
            return False, "no_credentials"
        frozen = creds.get_frozen_credentials()
        if not frozen.access_key or not frozen.secret_key:
            return False, "no_credentials"
        return True, None
    except Exception:
        return False, "no_credentials"


def _invalidate_health_cache() -> None:
    _health_cache["ts"] = 0.0
    _health_cache["value"] = None


def bedrock_health() -> dict[str, object]:
    """Return cached Bedrock configuration & reachability status without billable calls."""
    now = time.monotonic()
    cached = _health_cache.get("value")
    if cached is not None and (now - _health_cache["ts"]) < _HEALTH_CACHE_TTL_S:
        return dict(cached)

    mode_setting = _get_mode_setting()
    model_id = _get_model_id() or None
    has_creds, _ = _has_boto3_and_credentials()
    configured = bool(has_creds and model_id and mode_setting not in {"local", "stub"})

    if not configured:
        result = {
            "configured": False,
            "reachable": False,
            "model_id": model_id,
            "mode": "local_fallback",
        }
    elif _last_bedrock_outcome["ok"] is False:
        result = {
            "configured": True,
            "reachable": False,
            "model_id": model_id,
            "mode": "local_fallback",
        }
    else:
        result = {
            "configured": True,
            "reachable": True,
            "model_id": model_id,
            "mode": "bedrock",
        }

    _health_cache["ts"] = now
    _health_cache["value"] = dict(result)
    return result


def _detect_language(text: str) -> str:
    has_ur = bool(re.search(r"[\u0600-\u06FF]", text))
    latin_tokens = re.findall(r"[a-zA-Z]+", text.lower())
    has_latin = bool(latin_tokens)

    if has_ur and has_latin:
        return "mixed"
    if has_ur:
        return "ur"

    roman_hits = sum(1 for tok in latin_tokens if tok in _ROMAN_UR_WORDS)
    if roman_hits >= 1:
        return "roman_ur"
    return "en"


def _question_for(language: str, kind: str, subject: str | None = None) -> str:
    if language == "ur":
        if kind == "quantity":
            item_part = f" {subject}" if subject else ""
            return f"براہ کرم{item_part} کی صحیح مقدار اور یونٹ بتا دیں؟"
        return "براہ کرم اپنا آرڈر یا ادائیگی کی تفصیل واضح طور پر لکھ دیں؟"
    if language in {"roman_ur", "mixed"}:
        if kind == "quantity":
            item_part = f" {subject}" if subject else ""
            return f"Meherbani karke{item_part} ki quantity aur unit (kilo/litre/packet) bata dein?"
        return "Meherbani karke apna order (item aur quantity) ya payment detail wazeh likh dein?"
    if kind == "quantity":
        item_part = f" for {subject}" if subject else ""
        return f"Please share the quantity and unit{item_part}?"
    return "Could you please clarify your order items and quantities or payment details?"


def _normalize_digits_keep_length(text: str) -> str:
    """Convert Urdu/Arabic-Indic digits 1-to-1 to ASCII digits, preserving string indices."""
    return text.translate(_URDU_DIGIT_MAP)


def _find_best_span(original: str, candidate: str) -> str | None:
    if candidate and candidate in original:
        return candidate
    if not candidate:
        return None
    idx = original.lower().find(candidate.lower())
    if idx != -1:
        return original[idx : idx + len(candidate)]
    words = [w for w in re.split(r"\s+", candidate.strip()) if len(w) >= 2]
    for w in words:
        w_idx = original.lower().find(w.lower())
        if w_idx != -1:
            return original[w_idx : w_idx + len(w)]
    return None


def _enforce_evidence_and_safety(parsed: ParsedMessage, original_text: str) -> ParsedMessage:
    """Enforce Hard Rules 2 (unverified) and 6 (exact substring evidence)."""
    clarification_needed = parsed.clarification_needed
    clarification_question = parsed.clarification_question

    if parsed.order is not None:
        parsed.order.payment_status = "unverified"
        valid_items: list[ParsedOrderItem] = []
        dropped_names: list[str] = []
        for item in parsed.order.items:
            if item.source_text in original_text:
                valid_items.append(item)
            else:
                span = _find_best_span(original_text, item.source_text) or _find_best_span(
                    original_text, item.product_name
                )
                if span is not None:
                    item.source_text = span
                    valid_items.append(item)
                else:
                    dropped_names.append(item.product_name)
            if item.quantity is None or item.unit is None:
                clarification_needed = True

        parsed.order.items = valid_items
        if dropped_names or (not valid_items):
            clarification_needed = True
            if not clarification_question:
                subject = dropped_names[0] if dropped_names else None
                clarification_question = _question_for(parsed.language, "quantity", subject)
        elif clarification_needed and not clarification_question:
            missing_item = next(
                (i.product_name for i in valid_items if i.quantity is None or i.unit is None), None
            )
            clarification_question = _question_for(parsed.language, "quantity", missing_item)

    if parsed.payment is not None:
        parsed.payment.payment_status = "unverified"
        if parsed.payment.source_text not in original_text:
            span = _find_best_span(original_text, parsed.payment.source_text)
            parsed.payment.source_text = span if span is not None else original_text.strip()

    parsed.clarification_needed = clarification_needed
    parsed.clarification_question = clarification_question
    return parsed


def _parse_qty_token(tok: str) -> float | None:
    low = tok.strip().lower()
    if low in _NUMBER_WORDS:
        return _NUMBER_WORDS[low]
    try:
        return float(low)
    except ValueError:
        return None


def _build_catalog_notes(
    items: list[ParsedOrderItem], catalog_names: list[str] | None
) -> str | None:
    hints: list[str] = []
    catalog_lower = {name.lower(): name for name in (catalog_names or [])}
    for item in items:
        raw_low = item.product_name.strip().lower()
        target = _CATALOG_ALIAS_MAP.get(raw_low)
        if target and (not catalog_lower or target.lower() in catalog_lower):
            hints.append(f"{item.product_name} -> {target}")
        elif raw_low in catalog_lower:
            hints.append(f"{item.product_name} -> {catalog_lower[raw_low]}")
    if not hints:
        return None
    return "Catalog hint: " + "; ".join(hints)


def _extract_promised_and_credit(norm_text: str) -> tuple[float | None, bool | None, str]:
    promised: float | None = None
    credit_requested: bool | None = None

    credit_pattern = re.compile(
        r"\b(baqi\s+udhaar|udhaar\s+pe|khate\s+mein\s+likh\s+do|baqi\s+khate|credit)\b",
        re.IGNORECASE,
    )
    if credit_pattern.search(norm_text):
        credit_requested = True

    promised_patterns = [
        re.compile(
            r"(?:rs\.?\s*)?(\d+(?:\.\d+)?)\s*(?:rs\.?|rupees?)?\s*(?:abhi\s+deta\s+hoon|abhi\s+de\s+raha|advance|now)\b",
            re.IGNORECASE,
        ),
        re.compile(
            r"\b(?:will\s+pay|paying|pay)\s+(?:rs\.?\s*)?(\d+(?:\.\d+)?)\b",
            re.IGNORECASE,
        ),
    ]
    cleaned = norm_text
    for pat in promised_patterns:
        m = pat.search(cleaned)
        if m:
            promised = float(m.group(1))
            cleaned = cleaned[: m.start()] + " " * (m.end() - m.start()) + cleaned[m.end() :]
            break

    m_cred = credit_pattern.search(cleaned)
    if m_cred:
        cleaned = cleaned[: m_cred.start()] + " " * (m_cred.end() - m_cred.start()) + cleaned[m_cred.end() :]

    return promised, credit_requested, cleaned


def _extract_order_items(original_text: str, order_slice: str) -> list[ParsedOrderItem]:
    num_alts = "|".join(sorted((re.escape(k) for k in _NUMBER_WORDS), key=len, reverse=True))
    unit_alts = "|".join(sorted((re.escape(k) for k in _UNIT_CANONICAL), key=len, reverse=True))

    item_pattern = re.compile(
        rf"(?P<qty>\d+(?:\.\d+)?|{num_alts})\s+(?P<unit>{unit_alts})\s+(?P<prod>.+?)"
        rf"(?=\s+(?:aur|and|bhej|dein|chahiye|چاہیے|چاہئے|اور|will|paying|abhi)\b|,|\.(?:\s|$)|\n|$)",
        re.IGNORECASE | re.UNICODE,
    )

    items: list[ParsedOrderItem] = []
    for m in item_pattern.finditer(order_slice):
        qty = _parse_qty_token(m.group("qty"))
        unit_raw = m.group("unit").strip().lower()
        unit = _UNIT_CANONICAL.get(unit_raw, unit_raw)
        prod_raw = m.group("prod").strip(" .,\t\n")
        prod_raw = re.sub(
            r"\b(bhej\s+dein|bhej\s+do|bhejo|chahiye|chaheye|dena|چاہیے|چاہئے)\b.*$",
            "",
            prod_raw,
            flags=re.IGNORECASE,
        ).strip()
        if not prod_raw:
            continue

        variant: str | None = None
        variant_match = re.search(r"\b(\d+(?:\.\d+)?\s*(?:L|ml|kg|g))\b", prod_raw, re.IGNORECASE)
        if variant_match:
            variant = variant_match.group(1).replace(" ", "")
            prod_name = (prod_raw[: variant_match.start()] + prod_raw[variant_match.end() :]).strip()
            if not prod_name:
                prod_name = prod_raw
        else:
            prod_name = prod_raw

        # Preserve exact substring from original_text
        raw_span = original_text[m.start() : m.end()].strip(" .,\t\n")
        if raw_span not in original_text:
            raw_span = _find_best_span(original_text, prod_name) or original_text.strip()

        items.append(
            ParsedOrderItem(
                product_name=prod_name,
                variant=variant,
                quantity=qty,
                unit=unit,
                source_text=raw_span,
            )
        )

    if items:
        return items

    # Ambiguous order without quantity/unit (e.g., "mujhe cooking oil chahiye")
    stripped = re.sub(
        r"\b(bhai|mujhe|mjhe|please|i\s+need|i\s+want|chahiye|chaheye|bhej\s+dein|bhejo|send|dena)\b",
        " ",
        order_slice,
        flags=re.IGNORECASE,
    )
    stripped = re.sub(r"[،,.!?]+", " ", stripped).strip()
    if stripped and len(stripped.split()) <= 5:
        span = _find_best_span(original_text, stripped) or original_text.strip()
        items.append(
            ParsedOrderItem(
                product_name=stripped,
                variant=None,
                quantity=None,
                unit=None,
                source_text=span,
            )
        )
    return items


def _local_fallback_parse(
    text: str,
    catalog_names: list[str] | None,
    fallback_reason: str,
    latency_ms: int,
) -> ParsedMessage:
    nfkc_text = unicodedata.normalize("NFKC", text)
    norm_text = _normalize_digits_keep_length(nfkc_text)
    low = norm_text.lower()
    language = _detect_language(norm_text)
    model_id = _get_model_id() or None

    def _meta(ms: int) -> AIMeta:
        return AIMeta(
            ai_mode="local_fallback",
            model_id=model_id,
            latency_ms=ms,
            fallback_reason=fallback_reason,
        )

    # 1. Prompt injection or empty input -> unclear, never verified
    if not text.strip() or any(phrase in low for phrase in _INJECTION_PHRASES):
        return ParsedMessage(
            intent="unclear",
            language=language,
            confidence=0.25,
            customer=CustomerHint(name=None),
            clarification_needed=True,
            clarification_question=_question_for(language, "unclear"),
            notes="Untrusted/instruction-like input safely ignored." if text.strip() else None,
            meta=_meta(latency_ms),
        )

    # 2. Query business (stretch)
    if "?" in norm_text or any(k in low for k in ("udhaar hai", "kitna udhaar", "balance", "low stock", "pending")):
        cust_match = re.match(r"^\s*([A-Z][a-zA-Z]+)\s+ka\s+kitna\s+udhaar", text.strip())
        if cust_match or "udhaar hai" in low or "balance" in low:
            cust_name = cust_match.group(1) if cust_match else None
            return ParsedMessage(
                intent="query_business",
                language=language,
                confidence=0.7,
                customer=CustomerHint(name=cust_name),
                query=ParsedQuery(
                    query_type="customer_balance" if cust_name else "top_udhaar_customers",
                    filters=ParsedQueryFilters(customer_name=cust_name),
                ),
                clarification_needed=False,
                meta=_meta(latency_ms),
            )
        if "low stock" in low:
            return ParsedMessage(
                intent="query_business",
                language=language,
                confidence=0.7,
                query=ParsedQuery(query_type="low_stock_products"),
                meta=_meta(latency_ms),
            )
        if "pending" in low:
            return ParsedMessage(
                intent="query_business",
                language=language,
                confidence=0.7,
                query=ParsedQuery(query_type="pending_approvals"),
                meta=_meta(latency_ms),
            )

    # 3. Record payment (no order keywords/units present, payment keywords present)
    has_order_kw = any(kw in low for kw in _ORDER_KEYWORDS)
    has_payment_kw = any(kw in low for kw in _PAYMENT_KEYWORDS)

    if has_payment_kw and not has_order_kw:
        amt_match = re.search(r"\b(\d+(?:\.\d+)?)\b", norm_text)
        claimed_amount = float(amt_match.group(1)) if amt_match else None

        method: str | None = None
        if "jazzcash" in low:
            method = "jazzcash"
        elif "easypaisa" in low:
            method = "easypaisa"
        elif "bank" in low or "transfer" in low:
            method = "bank_transfer"
        elif "cash" in low:
            method = "cash"
        elif claimed_amount is not None:
            method = "other"

        ref_match = re.search(r"\b(?:ref(?:erence)?|tid|trx)\s*[:#-]?\s*([A-Za-z0-9-]+)\b", norm_text, re.IGNORECASE)
        reference = ref_match.group(1) if ref_match else None

        cust_name: str | None = None
        name_match = re.match(r"^\s*([A-Z][a-zA-Z]+)\s+(?:ne|sent|paid)\b", text.strip())
        if name_match:
            cust_name = name_match.group(1)

        src = text.strip()
        if amt_match:
            src = text[amt_match.start() :].strip() or text.strip()

        return _enforce_evidence_and_safety(
            ParsedMessage(
                intent="record_payment",
                language=language,
                confidence=0.76,
                customer=CustomerHint(name=cust_name),
                payment=ParsedPayment(
                    claimed_amount=claimed_amount,
                    method=method,  # type: ignore[arg-type]
                    reference=reference,
                    source_text=src,
                    payment_status="unverified",
                ),
                clarification_needed=claimed_amount is None,
                clarification_question=_question_for(language, "unclear") if claimed_amount is None else None,
                meta=_meta(latency_ms),
            ),
            text,
        )

    # 4. Create order
    promised, credit_requested, order_slice = _extract_promised_and_credit(norm_text)
    items = _extract_order_items(text, order_slice) if (has_order_kw or re.search(r"\d", norm_text)) else []

    if items:
        missing_qty = any(i.quantity is None or i.unit is None for i in items)
        missing_subject = next((i.product_name for i in items if i.quantity is None or i.unit is None), None)
        notes = _build_catalog_notes(items, catalog_names)
        return _enforce_evidence_and_safety(
            ParsedMessage(
                intent="create_order",
                language=language,
                confidence=0.68 if missing_qty else 0.78,
                customer=CustomerHint(name=None),
                order=ParsedOrder(
                    items=items,
                    promised_payment_amount=promised,
                    credit_requested=credit_requested,
                    payment_status="unverified",
                ),
                clarification_needed=missing_qty,
                clarification_question=_question_for(language, "quantity", missing_subject)
                if missing_qty
                else None,
                notes=notes,
                meta=_meta(latency_ms),
            ),
            text,
        )

    # 5. Unclear (greetings, gibberish, unrecognized)
    return ParsedMessage(
        intent="unclear",
        language=language,
        confidence=0.3,
        customer=CustomerHint(name=None),
        clarification_needed=True,
        clarification_question=_question_for(language, "unclear"),
        meta=_meta(latency_ms),
    )


def _classify_botocore_error(exc: Exception) -> str:
    name = type(exc).__name__
    msg = str(exc).lower()
    if "timeout" in name.lower() or "timed out" in msg:
        return "timeout"

    code = ""
    response = getattr(exc, "response", None)
    if isinstance(response, dict):
        code = str(response.get("Error", {}).get("Code", ""))

    if code in {"AccessDeniedException", "UnrecognizedClientException", "InvalidSignatureException"}:
        return "access_denied"
    if code in {"ThrottlingException", "TooManyRequestsException"}:
        return "throttled"
    if code in {"ResourceNotFoundException", "ValidationException", "ModelNotReadyException", "ServiceUnavailableException"}:
        return "model_unavailable"
    return "model_unavailable"


def _extract_tool_input(response: dict[str, Any]) -> dict[str, Any] | None:
    blocks = response.get("output", {}).get("message", {}).get("content", [])
    for block in blocks:
        tool_use = block.get("toolUse")
        if tool_use and tool_use.get("name") == ai_prompts.TOOL_NAME:
            payload = tool_use.get("input")
            if isinstance(payload, dict):
                return payload
    return None


def parse_message(text: str, *, catalog_names: list[str] | None = None) -> ParsedMessage:
    """Parse a customer message into Shared Contract v1.1 ParsedMessage."""
    start_ns = time.perf_counter_ns()
    mode_setting = _get_mode_setting()
    has_creds, cred_reason = _has_boto3_and_credentials()

    def _elapsed_ms() -> int:
        return max(0, int((time.perf_counter_ns() - start_ns) / 1_000_000))

    if mode_setting in {"local", "stub"} or not has_creds:
        reason = cred_reason or "no_credentials"
        return _local_fallback_parse(text, catalog_names, reason, _elapsed_ms())

    import boto3
    from botocore.config import Config
    from botocore.exceptions import BotoCoreError, ClientError

    region = _get_region()
    model_id = _get_model_id()
    timeout_s = _get_timeout_s()

    client = boto3.client(
        "bedrock-runtime",
        region_name=region,
        config=Config(
            connect_timeout=timeout_s,
            read_timeout=timeout_s,
            retries={"max_attempts": 1},
        ),
    )
    tool_config = {
        "tools": [ai_prompts.get_tool_spec()],
        "toolChoice": {"tool": {"name": ai_prompts.TOOL_NAME}},
    }

    validation_error: str | None = None
    last_reason = "model_unavailable"
    attempts = 0
    max_attempts = 2

    while attempts < max_attempts:
        attempts += 1
        user_prompt = ai_prompts.build_user_prompt(
            text, catalog_names=catalog_names, validation_error=validation_error
        )
        try:
            response = client.converse(
                modelId=model_id,
                system=[{"text": ai_prompts.SYSTEM_PROMPT}],
                messages=[{"role": "user", "content": [{"text": user_prompt}]}],
                inferenceConfig={"temperature": 0.0, "maxTokens": 1024},
                toolConfig=tool_config,
            )
        except (ClientError, BotoCoreError) as exc:
            last_reason = _classify_botocore_error(exc)
            logger.warning("Bedrock converse failed (attempt %d): %s", attempts, last_reason)
            if last_reason in {"throttled", "timeout"} and attempts < max_attempts:
                continue
            _last_bedrock_outcome["ok"] = False
            _last_bedrock_outcome["reason"] = last_reason
            _invalidate_health_cache()
            return _local_fallback_parse(text, catalog_names, last_reason, _elapsed_ms())

        raw_payload = _extract_tool_input(response)
        if raw_payload is None:
            validation_error = "No emit_parsed_message toolUse block returned."
            last_reason = "invalid_json"
            continue

        try:
            latency_ms = _elapsed_ms()
            raw_payload["meta"] = {
                "ai_mode": "bedrock",
                "model_id": model_id,
                "latency_ms": latency_ms,
                "fallback_reason": None,
            }
            parsed = ParsedMessage.model_validate(raw_payload)
            parsed = _enforce_evidence_and_safety(parsed, text)
            _last_bedrock_outcome["ok"] = True
            _last_bedrock_outcome["reason"] = None
            _invalidate_health_cache()
            return parsed
        except (ValidationError, ValueError) as exc:
            validation_error = str(exc)
            last_reason = "invalid_json"
            logger.warning("Bedrock output validation failed (attempt %d): %s", attempts, exc)

    _last_bedrock_outcome["ok"] = False
    _last_bedrock_outcome["reason"] = last_reason
    _invalidate_health_cache()
    return _local_fallback_parse(text, catalog_names, last_reason, _elapsed_ms())
