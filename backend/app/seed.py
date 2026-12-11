"""Idempotent SYNTHETIC seed script for Karobar X ("Demo General Store").

All customers, phone numbers (03XX-0000XXX), products, orders, and ledger entries
are 100% fictional and synthetic for demonstration purposes only.
Re-running this script never duplicates data.
"""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import SessionLocal, init_db, utc_now
from app.models import (
    CreditLedgerEntry,
    Customer,
    Order,
    OrderItem,
    Payment,
    Product,
)
from app.services.audit_service import append_sealed_audit

# ---------------------------------------------------------------------------
# SYNTHETIC DATA: Demo General Store (25 Products)
# - Prices in integer paisa (100 paisa = Rs 1)
# - Stock in integer milli-units (1000 = 1 unit)
# - Includes 2 low-stock products and 1 out-of-stock product
# ---------------------------------------------------------------------------
SYNTHETIC_PRODUCTS: list[dict] = [
    # Core demo items
    {
        "name": "Sugar",
        "variant": "White Refined",
        "unit": "kg",
        "price_paisa": 16000,  # Rs 160 / kg
        "stock_milli": 50000,  # 50 kg
        "low_stock_threshold_milli": 10000,
        "aliases": ["cheeni", "chini", "shakkar", "چینی"],
    },
    {
        "name": "Rice",
        "variant": "Super Kernel Basmati",
        "unit": "kg",
        "price_paisa": 34000,  # Rs 340 / kg
        "stock_milli": 40000,  # 40 kg
        "low_stock_threshold_milli": 10000,
        "aliases": ["chawal", "basmati", "chaval", "چاول"],
    },
    {
        "name": "Flour",
        "variant": "Chakki Whole Wheat",
        "unit": "kg",
        "price_paisa": 13500,  # Rs 135 / kg
        "stock_milli": 80000,  # 80 kg
        "low_stock_threshold_milli": 15000,
        "aliases": ["atta", "aata", "chakki atta", "آٹا"],
    },
    {
        "name": "Tea",
        "variant": "Tapal Danedar 190g",
        "unit": "pack",
        "price_paisa": 36000,  # Rs 360 / pack
        "stock_milli": 25000,
        "low_stock_threshold_milli": 5000,
        "aliases": ["chai", "patti", "tapal", "danedar", "چائے"],
    },
    {
        "name": "Milk",
        "variant": "Olpers Full Cream 1L",
        "unit": "liter",
        "price_paisa": 29000,  # Rs 290 / liter
        "stock_milli": 36000,
        "low_stock_threshold_milli": 8000,
        "aliases": ["doodh", "dudh", "olpers", "دودھ"],
    },
    {
        "name": "Eggs",
        "variant": "Farm Fresh",
        "unit": "piece",
        "price_paisa": 3000,  # Rs 30 / piece
        "stock_milli": 120000,  # 120 pieces
        "low_stock_threshold_milli": 24000,
        "aliases": ["anda", "anday", "egg", "انڈے"],
    },
    # Low-stock item #1 (3 <= 5)
    {
        "name": "Cooking Oil",
        "variant": "Dalda 1L Pouch",
        "unit": "liter",
        "price_paisa": 54000,  # Rs 540 / liter
        "stock_milli": 3000,  # LOW STOCK
        "low_stock_threshold_milli": 5000,
        "aliases": ["oil", "tel", "tail", "dalda", "تیل"],
    },
    # Low-stock item #2 (2 <= 5)
    {
        "name": "Banaspati Ghee",
        "variant": "Dalda 1kg",
        "unit": "kg",
        "price_paisa": 55000,  # Rs 550 / kg
        "stock_milli": 2000,  # LOW STOCK
        "low_stock_threshold_milli": 5000,
        "aliases": ["ghee", "banaspati", "گھی"],
    },
    # Out-of-stock item #1 (0)
    {
        "name": "Desi Ghee",
        "variant": "Pure 1kg Tin",
        "unit": "tin",
        "price_paisa": 240000,  # Rs 2,400 / tin
        "stock_milli": 0,  # OUT OF STOCK
        "low_stock_threshold_milli": 3000,
        "aliases": ["asli ghee", "desi ghi", "دیسی گھی"],
    },
    # Pulses & staples
    {
        "name": "Daal Chana",
        "variant": "Split Bengal Gram",
        "unit": "kg",
        "price_paisa": 28000,
        "stock_milli": 22000,
        "low_stock_threshold_milli": 5000,
        "aliases": ["chana daal", "dal chana", "دال چنا"],
    },
    {
        "name": "Daal Masoor",
        "variant": "Red Lentils",
        "unit": "kg",
        "price_paisa": 31000,
        "stock_milli": 18000,
        "low_stock_threshold_milli": 5000,
        "aliases": ["masoor daal", "dal masoor", "مسور"],
    },
    {
        "name": "Daal Moong",
        "variant": "Washed Yellow",
        "unit": "kg",
        "price_paisa": 32000,
        "stock_milli": 15000,
        "low_stock_threshold_milli": 5000,
        "aliases": ["moong daal", "mong dal", "مونگ"],
    },
    {
        "name": "Besan",
        "variant": "Gram Flour",
        "unit": "kg",
        "price_paisa": 30000,
        "stock_milli": 14000,
        "low_stock_threshold_milli": 4000,
        "aliases": ["gram flour", "baisan", "بیسن"],
    },
    {
        "name": "Salt",
        "variant": "National Iodized 800g",
        "unit": "pack",
        "price_paisa": 7000,
        "stock_milli": 45000,
        "low_stock_threshold_milli": 10000,
        "aliases": ["namak", "nimak", "نمک"],
    },
    {
        "name": "Red Chili Powder",
        "variant": "National 200g",
        "unit": "pack",
        "price_paisa": 24000,
        "stock_milli": 20000,
        "low_stock_threshold_milli": 5000,
        "aliases": ["lal mirch", "mirch", "chili", "لال مرچ"],
    },
    {
        "name": "Turmeric Powder",
        "variant": "National 100g",
        "unit": "pack",
        "price_paisa": 13000,
        "stock_milli": 18000,
        "low_stock_threshold_milli": 5000,
        "aliases": ["haldi", "turmeric", "ہلدی"],
    },
    {
        "name": "Biryani Masala",
        "variant": "Shan 60g",
        "unit": "box",
        "price_paisa": 14000,
        "stock_milli": 30000,
        "low_stock_threshold_milli": 6000,
        "aliases": ["shan biryani", "masala", "بریانی مصالحہ"],
    },
    # Bakery & Breakfast
    {
        "name": "Bread",
        "variant": "Dawn Large Milky",
        "unit": "pack",
        "price_paisa": 22000,
        "stock_milli": 16000,
        "low_stock_threshold_milli": 4000,
        "aliases": ["double roti", "roti", "dawn bread", "ڈبل روٹی"],
    },
    {
        "name": "Rusk",
        "variant": "Cake Rusk Family Pack",
        "unit": "pack",
        "price_paisa": 26000,
        "stock_milli": 12000,
        "low_stock_threshold_milli": 3000,
        "aliases": ["papa", "cake rusk", "رسک"],
    },
    {
        "name": "Biscuits",
        "variant": "Sooper Half Roll",
        "unit": "pack",
        "price_paisa": 6000,
        "stock_milli": 50000,
        "low_stock_threshold_milli": 10000,
        "aliases": ["sooper", "biscuit", "بسکٹ"],
    },
    # Beverages & Household
    {
        "name": "Mineral Water",
        "variant": "Nestle 1.5L",
        "unit": "bottle",
        "price_paisa": 11000,
        "stock_milli": 48000,
        "low_stock_threshold_milli": 12000,
        "aliases": ["paani", "pani", "water", "nestle", "پانی"],
    },
    {
        "name": "Soft Drink",
        "variant": "Cola Next 1.5L",
        "unit": "bottle",
        "price_paisa": 18000,
        "stock_milli": 30000,
        "low_stock_threshold_milli": 8000,
        "aliases": ["cold drink", "cola", "bottle", "بوتل"],
    },
    {
        "name": "Bath Soap",
        "variant": "Lifebuoy Total 115g",
        "unit": "piece",
        "price_paisa": 12000,
        "stock_milli": 35000,
        "low_stock_threshold_milli": 8000,
        "aliases": ["sabun", "soap", "lifebuoy", "صابن"],
    },
    {
        "name": "Washing Powder",
        "variant": "Surf Excel 500g",
        "unit": "pack",
        "price_paisa": 32000,
        "stock_milli": 20000,
        "low_stock_threshold_milli": 5000,
        "aliases": ["surf", "detergent", "سرف"],
    },
    {
        "name": "Dishwash Bar",
        "variant": "Lemon Max Long Bar",
        "unit": "piece",
        "price_paisa": 8500,
        "stock_milli": 28000,
        "low_stock_threshold_milli": 6000,
        "aliases": ["lemon max", "bartan sabun", "لیموں میکس"],
    },
]

# ---------------------------------------------------------------------------
# SYNTHETIC DATA: 8 Customers (Fake phones 03XX-0000XXX)
# ---------------------------------------------------------------------------
SYNTHETIC_CUSTOMERS: list[dict] = [
    {
        "name": "Tariq Mahmood",
        "phone": "0300-0000101",
        "credit_limit_paisa": 500000,  # Rs 5,000 (will have Rs 0 balance - clean demo)
    },
    {
        "name": "Bilal Ahmed",
        "phone": "0301-0000102",
        "credit_limit_paisa": 300000,  # Rs 3,000 (will have Rs 2,650 udhaar -> 88% near limit!)
    },
    {
        "name": "Rashid Khan",
        "phone": "0302-0000103",
        "credit_limit_paisa": 500000,  # Rs 5,000 (will have Rs 1,800 udhaar)
    },
    {
        "name": "Sadia Bibi",
        "phone": "0303-0000104",
        "credit_limit_paisa": 250000,  # Rs 2,500 (will have Rs 950 udhaar)
    },
    {
        "name": "Usman Qureshi",
        "phone": "0304-0000105",
        "credit_limit_paisa": 400000,  # Rs 4,000 (Rs 0 balance)
    },
    {
        "name": "Haji Nawaz",
        "phone": "0305-0000106",
        "credit_limit_paisa": 1000000,  # Rs 10,000 (Rs 0 balance)
    },
    {
        "name": "Farhan Siddiqui",
        "phone": "0306-0000107",
        "credit_limit_paisa": 350000,  # Rs 3,500 (Rs 0 balance)
    },
    {
        "name": "Zainab Malik",
        "phone": "0307-0000108",
        "credit_limit_paisa": 200000,  # Rs 2,000 (Rs 0 balance)
    },
]


def _seed_approved_order(
    db: Session,
    *,
    seed_tag: str,
    customer: Customer,
    items_spec: list[tuple[Product, int]],  # (product, quantity_milli)
    paid_paisa: int,
    payment_method: str,
    days_ago: int,
) -> None:
    """Insert a synthetic approved order, payment, and ledger entries if not already seeded."""
    existing = db.scalar(select(Order).where(Order.notes == seed_tag))
    if existing is not None:
        return

    ts = utc_now() - timedelta(days=days_ago)
    total_paisa = 0
    order_items: list[OrderItem] = []

    for product, qty_milli in items_spec:
        line_total = round(product.price_paisa * qty_milli / 1000)
        total_paisa += line_total
        order_items.append(
            OrderItem(
                product_id=product.id,
                quantity_milli=qty_milli,
                unit_price_paisa=product.price_paisa,
                line_total_paisa=line_total,
                source_text=f"SYNTHETIC SEED: {qty_milli / 1000:g} {product.unit} {product.name}",
            )
        )

    unpaid_paisa = total_paisa - paid_paisa
    order = Order(
        customer_id=customer.id,
        status="approved",
        payment_status="verified" if paid_paisa >= total_paisa else "unverified",
        promised_payment_paisa=paid_paisa if paid_paisa > 0 else None,
        total_paisa=total_paisa,
        notes=seed_tag,
        created_at=ts,
        approved_at=ts,
        items=order_items,
    )
    db.add(order)
    db.flush()

    if paid_paisa > 0:
        payment = Payment(
            customer_id=customer.id,
            order_id=order.id,
            amount_paisa=paid_paisa,
            method=payment_method,
            reference=f"SYNTH-{order.id}",
            idempotency_key=f"seed-pay-{seed_tag}",
            verified_by="owner",
            created_at=ts,
        )
        db.add(payment)
        db.flush()

    if unpaid_paisa > 0:
        db.add(
            CreditLedgerEntry(
                customer_id=customer.id,
                order_id=order.id,
                payment_id=None,
                entry_type="debit",
                amount_paisa=unpaid_paisa,
                description=f"Order #{order.id} unpaid balance (SYNTHETIC)",
                created_at=ts,
            )
        )

    append_sealed_audit(
        db,
        event="order_approved",
        entity="order",
        entity_id=order.id,
        payload={
            "source": "synthetic_seed",
            "total_paisa": total_paisa,
            "paid_paisa": paid_paisa,
            "unpaid_paisa": unpaid_paisa,
        },
        created_at=ts,
    )
    db.flush()


def seed_database(db: Session) -> dict[str, int]:
    """Idempotently seed synthetic data for Demo General Store."""
    products_by_name: dict[str, Product] = {}
    created_products = 0

    for item in SYNTHETIC_PRODUCTS:
        existing = db.scalar(
            select(Product).where(
                Product.name == item["name"], Product.variant == item["variant"]
            )
        )
        if existing is None:
            product = Product(**item)
            db.add(product)
            db.flush()
            products_by_name[item["name"]] = product
            created_products += 1
        else:
            products_by_name[item["name"]] = existing

    customers_by_phone: dict[str, Customer] = {}
    created_customers = 0

    for cdata in SYNTHETIC_CUSTOMERS:
        existing = db.scalar(select(Customer).where(Customer.phone == cdata["phone"]))
        if existing is None:
            customer = Customer(**cdata)
            db.add(customer)
            db.flush()
            customers_by_phone[cdata["phone"]] = customer
            created_customers += 1
        else:
            customers_by_phone[cdata["phone"]] = existing

    # Seed historical approved orders (3 customers with outstanding udhaar, 1 near limit)
    # 1. Bilal Ahmed (limit Rs 3,000): Total Rs 3,650, paid Rs 1,000 -> Rs 2,650 udhaar (88.3% - WARNING!)
    _seed_approved_order(
        db,
        seed_tag="SYNTHETIC_SEED_ORDER_1",
        customer=customers_by_phone["0301-0000102"],
        items_spec=[
            (products_by_name["Rice"], 5000),  # 5 kg * 340 = 1,700
            (products_by_name["Cooking Oil"], 2000),  # 2 L * 540 = 1,080
            (products_by_name["Tea"], 2000),  # 2 pack * 360 = 720
            (products_by_name["Eggs"], 5000),  # 5 pc * 30 = 150 -> total 3,650
        ],
        paid_paisa=100000,  # Rs 1,000 paid -> Rs 2,650 udhaar
        payment_method="cash",
        days_ago=3,
    )

    # 2. Rashid Khan (limit Rs 5,000): Total Rs 2,800, paid Rs 1,000 -> Rs 1,800 udhaar (36%)
    _seed_approved_order(
        db,
        seed_tag="SYNTHETIC_SEED_ORDER_2",
        customer=customers_by_phone["0302-0000103"],
        items_spec=[
            (products_by_name["Flour"], 10000),  # 10 kg * 135 = 1,350
            (products_by_name["Sugar"], 5000),  # 5 kg * 160 = 800
            (products_by_name["Daal Chana"], 2000),  # 2 kg * 280 = 560
            (products_by_name["Eggs"], 3000),  # 3 pc * 30 = 90 -> total 2,800
        ],
        paid_paisa=100000,  # Rs 1,000 paid -> Rs 1,800 udhaar
        payment_method="jazzcash",
        days_ago=2,
    )

    # 3. Sadia Bibi (limit Rs 2,500): Total Rs 1,450, paid Rs 500 -> Rs 950 udhaar (38%)
    _seed_approved_order(
        db,
        seed_tag="SYNTHETIC_SEED_ORDER_3",
        customer=customers_by_phone["0303-0000104"],
        items_spec=[
            (products_by_name["Milk"], 3000),  # 3 L * 290 = 870
            (products_by_name["Bread"], 2000),  # 2 pack * 220 = 440
            (products_by_name["Biryani Masala"], 1000),  # 1 box * 140 = 140 -> total 1,450
        ],
        paid_paisa=50000,  # Rs 500 paid -> Rs 950 udhaar
        payment_method="easypaisa",
        days_ago=1,
    )

    # 4. Haji Nawaz (limit Rs 10,000): Paid in full today so dashboard shows live sales
    _seed_approved_order(
        db,
        seed_tag="SYNTHETIC_SEED_ORDER_4",
        customer=customers_by_phone["0305-0000106"],
        items_spec=[
            (products_by_name["Rice"], 3000),  # 3 kg * 340 = 1,020
            (products_by_name["Sugar"], 2000),  # 2 kg * 160 = 320
            (products_by_name["Tea"], 1000),  # 1 pack * 360 = 360 -> total 1,700
        ],
        paid_paisa=170000,  # Paid in full (Rs 1,700)
        payment_method="cash",
        days_ago=0,
    )

    db.commit()
    return {
        "products_created": created_products,
        "customers_created": created_customers,
        "total_products": len(products_by_name),
        "total_customers": len(customers_by_phone),
    }


def main() -> None:
    init_db()
    with SessionLocal() as db:
        summary = seed_database(db)
    print(f"[SYNTHETIC SEED] Demo General Store ready: {summary}")


if __name__ == "__main__":
    main()
