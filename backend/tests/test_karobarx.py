"""Comprehensive fast pytest suite for Karobar X backend."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker

from app.ai_schemas import (
    AIMeta,
    CustomerHint,
    ParsedMessage,
    ParsedOrder,
    ParsedOrderItem,
    ParsedPayment,
)
from app.db import create_db_engine, get_db, init_db
from app.main import app
from app.models import AuditLog, CreditLedgerEntry, Customer, Order, Payment, Product
from app.seed import seed_database
from app.services.ledger_service import udhaar_guard
from app.services.order_service import approve_order


@pytest.fixture()
def test_env(tmp_path: Path):
    """Isolated SQLite file DB per test with WAL + foreign_keys=ON."""
    db_file = tmp_path / "test_karobar.db"
    engine = create_db_engine(f"sqlite:///{db_file.as_posix()}")
    init_db(engine)
    TestingSession = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    with TestingSession() as db:
        seed_database(db)

    def _override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as client:
        yield client, TestingSession
    app.dependency_overrides.clear()
    engine.dispose()


def _meta() -> AIMeta:
    return AIMeta(
        ai_mode="local_fallback", model_id=None, latency_ms=12, fallback_reason="test"
    )


def test_end_to_end_demo_flow(test_env):
    """THE END-TO-END TEST (the demo):
    Sugar Rs 160/kg, Rice Rs 340/kg -> '2 kilo cheeni, 1 kilo chawal' = Rs 660 (66000 paisa).
    Approve with verified payment 500 (50000) -> stock reduced once, ledger debit 16000, balance 160.
    Repay 160 with a new idempotency_key -> balance 0.
    Repeat the same key -> still 0, one payment row.
    """
    client, SessionCls = test_env

    # Pick Tariq Mahmood (clean Rs 0 starting balance)
    customers = client.get("/customers").json()
    tariq = next(c for c in customers if c["name"] == "Tariq Mahmood")
    assert tariq["balance_paisa"] == 0

    products = client.get("/products").json()
    sugar = next(p for p in products if p["name"] == "Sugar")
    rice = next(p for p in products if p["name"] == "Rice")
    assert sugar["price_paisa"] == 16000
    assert rice["price_paisa"] == 34000
    sugar_stock_before = sugar["stock_milli"]
    rice_stock_before = rice["stock_milli"]

    # 1. Stateless /process-message preview
    resp = client.post(
        "/process-message",
        json={
            "text": "Bhai 2 kilo cheeni aur 1 kilo chawal bhej dein. 500 abhi deta hoon, baqi udhaar.",
            "customer_id": tariq["id"],
        },
    )
    assert resp.status_code == 200
    preview = resp.json()
    assert preview["proposed_order"]["total_paisa"] == 66000
    assert preview["proposed_order"]["promised_payment_paisa"] == 50000
    assert len(preview["proposed_order"]["lines"]) == 2
    assert preview["guard"]["level"] == "ok"

    # Verify zero DB writes from /process-message
    with SessionCls() as db:
        pending_count = db.scalar(
            select(func.count(Order.id)).where(Order.status == "pending_approval")
        )
        assert pending_count == 0

    # 2. Create pending_approval order
    create_resp = client.post(
        "/orders",
        json={
            "customer_id": tariq["id"],
            "lines": [
                {"product_id": sugar["id"], "quantity": 2},
                {"product_id": rice["id"], "quantity": 1},
            ],
            "promised_payment_paisa": 50000,
        },
    )
    assert create_resp.status_code == 201
    order = create_resp.json()
    assert order["status"] == "pending_approval"
    assert order["total_paisa"] == 66000
    assert order["guard"]["balance_after_paisa"] == 66000

    # 3. Approve with verified payment Rs 500 (50000 paisa)
    approve_resp = client.post(
        f"/orders/{order['id']}/approve",
        json={
            "verified_payment": {
                "amount_paisa": 50000,
                "method": "cash",
                "reference": "CASH-DEMO-1",
                "idempotency_key": "demo-approve-key-1",
            }
        },
    )
    assert approve_resp.status_code == 200
    approved = approve_resp.json()
    assert approved["status"] == "approved"
    assert approved["payment_status"] == "verified"
    assert approved["verified_paid_paisa"] == 50000
    assert approved["unpaid_paisa"] == 16000
    assert approved["confirmation_draft"] is not None
    assert "Rs 660" in approved["confirmation_draft"]["en"]

    # Check stock reduced once
    products_after = {p["id"]: p for p in client.get("/products").json()}
    assert products_after[sugar["id"]]["stock_milli"] == sugar_stock_before - 2000
    assert products_after[rice["id"]]["stock_milli"] == rice_stock_before - 1000

    # Check ledger debit 16000, balance Rs 160 (16000 paisa)
    ledger = client.get(f"/customers/{tariq['id']}/ledger").json()
    assert ledger["balance_paisa"] == 16000
    assert len(ledger["entries"]) == 1
    assert ledger["entries"][0]["entry_type"] == "debit"
    assert ledger["entries"][0]["amount_paisa"] == 16000

    # 4. Repay Rs 160 with a new idempotency_key -> balance 0
    repay_payload = {
        "customer_id": tariq["id"],
        "amount_paisa": 16000,
        "method": "jazzcash",
        "reference": "JC-160",
        "idempotency_key": "demo-repay-160",
    }
    repay_resp = client.post("/payments", json=repay_payload)
    assert repay_resp.status_code == 201
    ledger_zero = client.get(f"/customers/{tariq['id']}/ledger").json()
    assert ledger_zero["balance_paisa"] == 0

    # 5. Repeat same idempotency_key -> still 0, only one repayment row
    repay_repeat = client.post("/payments", json=repay_payload)
    assert repay_repeat.status_code == 201
    assert repay_repeat.json()["id"] == repay_resp.json()["id"]

    with SessionCls() as db:
        repay_rows = db.scalar(
            select(func.count(Payment.id)).where(
                Payment.idempotency_key == "demo-repay-160"
            )
        )
        assert repay_rows == 1
    assert client.get(f"/customers/{tariq['id']}/ledger").json()["balance_paisa"] == 0


def test_approve_twice_and_concurrent_approvals(test_env):
    """Approve twice -> one stock deduction, one ledger debit. Two concurrent approvals -> same."""
    client, SessionCls = test_env
    customers = client.get("/customers").json()
    usman = next(c for c in customers if c["name"] == "Usman Qureshi")
    sugar = next(p for p in client.get("/products").json() if p["name"] == "Sugar")
    stock_before = sugar["stock_milli"]

    # Sequential double approve
    order1 = client.post(
        "/orders",
        json={"customer_id": usman["id"], "lines": [{"product_id": sugar["id"], "quantity": 3}]},
    ).json()
    r1 = client.post(f"/orders/{order1['id']}/approve")
    r2 = client.post(f"/orders/{order1['id']}/approve")
    assert r1.status_code == 200 and r2.status_code == 200

    sugar_mid = next(p for p in client.get("/products").json() if p["id"] == sugar["id"])
    assert sugar_mid["stock_milli"] == stock_before - 3000

    with SessionCls() as db:
        debits = db.scalar(
            select(func.count(CreditLedgerEntry.id)).where(
                CreditLedgerEntry.order_id == order1["id"]
            )
        )
        assert debits == 1

    # Concurrent double approve with ThreadPoolExecutor
    order2 = client.post(
        "/orders",
        json={"customer_id": usman["id"], "lines": [{"product_id": sugar["id"], "quantity": 2}]},
    ).json()

    def _approve_worker() -> str:
        with SessionCls() as db:
            res = approve_order(db, order2["id"], None)
            return res.status

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(_approve_worker)
        f2 = pool.submit(_approve_worker)
        assert f1.result() == "approved"
        assert f2.result() == "approved"

    sugar_after = next(p for p in client.get("/products").json() if p["id"] == sugar["id"])
    assert sugar_after["stock_milli"] == stock_before - 5000

    with SessionCls() as db:
        debits2 = db.scalar(
            select(func.count(CreditLedgerEntry.id)).where(
                CreditLedgerEntry.order_id == order2["id"]
            )
        )
        assert debits2 == 1


def test_insufficient_stock_returns_409_and_changes_nothing(test_env):
    client, _ = test_env
    tariq = next(c for c in client.get("/customers").json() if c["name"] == "Tariq Mahmood")
    # Desi Ghee is seeded with stock_milli == 0
    desi_ghee = next(p for p in client.get("/products").json() if p["name"] == "Desi Ghee")
    assert desi_ghee["stock_milli"] == 0

    order = client.post(
        "/orders",
        json={"customer_id": tariq["id"], "lines": [{"product_id": desi_ghee["id"], "quantity": 1}]},
    ).json()

    resp = client.post(f"/orders/{order['id']}/approve")
    assert resp.status_code == 409
    body = resp.json()
    assert body["error"]["code"] == "INSUFFICIENT_STOCK"

    # Nothing changed
    still_pending = client.get(f"/orders/{order['id']}").json()
    assert still_pending["status"] == "pending_approval"
    assert client.get(f"/customers/{tariq['id']}/ledger").json()["balance_paisa"] == 0


def test_promised_payment_does_not_change_balance_verified_does(test_env):
    client, _ = test_env
    farhan = next(c for c in client.get("/customers").json() if c["name"] == "Farhan Siddiqui")
    sugar = next(p for p in client.get("/products").json() if p["name"] == "Sugar")

    # Create order for Rs 320 with promised_payment_paisa = Rs 320
    order = client.post(
        "/orders",
        json={
            "customer_id": farhan["id"],
            "lines": [{"product_id": sugar["id"], "quantity": 2}],
            "promised_payment_paisa": 32000,
        },
    ).json()

    # Approve WITHOUT verified_payment -> full Rs 320 goes to udhaar
    approved = client.post(f"/orders/{order['id']}/approve").json()
    assert approved["payment_status"] == "unverified"
    assert client.get(f"/customers/{farhan['id']}/ledger").json()["balance_paisa"] == 32000

    # Now record verified payment -> balance drops to 0
    pay = client.post(
        "/payments",
        json={
            "customer_id": farhan["id"],
            "amount_paisa": 32000,
            "method": "easypaisa",
            "reference": "EP-320",
            "idempotency_key": "verified-pay-320",
        },
    )
    assert pay.status_code == 201
    assert client.get(f"/customers/{farhan['id']}/ledger").json()["balance_paisa"] == 0


def test_fractional_quantity_integer_math(test_env):
    client, _ = test_env
    zainab = next(c for c in client.get("/customers").json() if c["name"] == "Zainab Malik")
    flour = next(p for p in client.get("/products").json() if p["name"] == "Flour")
    assert flour["price_paisa"] == 13500  # Rs 135 / kg

    # 0.5 kg of Rs 135/kg = Rs 67.50 = 6750 paisa (exact integer math!)
    order = client.post(
        "/orders",
        json={
            "customer_id": zainab["id"],
            "lines": [{"product_id": flour["id"], "quantity": 0.5}],
        },
    ).json()
    assert order["items"][0]["quantity_milli"] == 500
    assert order["items"][0]["line_total_paisa"] == 6750
    assert order["total_paisa"] == 6750


def test_udhaar_guard_thresholds():
    # Limit Rs 1,000 (100000 paisa)
    g_ok = udhaar_guard(
        balance_before_paisa=20000, order_unpaid_paisa=50000, credit_limit_paisa=100000
    )
    assert g_ok.level == "ok"  # 70% < 80%
    assert g_ok.balance_after_paisa == 70000

    g_warn = udhaar_guard(
        balance_before_paisa=50000, order_unpaid_paisa=30000, credit_limit_paisa=100000
    )
    assert g_warn.level == "warning"  # 80%
    assert g_warn.balance_after_paisa == 80000

    g_warn_edge = udhaar_guard(
        balance_before_paisa=50000, order_unpaid_paisa=50000, credit_limit_paisa=100000
    )
    assert g_warn_edge.level == "warning"  # 100%

    g_over = udhaar_guard(
        balance_before_paisa=50000, order_unpaid_paisa=50100, credit_limit_paisa=100000
    )
    assert g_over.level == "over_limit"  # 100.1%

    g_zero_limit = udhaar_guard(
        balance_before_paisa=0, order_unpaid_paisa=1000, credit_limit_paisa=0
    )
    assert g_zero_limit.level == "over_limit"


def test_process_message_mocked_scenarios(test_env, monkeypatch):
    """Test /process-message with mocked parse_message:
    order, unresolved item, unit mismatch, payment, unclear.
    """
    client, _ = test_env
    import app.services.billing_service as billing_mod

    # 1. Valid order + unresolved item + unit mismatch in one pass
    def _mock_mixed(text: str, *, catalog_names=None):
        return ParsedMessage(
            intent="create_order",
            language="roman_ur",
            confidence=0.92,
            customer=CustomerHint(name=None),
            order=ParsedOrder(
                items=[
                    ParsedOrderItem(
                        product_name="cheeni",
                        quantity=1.5,
                        unit="kg",
                        source_text="1.5 kg cheeni",
                    ),
                    ParsedOrderItem(
                        product_name="xyzqwerty_unknown",
                        quantity=2,
                        unit="pack",
                        source_text="2 pack xyzqwerty_unknown",
                    ),
                    ParsedOrderItem(
                        product_name="Eggs",
                        quantity=1,
                        unit="dozen",
                        source_text="1 dozen eggs",
                    ),
                ],
                promised_payment_amount=None,
                credit_requested=False,
                payment_status="unverified",
            ),
            meta=_meta(),
        )

    monkeypatch.setattr(billing_mod, "parse_message", _mock_mixed)
    r = client.post("/process-message", json={"text": "1.5 kg cheeni, 2 pack xyz, 1 dozen eggs"})
    assert r.status_code == 200
    data = r.json()
    assert len(data["proposed_order"]["lines"]) == 1
    assert data["proposed_order"]["lines"][0]["line_total_paisa"] == 24000
    reasons = {u["reason"] for u in data["unresolved_items"]}
    assert "low_confidence" in reasons
    assert "unit_mismatch" in reasons
    low_conf = next(u for u in data["unresolved_items"] if u["reason"] == "low_confidence")
    assert len(low_conf["candidates"]) == 3
    assert data["clarification"]["needed"] is True

    # 2. Payment intent
    def _mock_payment(text: str, *, catalog_names=None):
        return ParsedMessage(
            intent="record_payment",
            language="roman_ur",
            confidence=0.94,
            payment=ParsedPayment(
                claimed_amount=1500,
                method="jazzcash",
                reference="JC-991",
                source_text=text,
                payment_status="unverified",
            ),
            meta=_meta(),
        )

    monkeypatch.setattr(billing_mod, "parse_message", _mock_payment)
    r_pay = client.post("/process-message", json={"text": "1500 jazzcash bhej diya JC-991"})
    assert r_pay.status_code == 200
    assert r_pay.json()["parsed"]["intent"] == "record_payment"
    assert r_pay.json()["proposed_order"] is None

    # 3. Unclear intent
    def _mock_unclear(text: str, *, catalog_names=None):
        return ParsedMessage(
            intent="unclear",
            language="en",
            confidence=0.2,
            clarification_needed=True,
            clarification_question="Please specify items and quantities.",
            meta=_meta(),
        )

    monkeypatch.setattr(billing_mod, "parse_message", _mock_unclear)
    r_unc = client.post("/process-message", json={"text": "hello bhai"})
    assert r_unc.status_code == 200
    assert r_unc.json()["parsed"]["intent"] == "unclear"
    assert r_unc.json()["clarification"]["needed"] is True


def test_dashboard_health_and_stretch_reminders(test_env):
    client, _ = test_env

    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"
    assert "ai" in h.json()

    d = client.get("/dashboard")
    assert d.status_code == 200
    dash = d.json()
    assert dash["low_stock_count"] == 2
    assert dash["out_of_stock_count"] == 1
    assert dash["total_udhaar_paisa"] > 0
    assert len(dash["top_debtors"]) == 3

    bilal = next(c for c in client.get("/customers").json() if c["name"] == "Bilal Ahmed")
    rem = client.post("/reminders/preview", json={"customer_id": bilal["id"]})
    assert rem.status_code == 200
    assert "Bilal Ahmed" in rem.json()["en"]
    assert "Rs 2,650" in rem.json()["roman_ur"]


def test_tamper_evident_audit_chain_detects_tampering(test_env):
    """SHA-256 sealed khata chain verifies intact and catches 1-paisa tampering."""
    client, SessionCls = test_env

    # Initial seeded chain should be valid
    initial = client.get("/audit/verify").json()
    assert initial["valid"] is True
    assert initial["sealed_entries"] == 4
    assert initial["head_hash"] is not None

    # Approve a new order -> chain grows and stays valid
    tariq = next(c for c in client.get("/customers").json() if c["name"] == "Tariq Mahmood")
    sugar = next(p for p in client.get("/products").json() if p["name"] == "Sugar")
    order = client.post(
        "/orders",
        json={"customer_id": tariq["id"], "lines": [{"product_id": sugar["id"], "quantity": 1}]},
    ).json()
    assert client.post(f"/orders/{order['id']}/approve").status_code == 200

    after_approve = client.get("/audit/verify").json()
    assert after_approve["valid"] is True
    assert after_approve["sealed_entries"] == 5
    assert after_approve["head_hash"] != initial["head_hash"]

    # Tamper with 1 paisa directly in SQLite audit_log -> verification must fail!
    with SessionCls() as db:
        first_row = db.scalar(select(AuditLog).order_by(AuditLog.id.asc()).limit(1))
        assert first_row is not None
        tampered = dict(first_row.detail)
        tampered_payload = dict(tampered["payload"])
        tampered_payload["total_paisa"] = int(tampered_payload["total_paisa"]) + 1
        tampered["payload"] = tampered_payload
        first_row.detail = tampered
        tampered_id = first_row.id
        db.commit()

    broken = client.get("/audit/verify").json()
    assert broken["valid"] is False
    assert broken["broken_at_id"] == tampered_id
