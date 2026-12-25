import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const errors = [];

// 1. Validate required project files
const requiredFiles = [
  'index.html',
  'css/styles.css',
  'js/app.js',
  'js/ui.js',
  'js/walkthrough.js',
  'js/templates.js',
  'js/calculator.js',
  'js/registration.js',
  'data/templates.manifest.json',
  'api/partner-register.js',
  'api/health.js',
  'lib/validation.js',
  'lib/sheets.js',
  'lib/rate-limit.js',
  'Code.gs',
  'GOOGLE_SHEETS_SETUP.md',
  'vercel.json',
  '.env.example',
  '.gitignore',
  'README.md',
];

for (const rel of requiredFiles) {
  if (!fs.existsSync(path.join(ROOT, rel))) {
    errors.push(`Missing required file: ${rel}`);
  }
}

// 2. Validate JSON files
for (const jsonRel of ['package.json', 'vercel.json', 'data/templates.manifest.json']) {
  try {
    JSON.parse(fs.readFileSync(path.join(ROOT, jsonRel), 'utf8'));
  } catch (err) {
    errors.push(`Invalid JSON in ${jsonRel}: ${err.message}`);
  }
}

// 3. Ensure no secrets or private keys leaked in frontend/public files
const scanDirs = ['index.html', 'css', 'js', 'data'];
const secretPatterns = [
  /BEGIN [A-Z ]*PRIVATE KEY/i,
  /APPS_SCRIPT_SECRET_KEY/,
  /APPS_SCRIPT_WEB_APP_URL/,
  /script\.google\.com\/macros\/s\//i,
  /GOOGLE_PRIVATE_KEY/,
  /GOOGLE_SERVICE_ACCOUNT_EMAIL/,
  /gserviceaccount\.com/i,
  /AKIA[0-9A-Z]{16}/,
];

function walk(target) {
  const full = path.join(ROOT, target);
  if (!fs.existsSync(full)) return [];
  const stat = fs.statSync(full);
  if (stat.isFile()) return [full];
  let results = [];
  for (const entry of fs.readdirSync(full)) {
    results = results.concat(walk(path.join(target, entry)));
  }
  return results;
}

for (const item of scanDirs) {
  for (const file of walk(item)) {
    const content = fs.readFileSync(file, 'utf8');
    for (const pat of secretPatterns) {
      if (pat.test(content)) {
        errors.push(`Secret pattern ${pat} found in public file: ${path.relative(ROOT, file)}`);
      }
    }
    if (/localStorage|sessionStorage/.test(content)) {
      errors.push(`Forbidden browser storage usage found in: ${path.relative(ROOT, file)}`);
    }
  }
}

// 4. Verify index.html local asset links exist
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const localRefs = [...html.matchAll(/(?:href|src)="([^"#?]+)"/g)]
  .map((m) => m[1])
  .filter((ref) => !/^https?:\/\//i.test(ref) && !ref.startsWith('/api/'));

for (const ref of localRefs) {
  const resolved = path.join(ROOT, ref);
  if (!fs.existsSync(resolved)) {
    errors.push(`Broken local asset reference in index.html: ${ref}`);
  }
}

// 5. Verify every template & thumbnail path in data/templates.manifest.json exists with exact casing
function existsExactCase(relPath) {
  const parts = relPath.split(/[\\/]/).filter(Boolean);
  let cur = ROOT;
  for (const part of parts) {
    if (!fs.existsSync(cur)) return false;
    const entries = fs.readdirSync(cur);
    if (!entries.includes(part)) return false;
    cur = path.join(cur, part);
  }
  return fs.existsSync(cur);
}

try {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/templates.manifest.json'), 'utf8'));
  const seenIds = new Set();
  for (const tpl of manifest.templates || []) {
    if (!tpl.id || seenIds.has(tpl.id)) {
      errors.push(`Duplicate or missing template id in manifest: ${tpl.id}`);
    }
    seenIds.add(tpl.id);
    if (tpl.previewSrc && !existsExactCase(tpl.previewSrc)) {
      errors.push(`Missing or wrong-case template previewSrc: ${tpl.previewSrc}`);
    }
    if (tpl.thumbnail && !existsExactCase(tpl.thumbnail)) {
      errors.push(`Missing or wrong-case template thumbnail: ${tpl.thumbnail}`);
    }
  }
} catch (err) {
  errors.push(`Failed to validate template manifest paths: ${err.message}`);
}

if (errors.length > 0) {
  console.error('Project verification FAILED:\n' + errors.map((e) => ` - ${e}`).join('\n'));
  process.exit(1);
}

console.log('Project verification PASSED: all required files, JSON manifests, local links, and secret hygiene checks succeeded.');
