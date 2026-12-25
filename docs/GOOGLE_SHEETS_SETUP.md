# Google Sheets & Apps Script Setup

See the complete setup, deployment, testing, and troubleshooting guide in [`GOOGLE_SHEETS_SETUP.md`](../GOOGLE_SHEETS_SETUP.md).

Summary:
- Zero Google Cloud Console / Service Account JSON required.
- Deploy [`Code.gs`](../Code.gs) as a Google Apps Script Web App (`Execute as: Me`, `Who has access: Anyone`).
- Set `APPS_SCRIPT_SECRET_KEY` (custom 32-character random secret — **not** your Sheet ID) in Apps Script **Project Settings → Script Properties**.
- Set `APPS_SCRIPT_WEB_APP_URL` and `APPS_SCRIPT_SECRET_KEY` in `.env.local` (local) or Vercel **Environment Variables** (production).
