# RAG Architecture — Employee Onboarding Assistant

## 1. Overview

The AI Onboarding Assistant uses **Retrieval-Augmented Generation (RAG)** backed by **Pinecone** and **Google Gemini** (`text-embedding-004` + `gemini-2.0-flash`) so employees receive accurate, cited answers strictly grounded in uploaded company documents and onboarding FAQs.

---

## 2. Ingestion & Query Pipeline Diagram

```mermaid
flowchart LR
    subgraph Ingestion["Document Ingestion Pipeline (Admin Only)"]
        Upload["Admin Uploads PDF / DOCX / TXT"] --> Validate["Validate MIME, Extension & Size"]
        Validate --> Extract["Extract Text & Page/Section Markers<br/>(pdf-parse / mammoth)"]
        Extract --> Chunk["Semantic Chunking<br/>(~800 chars, 150 overlap)"]
        Chunk --> EmbedDocs["Generate Vector Embeddings<br/>(Gemini text-embedding-004)"]
        EmbedDocs --> Upsert["Upsert Vectors + Metadata to Pinecone<br/>(orgId, docId, title, page, section, accessLevel, allowedDepts)"]
        Upsert --> SaveDoc["Save Document Status = 'indexed' in MongoDB"]
    end

    subgraph Query["RAG Chat Query Pipeline (Authenticated User)"]
        Ask["Employee Submits Question"] --> Rate["Rate Limit Check"]
        Rate --> EmbedQ["Generate Query Embedding"]
        EmbedQ --> Search["Pinecone Query<br/>Filter: organizationId + accessLevel/department"]
        Search --> Threshold{"Relevant Chunks<br/>Score >= Threshold?"}
        Threshold -->|No| NoDocs["Return Honest Fallback:<br/>Information not found in uploaded documents"]
        Threshold -->|Yes| Prompt["Build Grounded System Prompt<br/>+ Context Chunks + Citations"]
        Prompt --> LLM["Call LLM Provider<br/>(Strict No-Hallucination Rules)"]
        LLM --> SaveChat["Persist Message + Citations in ChatHistory"]
        SaveChat --> Reply["Return Answer + Source Citations"]
    end
```

---

## 3. Security & Grounding Guarantees

1. **Tenant & Role Metadata Filtering**:
   Every Pinecone vector stores `organizationId`, `accessLevel` (`all`, `department`, `admin`), and `allowedDepartments`.
   - For `admin` users: filter `{ organizationId }`.
   - For `employee` users: filter `{ organizationId }` combined with `$or: [{ accessLevel: 'all' }, { accessLevel: 'department', allowedDepartments: { $in: [employeeDepartment] } }]`.
   - Documents marked `accessLevel: 'admin'` are **never** retrieved for employees.

2. **Strict Anti-Hallucination Prompting**:
   - The LLM is instructed to answer **only** from the retrieved document excerpts.
   - If the retrieved context does not contain the answer, or if Pinecone returns no chunks above the similarity threshold (`0.35`), the service returns a clear message stating that the answer could not be found in the uploaded company documents.

3. **Graceful Degradation**:
   - If the embedding provider, Pinecone, or LLM API is unavailable or unconfigured, the backend logs the failure and returns a structured `503 Service Unavailable` response with a clear user-friendly message—never exposing API keys or stack traces.

4. **CI / Automated Testing**:
   - Embedding, Pinecone, and LLM clients are cleanly abstracted behind `embeddingService`, `pineconeService`, and `llmService` so Jest/Supertest suites mock external providers deterministically.

