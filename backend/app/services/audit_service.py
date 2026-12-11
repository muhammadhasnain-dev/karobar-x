"""Tamper-evident SHA-256 hash chain over audit_log ("Sealed Khata").

Every approved order and verified payment is sealed with:
  entry_hash = SHA256(prev_hash + canonical_json({event, entity, entity_id, payload}))

If any historical record in audit_log is altered or deleted, verify_audit_chain()
detects the exact broken entry immediately. Zero crypto/Web3 dependencies.
"""

from __future__ import annotations

import hashlib
import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AuditLog

GENESIS_HASH = "0" * 64


def compute_entry_hash(
    *,
    prev_hash: str,
    event: str,
    entity: str,
    entity_id: int,
    payload: dict[str, Any],
) -> str:
    """Compute deterministic SHA-256 hex digest linking this entry to prev_hash."""
    canonical = json.dumps(
        {
            "prev_hash": prev_hash,
            "event": event,
            "entity": entity,
            "entity_id": entity_id,
            "payload": payload,
        },
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _latest_entry_hash(db: Session) -> str:
    last_row = db.scalar(select(AuditLog).order_by(AuditLog.id.desc()).limit(1))
    if last_row is None or not isinstance(last_row.detail, dict):
        return GENESIS_HASH
    return str(last_row.detail.get("entry_hash") or GENESIS_HASH)


def append_sealed_audit(
    db: Session,
    *,
    event: str,
    entity: str,
    entity_id: int,
    payload: dict[str, Any],
    created_at=None,
) -> AuditLog:
    """Append a new SHA-256 sealed audit entry linked to the previous entry."""
    prev_hash = _latest_entry_hash(db)
    entry_hash = compute_entry_hash(
        prev_hash=prev_hash,
        event=event,
        entity=entity,
        entity_id=entity_id,
        payload=payload,
    )
    kwargs: dict[str, Any] = {
        "event": event,
        "entity": entity,
        "entity_id": entity_id,
        "detail": {
            "payload": payload,
            "prev_hash": prev_hash,
            "entry_hash": entry_hash,
        },
    }
    if created_at is not None:
        kwargs["created_at"] = created_at
    row = AuditLog(**kwargs)
    db.add(row)
    return row


def _describe_entry(row: AuditLog, payload: dict[str, Any]) -> str:
    if row.event == "order_approved":
        total = int(payload.get("total_paisa", 0))
        paid = int(payload.get("verified_paid_paisa", payload.get("paid_paisa", 0)))
        return f"Order #{row.entity_id} approved (Total Rs {total / 100:g}, Verified Rs {paid / 100:g})"
    if row.event == "payment_recorded":
        amt = int(payload.get("amount_paisa", 0))
        method = payload.get("method", "cash")
        return f"Verified repayment #{row.entity_id} of Rs {amt / 100:g} via {method}"
    return f"{row.event} ({row.entity} #{row.entity_id})"


def verify_audit_chain(db: Session, *, simulate_tamper: bool = False) -> dict[str, Any]:
    """Replay and cryptographically verify every sealed row in audit_log.

    When simulate_tamper=True, performs a non-destructive in-memory +Rs 100
    alteration on the first sealed entry (zero DB writes) to demonstrate
    live SHA-256 tamper detection.
    """
    rows = list(db.scalars(select(AuditLog).order_by(AuditLog.id.asc())).all())
    expected_prev = GENESIS_HASH
    valid = True
    broken_at_id: int | None = None
    broken_expected: str | None = None
    broken_recomputed: str | None = None
    sealed_count = 0
    head_hash: str | None = None
    sealed_summaries: list[dict[str, Any]] = []

    for row in rows:
        detail = row.detail if isinstance(row.detail, dict) else {}
        stored_hash = detail.get("entry_hash")
        stored_prev = detail.get("prev_hash")
        payload = detail.get("payload")

        # Skip any legacy unsealed rows gracefully while verifying all sealed entries
        if not stored_hash or not isinstance(payload, dict):
            continue

        sealed_count += 1
        check_payload = dict(payload)
        if simulate_tamper and sealed_count == 1:
            if "total_paisa" in check_payload:
                check_payload["total_paisa"] = int(check_payload["total_paisa"]) + 10000
            elif "amount_paisa" in check_payload:
                check_payload["amount_paisa"] = int(check_payload["amount_paisa"]) + 10000
            else:
                check_payload["_tampered"] = True

        recomputed = compute_entry_hash(
            prev_hash=str(stored_prev or ""),
            event=row.event,
            entity=row.entity,
            entity_id=row.entity_id,
            payload=check_payload,
        )

        if stored_prev != expected_prev or stored_hash != recomputed:
            valid = False
            if broken_at_id is None:
                broken_at_id = row.id
                broken_expected = str(stored_hash)[:12]
                broken_recomputed = recomputed[:12]

        expected_prev = str(stored_hash)
        head_hash = str(stored_hash)
        sealed_summaries.append(
            {
                "id": row.id,
                "event": row.event,
                "entity": row.entity,
                "entity_id": row.entity_id,
                "summary": _describe_entry(row, payload),
                "prev_hash_short": str(stored_prev)[:10],
                "entry_hash_short": str(stored_hash)[:12],
                "created_at": row.created_at,
            }
        )

    if sealed_count == 0:
        message = "No sealed khata entries yet. Approve an order or record a payment to start the chain."
    elif valid:
        message = f"All {sealed_count} sealed khata entries verified intact with SHA-256."
    elif simulate_tamper:
        message = (
            f"Tamper test caught alteration on Entry #{broken_at_id} (+Rs 100): "
            f"seal {broken_expected}… did not match recomputed {broken_recomputed}…. "
            "Real khata was not modified."
        )
    else:
        message = (
            f"Tampering detected at audit entry #{broken_at_id}. "
            "Stored hash does not match ledger contents."
        )

    return {
        "valid": valid,
        "total_entries": len(rows),
        "sealed_entries": sealed_count,
        "head_hash": head_hash,
        "broken_at_id": broken_at_id,
        "message": message,
        "recent_entries": list(reversed(sealed_summaries[-6:])),
    }
