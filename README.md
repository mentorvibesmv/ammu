# ARSHIVI Partnership Registration Portal

Official Partnership Registration Landing Page and secure Google Sheets registration backend for ARSHIVI (`அர்ஷிவி`).

## Architecture

```text
Browser (Vanilla HTML / CSS / ES Modules)
   │  POST /api/partner-register
   ▼
Vercel Serverless Function (Node.js, zero npm runtime deps)
   │  RS256 Service Account JWT -> OAuth2 Access Token (cached)
   ▼
Google Sheets REST API v4 (RAW insert mode, retry w/ backoff)
   ▼
Spreadsheet: "ARSHIVI – Partnership Registration Database"
Worksheet:   "Partner_Registrations" (Columns A–P)
```

- **No frontend framework or build step** — fast, clean static delivery on Vercel.
- **No browser storage** (`localStorage` / `sessionStorage`) — permanent storage lives strictly in Google Sheets via the serverless API.
- **Zero exposed secrets** — Service Account credentials remain exclusively in Vercel Environment Variables.

## Folder Structure

```text
Partnership/
├── api/
│   ├── health.js                  # Read-only health check (no secrets exposed)
│   └── partner-register.js        # Hardened POST registration handler
├── assets/
│   ├── README.md
│   └── templates/                 # Production thumbnails & optimized previews
├── css/
│   └── styles.css                 # Ivory, Champagne, Gold & Selective Burgundy system
├── data/
│   └── templates.manifest.json    # Format-aware template catalog schema
├── docs/
│   ├── API.md                     # Backend API specification
│   ├── DEPLOYMENT.md              # GitHub + Vercel deployment guide
│   └── GOOGLE_SHEETS_SETUP.md     # Spreadsheet & Service Account setup
├── js/
│   ├── app.js                     # Module bootstrapper
│   ├── calculator.js              # Profit Calculator + plan break-even
│   ├── registration.js            # Validation, duplicate handling & API submit
│   ├── templates.js               # Manifest-driven gallery & format-aware modal
│   ├── ui.js                      # Header, mobile drawer, safe toast & reveals
│   └── walkthrough.js             # Self-paced 4-step interactive walkthrough
├── lib/
│   ├── rate-limit.js              # Sliding-window IP limit + in-flight mutex
│   ├── sheets.js                  # Google Sheets REST API v4 + JWT + retry
│   └── validation.js              # Sanitization, normalization & A–P schema
├── scripts/
│   ├── dev-server.mjs             # Local HTTP server serving static + /api/*
│   ├── init-sheet.mjs             # Creates/verifies Partner_Registrations A1:P1
│   └── verify-project.mjs         # File, JSON, broken-link & secret hygiene check
├── templates/
│   └── README.md                  # Drop-in instructions for Web/Poster/Video HTMLs
├── tests/
│   └── backend.test.mjs           # Automated unit & integration tests (node:test)
├── .env.example                   # Variable names only (zero secrets)
├── .gitignore                     # Protects .env, keys, and raw MP4 files
├── index.html                     # Main Partnership Registration Landing Page
├── package.json
└── vercel.json                    # Vercel routing & security headers
```

## Quick Local Commands

```bash
# Run automated backend tests
npm test

# Run static project & secret-hygiene checks
npm run check

# Run local static + serverless API preview server (http://127.0.0.1:3000)
npm run dev

# Initialize/verify the Partner_Registrations header row once .env.local is configured
npm run init-sheet
```

## Documentation

- [Google Sheets Setup Guide](docs/GOOGLE_SHEETS_SETUP.md)
- [API Reference](docs/API.md)
- [GitHub & Vercel Deployment Guide](docs/DEPLOYMENT.md)
- [Production Template Staging](templates/README.md)

## Template Status Note

`data/templates.manifest.json` is pre-configured with 9 structured format slots across **Web**, **Poster (1080×1350)**, and **Video (1080×1920)** marked `"status": "awaiting_production_asset"`. Replace them with approved final thumbnails, HTML files, and compressed preview MP4s before switching each item to `"production"`.
