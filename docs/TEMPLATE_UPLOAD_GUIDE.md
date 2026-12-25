# Template Upload Guide — ARSHIVI Partnership Portal

This guide uses the **6 temporary sample templates** currently staged in the project so you can see exactly where every file belongs, replace each sample with your real invitation, and add new templates in the future — **with zero JavaScript edits**.

---

## 1. Current Folder Layout (With Temporary Samples)

```text
Partnership/
├── templates/
│   ├── web/
│   │   ├── SAMPLE-WEB-001.html          ← Web HTML template sample 1
│   │   └── SAMPLE-WEB-002.html          ← Web HTML template sample 2
│   ├── poster/
│   │   ├── SAMPLE-POSTER-001.html       ← Poster HTML preview sample 1
│   │   └── SAMPLE-POSTER-002.html       ← Poster HTML preview sample 2
│   └── video/
│       ├── SAMPLE-VIDEO-001.html        ← Video HTML animation sample 1 (not MP4)
│       └── SAMPLE-VIDEO-002.html        ← Video HTML animation sample 2 (not MP4)
├── assets/
│   └── templates/
│       ├── thumbnails/
│       │   ├── SAMPLE-WEB-001.webp      ← Matching card cover (WebP, < 150 KB)
│       │   ├── SAMPLE-WEB-002.webp
│       │   ├── SAMPLE-POSTER-001.webp
│       │   ├── SAMPLE-POSTER-002.webp
│       │   ├── SAMPLE-VIDEO-001.webp
│       │   └── SAMPLE-VIDEO-002.webp
│       └── previews/                    ← Place final Poster images (.webp/.png)
│                                           & compressed Video clips (.mp4/.webm) here
└── data/
    └── templates.manifest.json          ← Single registry loaded automatically
```

---

## 2. Where Each Type of File Goes

| Template Type | Where to Upload | Recommended File Format |
| --- | --- | --- |
| **Web HTML Invitation** | `templates/web/` | Self-contained `.html` (lowercase kebab-case filename) |
| **Poster HTML Preview** | `templates/poster/` | Self-contained `.html` (previewed in sandboxed modal) |
| **Final Poster Image** | `assets/templates/previews/` | `.webp` / `.jpg` / `.png` (`<= 500 KB`, e.g., `1080×1350`) |
| **Video HTML Animation Preview** | `templates/video/` | Self-contained `.html` (clearly labeled HTML preview, not MP4) |
| **Exported Video Preview (MP4/WebM)** | `assets/templates/previews/` (or CDN URL) | Compressed H.264 `.mp4` (`~2–5 MB`). Note: `.gitignore` ignores `*.mp4` by default so large raw renders don't bloat GitHub. Host on a CDN/Blob URL **or** add `!assets/templates/previews/*.mp4` to `.gitignore` for small compressed clips only. |
| **Card Thumbnail** | `assets/templates/thumbnails/` | Real `.webp` image matching your card (`4:3`, `< 150 KB`) |

---

## 3. Naming Files & Assigning Unique Template IDs

- **Filename rules:** Use simple lowercase kebab-case or uppercase IDs with **no spaces or parentheses**:
  - Good: `royal-madurai-wedding.html`, `WEB-001.webp`
  - Avoid: `My Final Invite (1).html`
- **Template IDs:** Assign your own stable, unique code in `data/templates.manifest.json` (IDs are **not** auto-generated, so reordering never breaks saved inquiry notes in Google Sheets):
  - Web: `WEB-001`, `WEB-002`, ...
  - Poster: `POS-001`, `POS-002`, ...
  - Video: `VID-001`, `VID-002`, ...

---

## 4. Supported Manifest Fields (`data/templates.manifest.json`)

Every object inside `"templates": [ ... ]` supports:

| Field | Required | Purpose |
| --- | --- | --- |
| `id` | Recommended | Unique template ID shown on card, modal & inquiry note |
| `title` | **Yes** | Display name on the card & modal |
| `occasion` | Recommended | Displayed on card & populates Occasion dropdown when 2+ occasions exist |
| `languages` | Optional | Array such as `["Tamil", "English"]` |
| `thumbnail` | Recommended | Relative path to `.webp` card cover image |
| `previewSrc` | **Yes** (or `thumbnail`) | Relative path or HTTPS URL opened in the modal |
| `aspectRatio` | Optional | Card image ratio (e.g., `"4 / 3"`, `"4 / 5"`, `"9 / 16"`) |
| `dimensions` | Optional | Metadata shown inside modal header |
| `description` | Optional | Short 1–2 line summary on the card |
| `previewType` | Optional | **Auto-detected** from file extension (`.html` → iframe, `.webp`/`.png`/`.jpg` → image viewer, `.mp4`/`.webm` → `<video>` player) |
| `planTier` | Optional | Add `"enterprise_exclusive"` to display the burgundy **Enterprise** badge |
| `status` | Optional | Items marked `"awaiting_production_asset"`, `"placeholder"`, or `"draft"` are automatically hidden |

---

## 5. Replacing a Temporary Sample With Your Real Template (Before & After)

### Step A — Upload Your Real Files
1. Delete (or replace) `templates/web/SAMPLE-WEB-001.html` and add your real file, e.g. `templates/web/madurai-temple-wedding.html`.
2. Delete (or replace) `assets/templates/thumbnails/SAMPLE-WEB-001.webp` and add your real compressed thumbnail, e.g. `assets/templates/thumbnails/WEB-001.webp`.

### Step B — Update `data/templates.manifest.json`

**Before (temporary sample entry):**
```json
{
  "id": "SAMPLE-WEB-001",
  "title": "Ivory Arch Wedding Website",
  "occasion": "Wedding",
  "languages": ["English"],
  "thumbnail": "assets/templates/thumbnails/SAMPLE-WEB-001.webp",
  "previewSrc": "templates/web/SAMPLE-WEB-001.html",
  "aspectRatio": "4 / 3",
  "dimensions": "Responsive Web",
  "description": "TEMPORARY SAMPLE – REPLACE WITH YOUR OWN TEMPLATE. Full guest-facing wedding webpage with arch hero, schedule, and demo RSVP."
}
```

**After (your real production template):**
```json
{
  "id": "WEB-001",
  "title": "Madurai Temple Heritage Wedding",
  "occasion": "Wedding",
  "languages": ["Tamil", "English"],
  "thumbnail": "assets/templates/thumbnails/WEB-001.webp",
  "previewSrc": "templates/web/madurai-temple-wedding.html",
  "aspectRatio": "4 / 3",
  "dimensions": "Responsive Web",
  "description": "Full South Indian wedding invitation website with Muhurtham schedule, map, gallery, and RSVP."
}
```

### Example for Final Exported Poster Image & Video MP4

```json
{
  "id": "POS-001",
  "title": "Kanjeevaram Temple Arch Poster",
  "occasion": "Wedding",
  "languages": ["Tamil", "English"],
  "thumbnail": "assets/templates/thumbnails/POS-001.webp",
  "previewSrc": "assets/templates/previews/POS-001-full.webp",
  "aspectRatio": "4 / 3",
  "dimensions": "1080 × 1350 px",
  "description": "Portrait digital invitation ready for WhatsApp sharing."
},
{
  "id": "VID-001",
  "title": "Temple Doors Kolam Reel",
  "occasion": "Wedding",
  "languages": ["Tamil", "English"],
  "thumbnail": "assets/templates/thumbnails/VID-001.webp",
  "previewSrc": "https://your-cdn-domain.com/videos/VID-001.mp4",
  "aspectRatio": "4 / 3",
  "dimensions": "1080 × 1920 px · 18s",
  "description": "Compressed vertical wedding reel for WhatsApp Status."
}
```

---

## 6. Removing All Temporary Samples

If you delete all 6 `SAMPLE-*.html` files, all 6 `SAMPLE-*.webp` thumbnails, and remove their 6 objects from `"templates": []` in `data/templates.manifest.json`, the website continues working smoothly and displays a calm `"Templates Coming Soon"` message with zero broken paths or errors.

---

## 7. Verify After Every Upload

1. Run `npm run check` in the project folder to confirm `templates.manifest.json` is valid JSON and no secrets leaked.
2. Refresh `http://127.0.0.1:3000/` (or your live Vercel URL).
3. Confirm the new template card appears with its real thumbnail, title, and occasion.
4. Click **Preview** to test the modal (Mobile/Desktop toggle for `.html`, image viewer for `.webp`/`.png`/`.jpg`, video player for `.mp4`/`.webm`).
5. Click **Select** to confirm the template title and ID pre-fill in the registration inquiry note.
6. Check the browser console for any 404 or asset warnings before pushing to GitHub.

### Technical Note on HTML Previews
HTML templates run inside `<iframe sandbox="allow-scripts allow-forms">` (**without** `allow-same-origin`). Keep assets inside `Partnership/` (never `../`), avoid spaces in filenames, and keep thumbnails below `150 KB` for fast mobile loading.
