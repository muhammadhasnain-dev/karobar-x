# Karobar X — Har Dukaan Ka Apna AI Manager

Built for **AWSome Build Hackathon 1.0 (GIKI)** — Theme: *Karobar, Redefined*.

A Pakistani shopkeeper pastes a customer WhatsApp message (Roman Urdu, Urdu script, or English). Amazon Bedrock proposes a structured order (`ParsedMessage`), the shopkeeper inspects **Evidence Highlights**, checks **UdhaarGuard**, verifies any cash/JazzCash/Easypaisa payment, and approves. Python deterministically updates stock, bills, and the append-only udhaar ledger.

---

## Architecture & Team Split

- **Member 1 (AI / Amazon Bedrock)**: Owns `backend/app/ai_bedrock.py` and `backend/app/ai_schemas.py`.
  - `backend/app/ai_client.py` automatically imports `parse_message` and `bedrock_health` from `app/ai_bedrock.py` as soon as it is present (and falls back cleanly to `app/ai_stub.py` until then).
  - See [docs/AWS_SETUP.md](docs/AWS_SETUP.md) for `ap-southeast-2` Bedrock setup, least-privilege IAM policy, and running `backend/scripts/bedrock_smoke_test.py`.
- **Member 2 (Backend, Frontend & AWS Docs)**: FastAPI + SQLAlchemy 2.0 + SQLite + React + Vite + Tailwind CSS.

---

## Quick Start

### 1. Run the Backend (FastAPI)

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

- Swagger API docs: `http://127.0.0.1:8000/docs`
- Health & Bedrock status: `http://127.0.0.1:8000/health`
- Run tests:

```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

### 2. Run the Frontend (React + Vite + Tailwind)

```powershell
cd frontend
npm run dev
```

- Open `http://127.0.0.1:5173`

---

## 3-Tap Live Demo Script

1. Open **AI Order Copilot** (`/`), click the first sample chip:
   `"Bhai 2 kilo cheeni aur 1 kilo chawal bhej dein. 500 abhi deta hoon, baqi udhaar."`
2. Click **Analyze Message** — show the **Proof-of-AI strip**, hover **Evidence Highlights**, review editable lines (Rs 660 total), and check **UdhaarGuard**.
3. Click **Use as verified** (Rs 500 cash) -> click **Approve Order & Update Ledger** -> copy the Roman Urdu / English confirmation draft.
4. Check **Udhaar Ledger** (Rs 160 balance -> record Rs 160 repayment -> Rs 0) and **Dashboard** / **Inventory** / **Order History** (printable invoice).

> All business data in this repository is 100% synthetic (**Demo General Store**).
