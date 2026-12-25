# Backend API Documentation

## `POST /api/partner-register`

Lightweight server-side proxy that validates, rate-limits, locks in-flight duplicates, and forwards partnership registrations to the deployed Google Apps Script Web App (`Code.gs`), keeping `APPS_SCRIPT_WEB_APP_URL` and `APPS_SCRIPT_SECRET_KEY` strictly server-side.

### Request Headers
- `Content-Type: application/json` (required; returns `415` otherwise)
- Max body size: `16 KB` (returns `413` if exceeded)

### Request Payload

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `shopName` | string | Yes | 2–120 chars |
| `ownerName` | string | Yes | 2–100 chars |
| `contactNumber` | string | Yes | Valid 10-digit Indian mobile/WhatsApp |
| `email` | string | Yes | Also accepts legacy key `gmailId` |
| `address` | string | Yes | 8–300 chars (also accepts legacy key `shopAddress`) |
| `selectedPlan` | string | Yes | `Starter Partner ₹499/year`, `Studio Partner ₹599/year`, or `Enterprise Partner ₹699/month` |
| `instagramLink` | string | No | `@handle` or URL (also accepts legacy `socialLink`) |
| `shopWebsite` | string | No | Optional website URL stored in Column J |
| `interestedTemplate` | string | No | Written to Column N (`Admin Notes`) as `Interested template: ...` |
| `source` | string | No | Defaults to `Partnership Landing Page` |
| `companyTrap` | string | No | Honeypot field — must remain empty |

### Responses

| HTTP Status | `status` | Meaning |
| --- | --- | --- |
| `201 Created` | `"success"` | Stored and confirmed by Apps Script (`stored: true`). Returns `registrationId`, `submissionDate`, `submissionTime`, `registrationStatus: "NEW"`, `verificationStatus: "PENDING"`, `selectedPlan`. |
| `400 Bad Request` | `"error"` | Validation error (`fieldErrors`) or honeypot spam trigger. |
| `405 Method Not Allowed` | `"error"` | Non-`POST` method used. |
| `409 Conflict` | `"duplicate"` | Duplicate registration within 72h or in-flight request lock. |
| `413 Payload Too Large` | `"error"` | Body exceeds 16 KB. |
| `415 Unsupported Media Type` | `"error"` | Missing `application/json` header. |
| `429 Too Many Requests` | `"error"` | Per-IP rate limit exceeded (`Retry-After` included). |
| `502 Bad Gateway` | `"error"` | Apps Script auth/permission/network failure (`retryable` included). |
| `503 Service Unavailable` | `"error"` | Missing or invalid `APPS_SCRIPT_WEB_APP_URL` / `APPS_SCRIPT_SECRET_KEY`. |
| `504 Gateway Timeout` | `"error"` | Apps Script timed out before confirming storage (`retryable: true`). |

### Preserved Admin Registration Statuses (`Code.gs` & `lib/validation.js`)
`NEW`, `IN_PROGRESS`, `READY`, `CONFIRMED`, `PAYMENT_PENDING`, `PAID`, `PUBLISHED`

*(Apps Script `doPost` also exposes `action: "list"` and `action: "updateStatus"` gated by `APPS_SCRIPT_SECRET_KEY` for future secure server-side admin endpoints.)*

## `GET /api/health`

Returns service readiness (`200 ok` when `APPS_SCRIPT_WEB_APP_URL` and `APPS_SCRIPT_SECRET_KEY` are configured, `503 degraded` otherwise). Never exposes URLs, secrets, or sheet data.
