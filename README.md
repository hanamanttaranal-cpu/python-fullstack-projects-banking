# Veridian Bank — AI-Powered Smart Banking Management System

A full-stack simulated banking management platform featuring a decimal-safe double-entry bookkeeping ledger, role-based access control (`CUSTOMER`, `ADMIN`, `SUPPORT`), Chart.js financial analytics, CSV/PDF statement generation, and a read-only Gemini AI banking assistant.

## Core Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Chart.js, Lucide Icons
- **Backend**: Node.js, Express, HMAC-SHA256 JWT Auth, `scrypt` Password Hashing, Atomic Ledger Engine
- **AI Layer**: Server-side `@google/genai` (`gemini-4-hydrogen`) scoped strictly to authenticated user context
- **Statement Exports**: RFC-4180 CSV & jsPDF multi-line PDF account statements
- **DevOps & Deployment**: Docker, Docker Compose, Nginx reverse proxy, Jenkins CI/CD pipeline (`devops/`)

## Key Capabilities

1. **Double-Entry Banking Engine (`server/bankingEngine.ts`, `server/money.ts`)**
   - Integer minor-unit (cents) arithmetic only — zero floating-point math.
   - Balanced `DEBIT` and `CREDIT` ledger entries enforced on every mutation (`runAtomic` verifies zero-sum invariants before committing).
   - Idempotency key deduplication, frozen account blocking, insufficient-funds rejection, and automatic rollback on failure.
2. **Role-Based Portals**
   - **Customer**: Open demo accounts, deposit/withdraw/transfer, manage beneficiaries, filter & export CSV/PDF statements, track monthly budgets, and query the read-only AI assistant.
   - **Bank Admin**: Monitor system custody & volume, freeze/unfreeze accounts, resolve suspicious transaction alerts, provision/suspend support agents, and inspect immutable audit logs.
   - **Support Agent**: Read-only customer lookup, alert triage & escalation, and customer advisory notifications.

## Local Development

```bash
npm install
npm run dev
```

The application serves on `http://localhost:3000`. See `docs/ARCHITECTURE.md` for system and ER diagrams and `devops/` for Docker, Nginx, and Jenkins CI/CD configurations.
