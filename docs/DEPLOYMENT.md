# Deployment Guide — Employee Onboarding Assistant

## 1. Production Deployment Topology

```mermaid
flowchart LR
    User["End Users<br/>(HR Admins & Employees)"] -->|HTTPS| Vercel["Vercel<br/>(React + Vite Static SPA)"]
    Vercel -->|REST API Calls| Render["Render Web Service<br/>(Node.js + Express Docker/Runtime)"]
    Render -->|TLS| MongoAtlas[("MongoDB Atlas")]
    Render -->|HTTPS + API Key| Pinecone[("Pinecone Vector Index")]
    Render -->|HTTPS + API Key| AIProvider["Google Gemini API"]

    subgraph CICD["GitHub Actions CI/CD"]
        Push["Push / PR to main"] --> Lint["ESLint Check"]
        Lint --> Test["Jest + Supertest (Mocked AI/Pinecone)"]
        Test --> BuildFE["Vite Production Build"]
        BuildFE --> BuildDocker["Docker Backend Image Build"]
        BuildDocker -->|main branch pass| DeployRender["Trigger Deploy -> Render"]
    end
```

---

## 2. Local Development

### Option A: Docker Compose (MongoDB + Backend) + Vite Frontend
1. Copy `.env.example` to `backend/.env` and configure secrets (`JWT_SECRET`, `GEMINI_API_KEY`, `PINECONE_API_KEY`, `PINECONE_INDEX`).
2. Start infrastructure & backend:
   ```bash
   docker compose up --build
   ```
3. Run the frontend separately:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

### Option B: Native Local Node.js
1. Ensure MongoDB (`27017`) is running locally.
2. Backend:
   ```bash
   cd backend
   npm install
   npm run seed
   npm run dev
   ```
3. Frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

---

## 3. Cloud Deployment Configuration

### Frontend (Vercel with API Proxy)
- Root Directory: `frontend`
- Build Command: `npm run build`
- Output Directory: `dist`
- Environment Variable: `VITE_API_BASE_URL=/api`
- API Proxy & SPA Routing: configured in `frontend/vercel.json` (`/api/:path*` forwards to Render backend; `/(.*)` falls back to `/index.html`).

### Backend (Render)
- Root Directory: `backend` (or Docker build via `render.yaml`)
- Health Check Path: `/api/health`
- Required Environment Variables:
  - `NODE_ENV=production`
  - `PORT=5000`
  - `CORS_ORIGIN=https://<your-vercel-app>.vercel.app`
  - `MONGODB_URI`
  - `JWT_SECRET`
  - `AI_PROVIDER=gemini`
  - `GEMINI_API_KEY`
  - `GEMINI_MODEL` (`gemini-2.0-flash`)
  - `GEMINI_EMBEDDING_MODEL` (`text-embedding-004`)
  - `PINECONE_API_KEY`
  - `PINECONE_INDEX`

### GitHub Actions Secrets
Configure in GitHub Repository Settings -> Secrets and variables -> Actions:
- `RENDER_DEPLOY_HOOK_URL` (triggers backend redeployment on Render after CI passes; frontend deploys via Vercel Git integration using `frontend/vercel.json` proxy without needing `VERCEL_TOKEN`)

