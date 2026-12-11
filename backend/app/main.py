"""FastAPI application entrypoint for Karobar X."""

from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import timedelta, timezone

from fastapi import Depends, FastAPI, File, Form, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.ai_client import bedrock_health
from app.config import settings
from app.db import SessionLocal, get_db, init_db, karachi_now
from app.exceptions import APIError
from app.models import Customer, Order, Product
from app.schemas import (
    AIHealthStatus,
    AuditChainVerifyResponse,
    CustomerCreate,
    CustomerLedgerResponse,
    CustomerOut,
    DashboardResponse,
    HealthResponse,
    OrderApproveRequest,
    OrderCreateRequest,
    OrderOut,
    PaymentCreateRequest,
    PaymentOut,
    ProcessMessageRequest,
    ProcessMessageResponse,
    ProductCreate,
    ProductOut,
    ProductUpdate,
    ReminderPreviewRequest,
    ReminderPreviewResponse,
    TopDebtorOut,
)
from app.seed import seed_database
from app.services.audit_service import verify_audit_chain
from app.services.billing_service import process_customer_message
from app.services.ledger_service import (
    build_reminder_preview,
    get_all_customer_balances,
    get_customer_ledger,
    record_verified_payment,
)
from app.services.order_service import (
    approve_order,
    create_order,
    get_order_invoice,
    list_orders,
)


def _stock_status(product: Product) -> str:
    if product.stock_milli <= 0:
        return "out_of_stock"
    if product.stock_milli <= product.low_stock_threshold_milli:
        return "low_stock"
    return "in_stock"


def _serialize_product(product: Product) -> ProductOut:
    return ProductOut(
        id=product.id,
        name=product.name,
        variant=product.variant,
        unit=product.unit,
        price_paisa=product.price_paisa,
        stock_milli=product.stock_milli,
        low_stock_threshold_milli=product.low_stock_threshold_milli,
        aliases=list(product.aliases or []),
        is_active=product.is_active,
        stock_status=_stock_status(product),
        created_at=product.created_at,
        updated_at=product.updated_at,
    )


_db_initialized = False


def ensure_db_ready() -> None:
    """Initialize tables and seed synthetic store data once per process."""
    global _db_initialized
    if _db_initialized:
        return
    init_db()
    with SessionLocal() as db:
        count = db.scalar(select(func.count(Product.id))) or 0
        if count == 0:
            seed_database(db)
    _db_initialized = True


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_db_ready()
    yield


app = FastAPI(
    title="Karobar X API",
    description="Har Dukaan Ka Apna AI Manager — deterministic shop operations backend.",
    version="1.1.0",
    lifespan=lifespan,
)

_allow_all_origins = "*" in settings.cors_origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if _allow_all_origins else settings.cors_origins,
    allow_credentials=not _allow_all_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Unified Error Handling (Contract Rule 7)
# ---------------------------------------------------------------------------
def _error_response(
    status_code: int, code: str, message: str, details=None
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message, "details": details}},
    )


@app.exception_handler(APIError)
async def api_error_handler(_request: Request, exc: APIError) -> JSONResponse:
    return _error_response(exc.status_code, exc.code, exc.message, exc.details)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(
    _request: Request, exc: RequestValidationError
) -> JSONResponse:
    return _error_response(
        422,
        "VALIDATION_ERROR",
        "Request validation failed.",
        exc.errors(),
    )


@app.exception_handler(IntegrityError)
async def integrity_error_handler(
    _request: Request, exc: IntegrityError
) -> JSONResponse:
    return _error_response(
        409,
        "INTEGRITY_ERROR",
        "Database constraint violation (duplicate key or invalid reference).",
        str(exc.orig) if exc.orig else None,
    )


@app.exception_handler(Exception)
async def unhandled_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    return _error_response(
        500,
        "INTERNAL_ERROR",
        "An unexpected server error occurred.",
        str(exc),
    )


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------
@app.get("/health", response_model=HealthResponse, tags=["System"])
def health_check() -> HealthResponse:
    ai_info = bedrock_health()
    return HealthResponse(
        status="ok",
        shop_name=settings.shop_name,
        ai=AIHealthStatus(
            configured=bool(ai_info.get("configured", False)),
            reachable=bool(ai_info.get("reachable", False)),
            model_id=ai_info.get("model_id"),
            mode=(
                "bedrock"
                if ai_info.get("mode") == "bedrock"
                else "local_fallback"
            ),
        ),
    )


# ---------------------------------------------------------------------------
# Products
# ---------------------------------------------------------------------------
@app.get("/products", response_model=list[ProductOut], tags=["Inventory"])
def list_products(
    search: str | None = Query(default=None),
    low_stock_only: bool = Query(default=False),
    include_inactive: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> list[ProductOut]:
    stmt = select(Product).order_by(Product.name.asc(), Product.id.asc())
    if not include_inactive:
        stmt = stmt.where(Product.is_active.is_(True))
    if low_stock_only:
        stmt = stmt.where(Product.stock_milli <= Product.low_stock_threshold_milli)

    products = list(db.scalars(stmt).all())
    if search:
        q = search.strip().lower()
        products = [
            p
            for p in products
            if q in p.name.lower()
            or (p.variant and q in p.variant.lower())
            or any(q in str(a).lower() for a in (p.aliases or []))
        ]
    return [_serialize_product(p) for p in products]


@app.post("/products", response_model=ProductOut, status_code=201, tags=["Inventory"])
def create_product(
    payload: ProductCreate, db: Session = Depends(get_db)
) -> ProductOut:
    product = Product(**payload.model_dump())
    db.add(product)
    db.commit()
    db.refresh(product)
    return _serialize_product(product)


@app.patch("/products/{product_id}", response_model=ProductOut, tags=["Inventory"])
def update_product(
    product_id: int, payload: ProductUpdate, db: Session = Depends(get_db)
) -> ProductOut:
    product = db.get(Product, product_id)
    if product is None:
        raise APIError(404, "PRODUCT_NOT_FOUND", f"Product #{product_id} not found.")

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(product, field, value)

    db.commit()
    db.refresh(product)
    return _serialize_product(product)


# ---------------------------------------------------------------------------
# Customers
# ---------------------------------------------------------------------------
@app.get("/customers", response_model=list[CustomerOut], tags=["Customers"])
def list_customers(
    search: str | None = Query(default=None), db: Session = Depends(get_db)
) -> list[CustomerOut]:
    stmt = select(Customer).order_by(Customer.name.asc(), Customer.id.asc())
    customers = list(db.scalars(stmt).all())
    if search:
        q = search.strip().lower()
        customers = [
            c
            for c in customers
            if q in c.name.lower() or (c.phone and q in c.phone.lower())
        ]
    balances = get_all_customer_balances(db)
    return [
        CustomerOut(
            id=c.id,
            name=c.name,
            phone=c.phone,
            credit_limit_paisa=c.credit_limit_paisa,
            balance_paisa=balances.get(c.id, 0),
            created_at=c.created_at,
        )
        for c in customers
    ]


@app.post("/customers", response_model=CustomerOut, status_code=201, tags=["Customers"])
def create_customer(
    payload: CustomerCreate, db: Session = Depends(get_db)
) -> CustomerOut:
    phone = payload.phone.strip() if payload.phone else None
    if phone == "":
        phone = None
    if phone is not None:
        existing = db.scalar(select(Customer).where(Customer.phone == phone))
        if existing is not None:
            raise APIError(
                409,
                "DUPLICATE_PHONE",
                f"A customer with phone '{phone}' already exists.",
            )
    customer = Customer(
        name=payload.name.strip(),
        phone=phone,
        credit_limit_paisa=payload.credit_limit_paisa,
    )
    db.add(customer)
    db.commit()
    db.refresh(customer)
    return CustomerOut(
        id=customer.id,
        name=customer.name,
        phone=customer.phone,
        credit_limit_paisa=customer.credit_limit_paisa,
        balance_paisa=0,
        created_at=customer.created_at,
    )


# ---------------------------------------------------------------------------
# AI Copilot Stateless Message Preview
# ---------------------------------------------------------------------------
@app.post(
    "/process-message",
    response_model=ProcessMessageResponse,
    tags=["AI Order Copilot"],
)
def process_message_endpoint(
    payload: ProcessMessageRequest, db: Session = Depends(get_db)
) -> ProcessMessageResponse:
    return process_customer_message(
        db, text=payload.text, customer_id=payload.customer_id
    )


# ---------------------------------------------------------------------------
# Orders & Atomic Approval
# ---------------------------------------------------------------------------
@app.post("/orders", response_model=OrderOut, status_code=201, tags=["Orders"])
def create_order_endpoint(
    payload: OrderCreateRequest, db: Session = Depends(get_db)
) -> OrderOut:
    return create_order(db, payload)


@app.post("/orders/{order_id}/approve", response_model=OrderOut, tags=["Orders"])
def approve_order_endpoint(
    order_id: int,
    payload: OrderApproveRequest | None = None,
    db: Session = Depends(get_db),
) -> OrderOut:
    return approve_order(db, order_id, payload)


@app.get("/orders", response_model=list[OrderOut], tags=["Orders"])
def list_orders_endpoint(
    status: str | None = Query(default=None),
    customer_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[OrderOut]:
    return list_orders(db, status=status, customer_id=customer_id)


@app.get("/orders/{order_id}", response_model=OrderOut, tags=["Orders"])
def get_order_endpoint(order_id: int, db: Session = Depends(get_db)) -> OrderOut:
    return get_order_invoice(db, order_id)


# ---------------------------------------------------------------------------
# Ledger & Verified Payments
# ---------------------------------------------------------------------------
@app.get(
    "/customers/{customer_id}/ledger",
    response_model=CustomerLedgerResponse,
    tags=["Udhaar Ledger"],
)
def customer_ledger_endpoint(
    customer_id: int, db: Session = Depends(get_db)
) -> CustomerLedgerResponse:
    return get_customer_ledger(db, customer_id)


@app.post("/payments", response_model=PaymentOut, status_code=201, tags=["Udhaar Ledger"])
def record_payment_endpoint(
    payload: PaymentCreateRequest, db: Session = Depends(get_db)
) -> PaymentOut:
    payment = record_verified_payment(
        db,
        customer_id=payload.customer_id,
        amount_paisa=payload.amount_paisa,
        method=payload.method,
        reference=payload.reference,
        idempotency_key=payload.idempotency_key,
        allow_advance=payload.allow_advance,
    )
    return PaymentOut.model_validate(payment)


# ---------------------------------------------------------------------------
# Dashboard (Asia/Karachi business day)
# ---------------------------------------------------------------------------
@app.get("/dashboard", response_model=DashboardResponse, tags=["Dashboard"])
def dashboard_endpoint(db: Session = Depends(get_db)) -> DashboardResponse:
    now_pk = karachi_now()
    start_today_pk = now_pk.replace(hour=0, minute=0, second=0, microsecond=0)
    end_today_pk = start_today_pk + timedelta(days=1)
    start_utc = start_today_pk.astimezone(timezone.utc)
    end_utc = end_today_pk.astimezone(timezone.utc)

    today_approved = list(
        db.scalars(
            select(Order).where(
                Order.status == "approved",
                Order.approved_at.is_not(None),
                Order.approved_at >= start_utc,
                Order.approved_at < end_utc,
            )
        ).all()
    )
    today_approved_orders = len(today_approved)
    today_sales_paisa = sum(o.total_paisa for o in today_approved)

    pending_approvals = int(
        db.scalar(
            select(func.count(Order.id)).where(Order.status == "pending_approval")
        )
        or 0
    )

    active_products = list(
        db.scalars(select(Product).where(Product.is_active.is_(True))).all()
    )
    out_of_stock_count = sum(1 for p in active_products if p.stock_milli <= 0)
    low_stock_count = sum(
        1
        for p in active_products
        if 0 < p.stock_milli <= p.low_stock_threshold_milli
    )

    balances = get_all_customer_balances(db)
    total_udhaar_paisa = sum(b for b in balances.values() if b > 0)

    customers = {c.id: c for c in db.scalars(select(Customer)).all()}
    debtors_raw = [
        (cid, bal) for cid, bal in balances.items() if bal > 0 and cid in customers
    ]
    debtors_raw.sort(key=lambda pair: (-pair[1], pair[0]))

    top_debtors = []
    for cid, bal in debtors_raw[:5]:
        cust = customers[cid]
        pct = (
            round((bal / cust.credit_limit_paisa) * 100, 1)
            if cust.credit_limit_paisa > 0
            else 100.0
        )
        top_debtors.append(
            TopDebtorOut(
                customer_id=cust.id,
                customer_name=cust.name,
                phone=cust.phone,
                balance_paisa=bal,
                credit_limit_paisa=cust.credit_limit_paisa,
                utilization_pct=pct,
            )
        )

    return DashboardResponse(
        today_date_karachi=now_pk.strftime("%Y-%m-%d"),
        today_approved_orders=today_approved_orders,
        today_sales_paisa=today_sales_paisa,
        pending_approvals=pending_approvals,
        total_udhaar_paisa=total_udhaar_paisa,
        low_stock_count=low_stock_count,
        out_of_stock_count=out_of_stock_count,
        top_debtors=top_debtors,
    )


# ---------------------------------------------------------------------------
# Stretch: Templated Reminder Preview
# ---------------------------------------------------------------------------
@app.post(
    "/reminders/preview",
    response_model=ReminderPreviewResponse,
    tags=["Udhaar Ledger"],
)
def reminder_preview_endpoint(
    payload: ReminderPreviewRequest, db: Session = Depends(get_db)
) -> ReminderPreviewResponse:
    return build_reminder_preview(db, payload.customer_id)


# ---------------------------------------------------------------------------
# Tamper-Evident Khata Audit Chain Verification
# ---------------------------------------------------------------------------
@app.get(
    "/audit/verify",
    response_model=AuditChainVerifyResponse,
    tags=["Khata Integrity"],
)
def verify_audit_chain_endpoint(
    simulate_tamper: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> AuditChainVerifyResponse:
    return AuditChainVerifyResponse(
        **verify_audit_chain(db, simulate_tamper=simulate_tamper)
    )


# ---------------------------------------------------------------------------
# Voice Note Transcription (WhatsApp audio upload -> Urdu / English text)
# ---------------------------------------------------------------------------
@app.post("/transcribe-voice", tags=["AI Order Copilot"])
async def transcribe_voice_endpoint(
    file: UploadFile = File(...),
    language: str = Form("ur-PK"),
) -> dict[str, str]:
    import io

    try:
        import speech_recognition as sr
    except ImportError as exc:
        raise APIError(
            501,
            "VOICE_TRANSCRIBER_NOT_INSTALLED",
            "Server audio transcription requires SpeechRecognition (pip install SpeechRecognition). You can use Speak Order directly in Chrome right now.",
        ) from exc

    raw_bytes = await file.read()
    if not raw_bytes:
        raise APIError(400, "EMPTY_AUDIO", "The uploaded audio file is empty.")
    if len(raw_bytes) > 10 * 1024 * 1024:
        raise APIError(
            413,
            "AUDIO_TOO_LARGE",
            "Voice note is larger than 10 MB. Please upload a shorter audio clip.",
        )

    lang_code = language if language in {"ur-PK", "en-PK", "en-US"} else "ur-PK"
    recognizer = sr.Recognizer()
    try:
        with sr.AudioFile(io.BytesIO(raw_bytes)) as source:
            audio_data = recognizer.record(source)
        transcript = recognizer.recognize_google(audio_data, language=lang_code)
    except sr.UnknownValueError as exc:
        raise APIError(
            422,
            "AUDIO_UNINTELLIGIBLE",
            "Could not understand the voice note. Try switching the Urdu/English toggle or using Speak Order.",
        ) from exc
    except sr.RequestError as exc:
        raise APIError(
            503,
            "TRANSCRIPTION_UNAVAILABLE",
            "Voice transcription service is currently unreachable. Please check internet connection or use Speak Order.",
            details=str(exc),
        ) from exc
    except Exception as exc:
        raise APIError(
            400,
            "INVALID_AUDIO_FORMAT",
            "Could not read the uploaded audio file. Please upload a valid WhatsApp voice note (.ogg, .mp3, .m4a, or .wav).",
            details=str(exc),
        ) from exc

    return {"text": transcript.strip(), "language": lang_code}
