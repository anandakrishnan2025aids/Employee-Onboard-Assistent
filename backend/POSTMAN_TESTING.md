# Postman API Testing Guide — Employee Onboarding AI Assistant

Base URL (Local): `http://localhost:5000`

---

## 1. Prerequisites & Authentication Setup

All AI endpoints except `/api/ai/health` require **JWT Bearer Authentication**.

### Step 1: Obtain a JWT Token

1. Create a new **POST** request in Postman:
   - **URL**: `http://localhost:5000/api/auth/login`
   - **Headers**:
     - `Content-Type`: `application/json`
   - **Body** (`raw` -> `JSON`):
     - For **Admin** (required for `/api/ai/ingest-faq`):
       ```json
       {
         "email": "admin@onboardai.local",
         "password": "ChangeMeAdmin123!"
       }
       ```
     - For **Employee** (for `/api/ai/ask`):
       ```json
       {
         "email": "employee@onboardai.local",
         "password": "ChangeMeEmployee123!"
       }
       ```
2. Click **Send** and copy `data.token` from the response.

### Step 2: Configure Headers & Authorization in Postman

For every protected request below:
1. Open the **Headers** tab and set:
   - Key: `Content-Type` | Value: `application/json`
2. Open the **Authorization** tab:
   - **Auth Type**: `Bearer Token`
   - **Token**: Paste your copied JWT token.

---

## 2. Endpoint 1 — AI Health Check

- **Method**: `GET`
- **URL**: `http://localhost:5000/api/ai/health`
- **Auth**: None required

### Expected Response (`200 OK`)

```json
{
  "success": true,
  "message": "AI service status retrieved",
  "status": "ready",
  "aiServiceInitialized": true,
  "llmProviderConfigured": true,
  "geminiConfigured": true,
  "pineconeConfigured": true,
  "vectorDbConnected": true
}
```

---

## 3. Endpoint 2 — Ingest FAQ Knowledge Base into Pinecone (Admin Only)

- **Method**: `POST`
- **URL**: `http://localhost:5000/api/ai/ingest-faq`
- **Auth**: Bearer Token (**Admin JWT required**)
- **Headers**: `Content-Type: application/json`

### Request Body (`raw` -> `JSON`)

```json
{
  "force": false
}
```
*(Set `"force": true` if you updated `backend/src/data.js` and want to overwrite existing vectors in Pinecone.)*

### Expected Response (`200 OK`)

```json
{
  "success": true,
  "message": "Employee onboarding FAQ data successfully ingested into Pinecone",
  "totalRecords": 35,
  "data": {
    "totalRecords": 35,
    "upsertedCount": 35,
    "skippedCount": 0
  }
}
```

### Error Response — Non-Admin Employee (`403 Forbidden`)

```json
{
  "success": false,
  "message": "You do not have permission to perform this action."
}
```

---

## 4. Endpoint 3 — Ask AI Employee Assistant (RAG)

- **Method**: `POST`
- **URL**: `http://localhost:5000/api/ai/ask`
- **Auth**: Bearer Token (**Admin or Employee JWT**)
- **Headers**: `Content-Type: application/json`

### Primary Example Request

```json
{
  "question": "How can I apply for leave?"
}
```

### Expected Response (`200 OK`)

```json
{
  "success": true,
  "question": "How can I apply for leave?",
  "answer": "[Demo Policy] You can submit leave requests in the HR leave portal at least 3 business days in advance for planned time off, or as early as possible for urgent sick leave.",
  "sources": [
    {
      "id": "faq_010",
      "category": "Leave Policy",
      "question": "How do I apply for leave and what are the general leave policies?"
    }
  ],
  "confidence": 0.91,
  "foundRelevantContext": true
}
```

---

## 5. Additional Sample Questions to Test

Replace the `"question"` value in the JSON body above with any of these:

1. **Employee Onboarding**:
   ```json
   { "question": "What is the overall employee onboarding process?" }
   ```
2. **Required Joining Documents**:
   ```json
   { "question": "What documents should I submit when joining?" }
   ```
3. **Working Hours**:
   ```json
   { "question": "What are the company working hours?" }
   ```
4. **Leave Policies**:
   ```json
   { "question": "How many days of casual leave can employees take?" }
   ```
5. **Laptop Allocation**:
   ```json
   { "question": "How does laptop allocation work for new employees?" }
   ```
6. **Official Email Setup**:
   ```json
   { "question": "How do I access and set up my official corporate email account?" }
   ```
7. **Work-From-Home Policy**:
   ```json
   { "question": "What is the work-from-home policy?" }
   ```
8. **HR Contact Information**:
   ```json
   { "question": "How can I contact the HR department?" }
   ```

---

## 6. Testing Error & Fallback Cases

### A. Missing or Empty Question (`400 Bad Request`)
```json
{
  "question": ""
}
```
Expected:
```json
{
  "success": false,
  "message": "Question cannot be empty"
}
```

### B. Unauthenticated Request (`401 Unauthorized`)
Remove the `Authorization` header and send `POST /api/ai/ask`.
Expected:
```json
{
  "success": false,
  "message": "Authentication required. Please log in."
}
```

### C. Question Not Covered in Knowledge Base (`200 OK` Safe Fallback)
```json
{
  "question": "Does the company reimburse private helicopter charters?"
}
```
Expected:
```json
{
  "success": true,
  "question": "Does the company reimburse private helicopter charters?",
  "answer": "This information is not available in the company knowledge base. Please contact HR for assistance.",
  "sources": [],
  "confidence": 0,
  "foundRelevantContext": false
}
```

---

## 7. Verifying Source References

In every successful `POST /api/ai/ask` response:
1. Check `sources` is a non-empty array (up to 3 items).
2. Confirm each object includes `id` (e.g., `"faq_010"`), `category` (e.g., `"Leave Policy"`), and `question`.
3. Confirm `confidence` is a number between `0` and `1` and `answer` aligns strictly with the retrieved source topics.
