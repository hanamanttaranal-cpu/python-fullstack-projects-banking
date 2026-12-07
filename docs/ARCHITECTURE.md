# System Architecture & Database Design

## 1. System Architecture Diagram

```mermaid
flowchart LR
    Client["Web Client (React + Chart.js + Tailwind)"] -->|HTTPS / Bearer JWT| Nginx["Nginx Reverse Proxy"]
    Nginx --> API["Express REST API (:3000)"]
    API --> Auth["Auth & RBAC Middleware (scrypt + HMAC JWT)"]
    API --> Ledger["Atomic Double-Entry Ledger Engine"]
    API --> AI["Read-Only AI Service (@google/genai)"]
    Ledger --> Store["Transactional Store / PostgreSQL"]
    AI -->|Authorized User Context Only| Gemini["Gemini API (gemini-4-hydrogen)"]
```

## 2. Database ER Diagram

```mermaid
erDiagram
    USER ||--|| CUSTOMER_PROFILE : has
    USER ||--o{ BANK_ACCOUNT : owns
    USER ||--o{ BENEFICIARY : saves
    USER ||--o{ AI_CHAT_MESSAGE : sends
    USER ||--o{ NOTIFICATION : receives
    USER ||--o{ AUDIT_LOG : triggers
    BANK_ACCOUNT ||--o{ TRANSACTION : initiates_or_receives
    TRANSACTION ||--|{ LEDGER_ENTRY : posts_balanced_legs

    USER {
        string id PK
        string email UK
        string passwordHash
        enum role "CUSTOMER | ADMIN | SUPPORT"
        boolean isActive
        datetime createdAt
    }

    CUSTOMER_PROFILE {
        string id PK
        string userId FK
        string fullName
        string phone
        string address
        enum kycStatus
        int monthlyBudgetCents
    }

    BANK_ACCOUNT {
        string id PK
        string userId FK
        string accountNumber UK
        string routingNumber
        enum accountType "CHECKING | SAVINGS | RESERVE"
        enum status "ACTIVE | FROZEN"
        int balanceCents
    }

    TRANSACTION {
        string id PK
        string txRef UK
        string idempotencyKey UK
        enum type "DEPOSIT | WITHDRAWAL | TRANSFER"
        int amountCents
        string category
        boolean flagged
        enum alertStatus
    }

    LEDGER_ENTRY {
        string id PK
        string transactionId FK
        string accountId FK
        string glCode
        enum entryType "DEBIT | CREDIT"
        int amountCents
        int balanceAfterCents
    }
```

## 3. Jenkins CI/CD Pipeline & AWS Deployment Overview

1. **Checkout & Build**: `npm ci && npm run lint && npm run build`
2. **Security & Quality**: TypeScript strict check + dependency audit
3. **Containerization**: Build multi-stage Docker image from `devops/Dockerfile`
4. **Deployment (AWS EC2 / ECS + RDS)**: Terminate TLS at Nginx (`devops/nginx.conf`), inject `GEMINI_API_KEY` and `JWT_SECRET` via AWS Secrets Manager / environment variables, and proxy traffic to port `3000`.
