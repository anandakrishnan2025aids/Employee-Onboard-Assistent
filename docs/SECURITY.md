# Security Architecture — Employee Onboarding Assistant

## 1. Security Controls Overview

| Layer | Control | Implementation |
| :--- | :--- | :--- |
| **Transport & Headers** | HTTP security headers | `helmet` middleware configured globally |
| **Origin Control** | Strict CORS | Whitelisted origins via `CORS_ORIGIN` env var |
| **Authentication** | Password hashing & tokens | `bcryptjs` (salt rounds: 10) + signed JWT (`HS256`) |
| **Authorization** | Server-side RBAC | `authenticate` + `authorize('admin')` / ownership checks on every protected route |
| **Input Validation** | Schema validation | `zod` schemas on request `body`, `query`, and `params` |
| **Injection Defense** | NoSQL injection guard | `express-mongo-sanitize` strips `$` and `.` operator keys |
| **Rate Limiting** | Abuse prevention | In-memory window rate limiting on `/api/auth/login`, `/api/ai/chat`, and `/api/ai/ask` |
| **File Uploads** | Strict upload filtering | Extension + MIME allowlist + `MAX_FILE_SIZE_MB` limit via `multer` |
| **RAG Access Control** | Document isolation | Pinecone metadata filters enforce `organizationId` and `accessLevel`/`department` |
| **Secret Management** | Zero client-side secrets | AI, Pinecone, JWT, and DB keys kept strictly on backend via environment variables |
| **Error Handling** | Safe error responses | Global error handler hides stack traces in production |

---

## 2. Authorization & Data Ownership Rules

```mermaid
flowchart LR
    Req["Request + Bearer JWT"] --> Verify{"Valid JWT &<br/>User.isActive?"}
    Verify -->|No| U401["401 Unauthorized"]
    Verify -->|Yes| Role{"Route Requires Admin?"}
    Role -->|Yes| IsAdmin{"user.role === 'admin'?"}
    IsAdmin -->|No| F403["403 Forbidden"]
    IsAdmin -->|Yes| Allow["Execute Controller"]
    Role -->|No| Owner{"Resource Belongs to<br/>Current Employee/User?"}
    Owner -->|No| F403
    Owner -->|Yes| Allow
```

- Employees **cannot** view, modify, or delete other employees' profiles, tasks, notifications, or chat histories.
- Employees **cannot** retrieve `admin`-restricted documents via the Resource API or AI RAG Chatbot.
- No public self-registration endpoint is exposed; all employee accounts are provisioned by HR administrators.

