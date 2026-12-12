# API Documentation — Employee Onboarding Assistant

Base URL: `/api`

All responses follow a consistent JSON envelope:

```json
{
  "success": true,
  "message": "Operation completed",
  "data": {}
}
```

Error responses:

```json
{
  "success": false,
  "message": "Descriptive error message",
  "errors": []
}
```

---

## 1. Authentication Flow

```mermaid
sequenceDiagram
    participant Client
    participant API as Express Auth API
    participant Limiter as Rate Limiter
    participant DB as MongoDB (User)

    Client->>API: POST /api/auth/login { email, password }
    API->>Limiter: Check IP / email attempt budget
    alt Limit Exceeded
        Limiter-->>Client: 429 Too Many Requests
    else Allowed
        API->>DB: Find User by email (+passwordHash)
        API->>API: bcrypt.compare(password, passwordHash)
        alt Valid & Active
            API->>API: Sign JWT { userId, role, organizationId }
            API-->>Client: 200 OK { token, user }
        else Invalid
            API-->>Client: 401 Unauthorized
        end
    end
```

### Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Public (Rate-limited) | Authenticate user and issue JWT |
| `POST` | `/api/auth/logout` | Authenticated | Log out user & record activity |
| `GET` | `/api/auth/me` | Authenticated | Get current user and employee profile |
| `PATCH` | `/api/auth/profile` | Authenticated | Update own display name or password |

---

## 2. Employees (`/api/employees`)

| Method | Endpoint | Role | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/employees` | Admin | Create employee account + linked User (+ optional template) |
| `GET` | `/api/employees` | Admin | List employees with search, department, status filters & progress |
| `GET` | `/api/employees/:id` | Admin / Owner | Get employee details, progress metrics, and tasks |
| `PUT` | `/api/employees/:id` | Admin | Update employee details or status |
| `DELETE` | `/api/employees/:id` | Admin | Deactivate (`?mode=deactivate`) or permanently delete employee |

---

## 3. Onboarding Tasks (`/api/tasks`) & Templates (`/api/templates`)

| Method | Endpoint | Role | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/tasks` | Admin | Create and assign an onboarding task |
| `GET` | `/api/tasks` | Admin / Employee | Admin sees all filtered tasks; Employee sees only own tasks |
| `GET` | `/api/tasks/:id` | Admin / Assignee | Get single task detail |
| `PUT` | `/api/tasks/:id` | Admin | Edit task details |
| `DELETE` | `/api/tasks/:id` | Admin | Delete task |
| `PATCH` | `/api/tasks/:id/status` | Admin / Assignee | Update task status (`pending`, `in_progress`, `completed`) |
| `POST` | `/api/templates` | Admin | Create reusable onboarding template |
| `GET` | `/api/templates` | Admin | List templates |
| `PUT` | `/api/templates/:id` | Admin | Update template |
| `DELETE` | `/api/templates/:id` | Admin | Delete template |
| `POST` | `/api/templates/:id/apply` | Admin | Assign all template tasks to an employee |

---

## 4. Dashboards (`/api/dashboard`)

| Method | Endpoint | Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/dashboard/admin` | Admin | Aggregated KPIs, department progress, recent activities |
| `GET` | `/api/dashboard/employee` | Employee / Admin | Personal completion percentage, task breakdown, upcoming deadlines |
| `GET` | `/api/dashboard/analytics` | Admin | Detailed analytics datasets for Recharts visualizations |

---

## 5. Resources (`/api/resources`)

| Method | Endpoint | Role | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/resources` | Admin | Upload handbook/policy/guide (`multipart/form-data`) |
| `GET` | `/api/resources` | Authenticated | List resources authorized for user's role & department |
| `GET` | `/api/resources/:id` | Authenticated | Get resource metadata (access-checked) |
| `GET` | `/api/resources/:id/download` | Authenticated | Download authorized resource file |
| `DELETE` | `/api/resources/:id` | Admin | Delete resource metadata and file |

---

## 6. AI Assistant & Knowledge Base (`/api/ai`)

| Method | Endpoint | Role | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/ai/chat` | Authenticated (Rate-limited) | Ask RAG assistant a question; returns grounded answer + citations |
| `GET` | `/api/ai/chat/history` | Authenticated | Retrieve current user's chat messages |
| `DELETE` | `/api/ai/chat/history` | Authenticated | Clear current user's chat history |
| `POST` | `/api/ai/documents/upload` | Admin | Upload PDF/DOCX/TXT, chunk, embed, and upsert into Pinecone |
| `GET` | `/api/ai/documents` | Admin / Employee | Admin sees all; Employee sees authorized knowledge base sources |
| `DELETE` | `/api/ai/documents/:id` | Admin | Delete document vectors from Pinecone and remove record |

---

## 7. Notifications (`/api/notifications`)

| Method | Endpoint | Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/notifications` | Authenticated | List notifications for current user (+ sync upcoming/overdue alerts) |
| `PATCH` | `/api/notifications/:id/read` | Authenticated | Mark specific notification as read |
| `PATCH` | `/api/notifications/read-all` | Authenticated | Mark all notifications for current user as read |

