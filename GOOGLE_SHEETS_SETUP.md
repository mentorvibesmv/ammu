# ARSHIVI – Google Sheets & Apps Script Setup Guide

This project uses **Google Sheets + Google Apps Script (`Code.gs`)** behind the lightweight server-side proxy (`POST /api/partner-register`).

- **No Google Cloud Console required**
- **No Service Account JSON or OAuth key files required**
- **No secret keys exposed in browser HTML/JavaScript**

---

## Understanding Each Configuration Value (Important)

| Variable | What It Is | Example |
| --- | --- | --- |
| `APPS_SCRIPT_WEB_APP_URL` | The public `/exec` URL generated when you deploy `Code.gs` as a Web App. | `https://script.google.com/macros/s/AKfycb.../exec` |
| `APPS_SCRIPT_SECRET_KEY` | **A custom random 32-character shared password** that verifies requests came from your server proxy. **This is NOT your Google Sheet ID.** | `a7f3c91d4b82e06f9c13d5a84e27b610` |
| `SPREADSHEET_ID` *(optional)* | Found inside your Google Sheet URL (`/d/<SPREADSHEET_ID>/edit`). Only needed if you create a standalone script instead of opening **Extensions → Apps Script** directly inside the spreadsheet. | `1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms` |

Generate a fresh 32-character `APPS_SCRIPT_SECRET_KEY` locally:

```bash
node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"
```

---

## Step 1 — Create or Open the Google Spreadsheet

1. Go to [Google Sheets](https://sheets.new) (or open your existing ARSHIVI spreadsheet).
2. Name the spreadsheet:
   **`ARSHIVI – Partnership Registration Database`**
3. Keep or rename the worksheet tab to:
   **`Partner_Registrations`**

> **Important:** Do not create duplicate spreadsheets or worksheets. `Code.gs` preserves existing rows and automatically writes the 16-column header (`A1:P1`) if row 1 is empty.

Exact 16-column schema:

| Col | Header | Default / Notes |
| --- | --- | --- |
| A | Registration ID | Auto-generated (`ARSH-YYYYMMDD-XXXXXX`) |
| B | Submission Date | IST (`YYYY-MM-DD`) |
| C | Submission Time | IST (`HH:mm:ss IST`) |
| D | Shop Name | Required form input |
| E | Owner Name | Required form input |
| F | Contact Number | Normalized (`+91 XXXXX XXXXX`) |
| G | Email Address | Lowercased email |
| H | Shop Address | Required form input |
| I | Instagram / Social Link | Optional normalized URL |
| J | Website | Optional normalized URL |
| K | Selected Partnership Plan | Allowlisted plan string |
| L | Registration Status | `NEW` (supports `NEW`, `IN_PROGRESS`, `READY`, `CONFIRMED`, `PAYMENT_PENDING`, `PAID`, `PUBLISHED`) |
| M | Verification Status | `PENDING` (supports `PENDING`, `VERIFIED`, `NEEDS_INFO`, `REJECTED`) |
| N | Admin Notes | Template inquiry note (if any) / editable by admins |
| O | Source | `Partnership Landing Page` |
| P | Last Updated | ISO UTC timestamp |

---

## Step 2 — Add `Code.gs` via Extensions → Apps Script

1. Inside your Google Spreadsheet, click **Extensions → Apps Script**.
2. Delete any default starter code inside `Code.gs`.
3. Copy the entire contents of [`Code.gs`](./Code.gs) from this repository and paste it into the editor.
4. Click **Save** (`Ctrl+S`).

---

## Step 3 — Configure the Secret Key in Apps Script

1. In the Apps Script editor, click **Project Settings** (gear icon on the left sidebar).
2. Scroll to **Script Properties → Add script property**:
   - **Property:** `APPS_SCRIPT_SECRET_KEY`
   - **Value:** Paste your generated **32-character random key** (NOT your Sheet ID).
3. *(Optional)* Only if you need to override the tab name:
   - **Property:** `SHEET_NAME` → `Partner_Registrations`
4. Click **Save script properties**.

*(Optional quick check: In the Apps Script editor dropdown, choose `initializeArshiviSheet` and click **Run** once to grant Spreadsheet permissions and create/freeze Row 1 immediately.)*

---

## Step 4 — Deploy as a Web App

1. Click **Deploy → New deployment** (top right).
2. Click the gear icon next to **Select type** and select **Web app**.
3. Configure:
   - **Description:** `ARSHIVI Partnership API v1`
   - **Execute as:** `Me` (your Google account that owns the Sheet)
   - **Who has access:** `Anyone` *(required so your server proxy can POST without interactive browser login; requests are still protected by `APPS_SCRIPT_SECRET_KEY` and server-side rate limiting)*
4. Click **Deploy**.
5. Click **Authorize access**, choose your Google account, allow Spreadsheet access (if Google shows an unverified warning for your own script, click **Advanced → Go to [Project] (unsafe) → Allow**).
6. Copy the generated **Web app URL** — it MUST end in **`/exec`**.

> Whenever you edit `Code.gs` later, create a **New version** under **Deploy → Manage deployments → Edit**, otherwise `/exec` keeps running the old code.

---

## Step 5 — Configure Your Hosting Environment & Local Testing

### Local (`.env.local` — gitignored, never commit)

Copy `.env.example` to `.env.local` and fill in:

```env
APPS_SCRIPT_WEB_APP_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
APPS_SCRIPT_SECRET_KEY=YOUR_EXACT_32_CHAR_RANDOM_SECRET
APPS_SCRIPT_TIMEOUT_MS=12000
RATE_LIMIT_MAX_REQUESTS=6
```

### Vercel Production

1. Open your Vercel project → **Settings → Environment Variables**.
2. Add:
   - `APPS_SCRIPT_WEB_APP_URL`
   - `APPS_SCRIPT_SECRET_KEY`
3. Redeploy so the serverless function picks up the new variables.

---

## Step 6 — Initialize & Run a Real End-to-End Test

1. Start the app locally (after saving `.env.local`):
   ```bash
   npm run init-sheet   # Optional: verifies A1:P1 headers via Apps Script
   npm run dev          # Starts http://127.0.0.1:3000
   ```
2. Check health endpoint:
   - Visit `http://127.0.0.1:3000/api/health` → confirm HTTP `200` with `"sheetsConfigured": true` and `"integration": "google-apps-script"`.
3. Submit a clearly marked test registration through the landing page form (e.g., Shop Name: `TEST - Delete Me`, Email: `test@example.com`, Mobile: `9876543210`, Address: `12 Test Road, Madurai`).
4. Confirm:
   - The website displays the confirmation card with a generated `ARSH-YYYYMMDD-XXXXXX` ID.
   - Open your Google Sheet → **`Partner_Registrations`** → verify **1 new row** appeared with accurate **IST Date & Time**, **Registration Status = `NEW`**, **Verification Status = `PENDING`**, and **Source = `Partnership Landing Page`**.
   - Submitting the same shop details again returns a **duplicate warning** (`409 Conflict`) without adding a second row.
5. Delete the test row from the spreadsheet once verified.

---

## Security Notes & Honest Trade-Offs

- Keep `APPS_SCRIPT_SECRET_KEY` **only** in server-side environment variables and Apps Script `Script Properties` — never in `index.html`, `js/*`, or GitHub.
- Keep the Google Spreadsheet sharing set to **Restricted** (only authorized admins).
- Google Apps Script Web Apps with `Who has access: Anyone` rely on the shared secret + server proxy validation + rate limiting + Apps Script `LockService` rather than dedicated per-request OAuth/IAM identity tokens. For higher security requirements or very high traffic volumes, consider a dedicated database or authenticated server API later.

---

## Troubleshooting

| Error / Symptom | Likely Cause | Fix |
| --- | --- | --- |
| `503 BACKEND_NOT_CONFIGURED` | `APPS_SCRIPT_WEB_APP_URL` or `APPS_SCRIPT_SECRET_KEY` missing | Set both in `.env.local` or Vercel Environment Variables and restart/redeploy. |
| `503 INVALID_BACKEND_URL` | URL ends in `/dev` or is not a `script.google.com/macros/s/.../exec` URL | Use the deployed **Web app URL** ending in `/exec`. |
| `502 APPS_SCRIPT_AUTH_FAILED` | Secret key mismatch or missing in Apps Script | Confirm `APPS_SCRIPT_SECRET_KEY` matches identically in `.env.local`/Vercel and Apps Script **Project Settings → Script Properties**. |
| `502 SHEETS_PERMISSION_ERROR` | Web App access not set to `Anyone` or not authorized | Re-deploy with **Execute as: Me** and **Who has access: Anyone**, then run `initializeArshiviSheet` once to grant permissions. |
| `504 STORAGE_TIMEOUT` | Google Sheets took longer than 12 seconds (cold start / busy sheet) | Safe to retry; `LockService` and duplicate check prevent duplicate rows. You can raise `APPS_SCRIPT_TIMEOUT_MS` up to `30000`. |
| `409 DUPLICATE_REGISTRATION` | Same shop + email/phone submitted within 72 hours | Expected behavior protecting against duplicate submissions. |
