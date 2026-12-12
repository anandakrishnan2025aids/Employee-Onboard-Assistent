# Employee Onboarding Assistant — AI Powered

A full-stack enterprise SaaS application for managing employee onboarding checklists, HR resources, analytics, notifications, and a Retrieval-Augmented Generation (RAG) AI policy assistant powered by **Pinecone** and **Google Gemini**.

---

## Key Features

- **Role-Based Access Control (Admin / HR & Employee)**: Server-side JWT authentication, `bcrypt` password hashing, and strict ownership/role enforcement.
- **Admin HR Console**:
  - Real-time KPI dashboard (total employees, active onboardings, completed onboardings, pending & overdue tasks, department charts via Recharts, recent activity feed).
  - Employee CRUD (create, search, filter by department/status, edit, deactivate, or delete).
  - Onboarding Task & Reusable Template Management (create, assign, apply templates in one click, automatic completion percentage calculation).
  - Resource & AI Knowledge Base Management (upload PDFs/DOCX/TXT/MD with file type & size validation, access levels `all` / `department` / `admin`).
  - Analytics Deep Dive (department completion rates, weekly task velocity, category & priority breakdowns).
- **Employee Portal**:
  - Personal onboarding dashboard with completion progress bar, upcoming deadlines, and overdue alerts.
  - Task checklist with status transitions (`pending`, `in_progress`, `completed`) and completion notes.
  - Authorized Company Resources viewer & downloader.
  - **AI Onboarding Assistant (RAG)**: Ask questions about company policies, leave entitlements, remote work, and IT setup with grounded answers, page/section citations, suggested prompts, and persistent chat history.
- **Performance & Security**:
  - Helmet, strict CORS, Zod validation, `express-mongo-sanitize`, in-memory rate limiting on `/api/auth/login` and AI endpoints, and zero client-side API keys.

---

## Architecture & Documentation

Comprehensive architecture documentation with Mermaid diagrams lives in `docs/`:
- [System Architecture](docs/SYSTEM_ARCHITECTURE.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [RAG Pipeline Architecture](docs/RAG_ARCHITECTURE.md)
- [Security Architecture](docs/SECURITY.md)
- [Deployment Guide](docs/DEPLOYMENT.md)

---

## Local Setup & Execution

### Prerequisites
- Node.js `v20+` (tested on `v24`)
- MongoDB `7+` (or Docker Desktop)
- Pinecone index (dimension matching your Gemini embedding model: `768` for `text-embedding-004`)
- Google Gemini API key (`GEMINI_API_KEY`)

### 1. Environment Configuration
Copy `.env.example` to `backend/.env` and update the placeholder values:
```bash
cp .env.example backend/.env
```
Copy `frontend/.env.example` to `frontend/.env` if running against a non-proxied backend URL.

### 2. Option A — Run Backend + MongoDB via Docker Compose
```bash
docker compose up --build -d
```
Then run the Vite frontend locally:
```bash
cd frontend
npm install
npm run dev
```

### 3. Option B — Run Natively
Start MongoDB locally, then:
```bash
# Backend
cd backend
npm install
npm run seed   # Creates sample HR admin, employees, templates, and tasks
npm run dev

# Frontend (new terminal)
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

> **Development Seed Credentials** (configurable via `.env` before running `npm run seed`):
> - Admin: `admin@onboardai.local` / `ChangeMeAdmin123!`
> - Employee: `employee@onboardai.local` / `ChangeMeEmployee123!`

---

## Automated Testing & Linting

Backend tests use **Jest**, **Supertest**, and `mongodb-memory-server` with deterministic mocks for external AI/Pinecone providers:
```bash
cd backend
npm run lint
npm test
```

Frontend lint and production build:
```bash
cd frontend
npm run lint
npm run build
```

---

## Acceptance Checklist

- [x] Admin & Employee JWT authentication with bcrypt & RBAC
- [x] Admin Dashboard & Analytics with Recharts
- [x] Employee CRUD, search, filtering, deactivation & deletion
- [x] Onboarding Tasks & Reusable Templates + accurate completion percentage
- [x] Resource upload, role/department access control, and download
- [x] RAG AI Pipeline (PDF/DOCX/TXT extraction -> chunking -> embeddings -> Pinecone -> grounded LLM + citations)
- [x] In-app Notifications (assignments, upcoming deadlines, overdue, completion milestones)
- [x] Jest & Supertest Automated Test Suite
- [x] Backend Dockerfile, `docker-compose.yml`, GitHub Actions CI/CD, Vercel & Render configs

