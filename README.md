# Karobar X

**Har Dukaan Ka Apna AI Manager**

AI powered shop operations and udhaar copilot for Pakistani kirana stores. It turns messy Roman Urdu, Urdu and English WhatsApp messages and voice notes into verified invoices using Amazon Bedrock.

Live Demo: https://karobar-x.vercel.app
Built for AWSome Build Hackathon 1.0 at GIKI | Track 01 Orders and Operations | Track 02 Customers

## The Problem

Most kirana shops run on WhatsApp chats, voice notes and paper khata. Orders are messy, payment promises are not real payments, credit exposure goes unnoticed and paper ledgers can be changed without a trace.

## The Idea

**AI parses, code decides.**

Amazon Nova Lite only reads the language and returns structured JSON. Everything financial is handled by a deterministic FastAPI engine with integer math in paisa and milli units, so there is no floating point drift.

## Main Features

- **OrderPilot** turns Roman Urdu, Urdu script and English text into itemized invoices with fuzzy catalog matching
- **Voice Orders** support live dictation and uploaded WhatsApp voice notes
- **Source Highlights** link every invoice line back to the exact words in the customer message
- **Promised vs Verified Payments** so a chat claim never touches the balance until the shopkeeper logs it
- **UdhaarGuard** shows a live credit risk gauge before every approval
- - **Sealed Khata** is a blockchain inspired audit log where every entry is linked to the one before it with SHA-256, so any edit breaks the chain at the exact row
- **Owner Dashboard** tracks daily sales, pending approvals, receivables and low stock
- **Udhaar Ledger** is a ruled double entry register with bilingual reminder drafts
- **Inventory and Orders** cover stock tracking, restocking and printable invoices

## Safety First

- Nothing changes until the shopkeeper clicks Approve
- Approvals run in atomic SQLite transactions with idempotency protection
- Prompt injection attempts are treated as promises only
- WhatsApp drafts are copy only and never auto sent

## Tech Stack

| Layer | Tools |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS v4 |
| Backend | FastAPI, Python 3.12, SQLAlchemy, SQLite |
| AI | Amazon Bedrock, Nova Lite, offline fallback |
| Matching | rapidfuzz |
| Deployment | Vercel |

## Quality

21 of 21 automated tests pass, covering prompt injection, concurrency, integer math, UdhaarGuard and tamper detection.

## Roadmap

- WhatsApp Business Cloud webhook
- Multi branch sync
- PostgreSQL migration on Amazon RDS
