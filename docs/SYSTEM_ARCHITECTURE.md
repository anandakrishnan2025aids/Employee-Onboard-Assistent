# System Architecture — Employee Onboarding Assistant

## 1. Overview

**Employee Onboarding Assistant** is an AI-powered enterprise SaaS onboarding platform built with a modular MVC Express backend, a React + Vite + Tailwind CSS frontend, MongoDB for persistent data, and a Pinecone-backed Retrieval-Augmented Generation (RAG) pipeline powered by **Google Gemini**.

---

## 2. High-Level Architecture Diagram

```mermaid
flowchart TB
    subgraph Client["Frontend (React + Vite + Tailwind CSS)"]
        UI["SaaS Dashboard UI<br/>(Admin & Employee Portals)"]
        Router["React Router + Auth Context"]
        Charts["Recharts Analytics"]
        ChatUI["RAG AI Chatbot UI"]
        API_Client["Axios HTTP Client<br/>(JWT Bearer Interceptor)"]
    end

    subgraph Edge["Security & Edge Middleware (Express.js)"]
        Helmet["Helmet + CORS"]
        Sanitize["Mongo Sanitize + Body Limits"]
        RateLimit["In-Memory Rate Limiter<br/>(/api/auth/login, /api/ai/*)"]
        AuthMW["JWT Auth + RBAC Guard"]
    end

    subgraph Backend["Modular MVC Backend (Node.js + Express)"]
        Controllers["Controllers<br/>(Auth, Employee, Task, Template,<br/>Dashboard, Resource, AI, Notification)"]
        Validators["Zod Request Validators"]
        Services["Domain Services<br/>(Progress, Notification, Cache,<br/>Document Parser, RAG Service)"]
        Models["Mongoose Models (9 Collections)"]
    end

    subgraph Data["Data & Vector Stores"]
        Mongo[("MongoDB<br/>(9 Collections + Indexes)")]
        Pinecone[("Pinecone Vector DB<br/>(Org & Access-Filtered Chunks)")]
        Storage[("Local / Volume Storage<br/>(Uploaded PDFs / DOCX)")]
    end

    subgraph AI["External AI Providers (Backend Only)"]
        Embeddings["Embeddings API<br/>(Gemini text-embedding-004)"]
        LLM["LLM API<br/>(Gemini 2.0 Flash)"]
    end

    UI --> Router --> API_Client
    Charts --> UI
    ChatUI --> UI
    API_Client -->|HTTPS REST + JWT| Helmet
    Helmet --> Sanitize --> RateLimit --> AuthMW --> Controllers
    Controllers --> Validators
    Controllers --> Services
    Services --> Models --> Mongo
    Services <-->|File Read/Write| Storage
    Services <-->|Upsert & Similarity Search| Pinecone
    Services <-->|Generate Embeddings| Embeddings
    Services <-->|Grounded Completion| LLM
```

---

## 3. Request Lifecycle Flow

```mermaid
sequenceDiagram
    autonumber
    actor User as Admin / Employee
    participant FE as React Frontend
    participant MW as Express Middleware (Helmet, RateLimit, JWT, RBAC)
    participant Ctrl as Controller + Zod Validator
    participant DB as MongoDB (Mongoose)

    User->>FE: Triggers UI action (e.g., load dashboard or update task)
    FE->>MW: HTTP Request + Authorization: Bearer <JWT>
    MW->>MW: Verify JWT signature & role permission
    MW->>Ctrl: Forward authenticated req.user
    Ctrl->>Ctrl: Validate params/body via Zod schema
    Ctrl->>DB: Query or mutate MongoDB collections
    DB-->>Ctrl: Query / update result
    Ctrl-->>FE: Standardized JSON { success, message, data }
    FE-->>User: Render updated state + toast feedback
```

---

## 4. Modular Backend Organization

```text
backend/src/
├── config/         # Environment config, MongoDB connection
├── models/         # 9 Mongoose schemas with validation and indexes
├── validators/     # Zod input validation schemas per module
├── middleware/     # JWT verification, RBAC role guards, rate limiters, error handler, upload validation
├── services/       # Business logic: progressService, notificationService, documentParser, embeddingService, pineconeService, ragService, faqRagService
├── controllers/    # Thin HTTP handlers delegating to services & models
├── routes/         # Express route definitions mounted under /api/*
├── utils/          # AppError, asyncHandler, logger, response formatter, seed utility
└── app.js          # Express app assembly (exported for Supertest and server.js)
```

