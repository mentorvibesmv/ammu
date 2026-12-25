# GitHub & Vercel Deployment Guide

## 1. Push to a Dedicated GitHub Repository

From inside `Partnership/`:

```bash
# Confirm no secrets or .env files are staged
git status

# Create a private/dedicated repo on GitHub named e.g. `arshivi-partnership-portal`, then:
git remote add origin https://github.com/<your-username>/arshivi-partnership-portal.git
git branch -M main
git push -u origin main
```

## 2. Import Into Vercel

1. Sign in at [vercel.com](https://vercel.com) and click **Add New → Project**.
2. Import your `arshivi-partnership-portal` GitHub repository.
3. Project Settings:
   - **Framework Preset:** `Other` (static HTML + Vercel Functions, no build step needed)
   - **Root Directory:** `./`
   - **Build Command:** *(leave empty)*
   - **Output Directory:** *(leave empty)*
   - **Node.js Version:** `20.x` or `22.x` / `24.x`

## 3. Configure Vercel Environment Variables

Go to **Project Settings → Environment Variables** and add these for **Production** (and Preview if desired):

| Variable | Required | Description |
| --- | --- | --- |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Yes | Service account email from JSON key |
| `GOOGLE_PRIVATE_KEY` | Yes | Full PEM private key (keep `\n` escapes intact) |
| `GOOGLE_SHEET_ID` | Yes | Spreadsheet ID from Google Sheets URL |
| `GOOGLE_SHEET_NAME` | No | Defaults to `Partner_Registrations` |
| `ALLOWED_ORIGINS` | No | Comma-separated origins if embedding cross-origin |
| `DUPLICATE_WINDOW_HOURS` | No | Defaults to `72` |
| `RATE_LIMIT_MAX_REQUESTS` | No | Defaults to `6` per 15 min per IP |

> **Tip:** Never paste credentials into frontend files or commit `.env.local`.

## 4. Deploy & Verify End-to-End

1. Click **Deploy** (or push to `main` to trigger deployment).
2. Open `https://<your-vercel-domain>/api/health` and confirm:
   ```json
   { "status": "ok", "sheetsConfigured": true }
   ```
3. Open `https://<your-vercel-domain>/` on desktop and mobile.
4. Submit a clearly marked test registration (e.g., Shop Name: `TEST – ARSHIVI QA Shop`).
5. Confirm:
   - Success screen displays a unique `ARSH-YYYYMMDD-XXXXXX` ID.
   - Row appears in `Partner_Registrations` with Status `NEW`, Verification `PENDING`, exact IST timestamp, and all submitted columns `A–P`.
   - Resubmitting the identical details returns a polite duplicate notice (`409 Conflict`).
6. Delete the test row from Google Sheets before opening public registrations.

## Production Hardening Note

The built-in sliding-window rate limiter protects warm serverless instances. For high-traffic ad campaigns, consider enabling **Vercel Firewall** rate-limiting rules on `POST /api/partner-register` for globally distributed enforcement.
