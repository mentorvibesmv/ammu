import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const TEMPLATES_DIR = path.join(ROOT, 'templates');
const THUMB_DIR = path.join(ROOT, 'assets', 'templates', 'thumbnails');
const OUT_FILE = path.join(ROOT, 'data', 'templates.manifest.json');

const BASE_PARTNER_PRICE = 299;

function slugToId(prefix, filename) {
  const stem = filename.replace(/\.html?$/i, '');
  if (/^SAMPLE-/i.test(stem)) return stem.toUpperCase();
  const clean = stem
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toUpperCase();
  return `${prefix}-${clean}`;
}

function filenameToTitle(filename, htmlTitle) {
  const stem = filename.replace(/\.html?$/i, '');
  if (/^SAMPLE-/i.test(stem) && htmlTitle) {
    return htmlTitle.replace(/\s*\(Temporary Sample\)\s*/i, '').trim();
  }
  if (/^gemini-code-/i.test(stem) && htmlTitle) {
    return htmlTitle.trim();
  }
  if (stem.includes('_')) {
    return stem
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return stem;
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function detectOccasion(title, snippet) {
  const text = `${title} ${snippet}`;
  if (/wedding|marriage|kalyanam|muhurtham|vows|bride|groom|martinez/i.test(text)) return 'Wedding';
  if (/engagement|betrothal/i.test(text)) return 'Engagement';
  if (/reception/i.test(text)) return 'Reception';
  if (/birthday/i.test(text)) return 'Birthday';
  if (/housewarming|griha/i.test(text)) return 'Housewarming';
  if (/baby shower|valaikappu/i.test(text)) return 'Baby Shower';
  if (/anniversary/i.test(text)) return 'Anniversary';
  return 'Wedding';
}

function detectAspectRatio(fmt, html) {
  if (fmt === 'video') return '9 / 16';
  if (fmt === 'poster') {
    const m = html.match(/aspect-ratio:\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/i);
    if (m) return `${Math.round(Number(m[1]))} / ${Math.round(Number(m[2]))}`;
    return '4 / 5';
  }
  return '4 / 3';
}

function findMatchingThumbnail(stem) {
  if (!fs.existsSync(THUMB_DIR)) return '';
  const files = fs.readdirSync(THUMB_DIR);
  const candidates = [
    `${stem}.webp`,
    `${stem}.jpg`,
    `${stem}.jpeg`,
    `${stem}.png`,
  ];
  for (const c of candidates) {
    const match = files.find((f) => f.toLowerCase() === c.toLowerCase());
    if (match) return `assets/templates/thumbnails/${match}`;
  }
  return '';
}

function scanFormat(fmt, prefix) {
  const dir = path.join(TEMPLATES_DIR, fmt);
  if (!fs.existsSync(dir)) return [];

  const entries = fs
    .readdirSync(dir)
    .filter((f) => /\.html?$/i.test(f))
    .sort((a, b) => a.localeCompare(b));

  return entries.map((file) => {
    const absPath = path.join(dir, file);
    const stat = fs.statSync(absPath);
    const html = fs.readFileSync(absPath, 'utf8');
    const stem = file.replace(/\.html?$/i, '');

    const rawTitle = ((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(/\s+/g, ' ').trim();
    const htmlTitle = decodeHtmlEntities(rawTitle);
    const title = filenameToTitle(file, htmlTitle);
    const id = slugToId(prefix, file);
    const isSample = /^SAMPLE-/i.test(stem) || /TEMPORARY SAMPLE/i.test(html);
    const hasTamil = /[\u0B80-\u0BFF]/.test(html);
    const languages = hasTamil ? ['Tamil', 'English'] : ['English'];
    const occasion = detectOccasion(htmlTitle, html.slice(0, 2500));
    const aspectRatio = detectAspectRatio(fmt, html);
    const thumbnail = findMatchingThumbnail(stem);
    const previewSrc = `templates/${fmt}/${file}`;

    const dimensions =
      fmt === 'web'
        ? 'Responsive Web'
        : fmt === 'video'
          ? '9:16 Animation Preview'
          : `${aspectRatio.replace(/\s+/g, '')} Poster`;

    const description =
      fmt === 'web'
        ? htmlTitle && htmlTitle !== title
          ? htmlTitle
          : `Interactive responsive web invitation template (${title}).`
        : fmt === 'poster'
          ? htmlTitle && htmlTitle !== title
            ? `${htmlTitle} — HTML poster invitation.`
            : `Printable & shareable HTML poster invitation (${dimensions}).`
          : 'Temporary animated HTML video-style preview (replace with final MP4 when ready).';

    return {
      id,
      title,
      format: fmt,
      occasion,
      languages,
      previewType: 'html_web',
      htmlPath: previewSrc,
      previewSrc,
      thumbnail,
      aspectRatio,
      dimensions,
      displayStatus: 'Active',
      status: isSample ? 'sample' : 'production',
      price: BASE_PARTNER_PRICE,
      sizeKb: Math.round((stat.size / 1024) * 10) / 10,
      description,
    };
  });
}

const templates = [
  ...scanFormat('web', 'WEB'),
  ...scanFormat('poster', 'POS'),
];

const manifest = {
  schemaVersion: '3.0.0',
  generatedAt: new Date().toISOString(),
  counts: {
    total: templates.length,
    web: templates.filter((t) => t.format === 'web').length,
    poster: templates.filter((t) => t.format === 'poster').length,
  },
  templates,
};

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log(`Generated ${path.relative(ROOT, OUT_FILE)}: ${manifest.counts.total} templates (web: ${manifest.counts.web}, poster: ${manifest.counts.poster})`);
