import fs from 'node:fs';
import path from 'node:path';
import { getSheetsConfig, ensureSheetHeaders } from '../lib/sheets.js';

function loadEnvFiles() {
  for (const filename of ['.env.local', '.env']) {
    const envPath = path.resolve(process.cwd(), filename);
    if (!fs.existsSync(envPath)) continue;
    const content = fs.readFileSync(envPath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const cleanLine = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
      const eqIdx = cleanLine.indexOf('=');
      if (eqIdx === -1) continue;
      const key = cleanLine.slice(0, eqIdx).trim();
      let val = cleanLine.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key] && val !== '') process.env[key] = val;
    }
  }
}

loadEnvFiles();

const config = getSheetsConfig(process.env);
if (!config.configured) {
  if (config.invalidUrl) {
    console.error('APPS_SCRIPT_WEB_APP_URL must be a valid https://script.google.com/macros/s/.../exec URL.');
  } else {
    console.error('Missing required environment variables:', config.missing.join(', '));
  }
  console.error('Set them in .env.local or your shell before running `npm run init-sheet`.');
  process.exit(1);
}

try {
  const result = await ensureSheetHeaders(config);
  console.log('Initialized Google Sheet via Apps Script successfully:');
  console.log(`- Spreadsheet: ${result.spreadsheetTitle}`);
  console.log(`- Worksheet:   ${result.sheetName} (sheetId: ${result.sheetId})`);
  console.log(`- Columns:     A1:P1 (${result.columns} columns)`);
  console.log((result.headers || []).map((h, i) => `  ${String.fromCharCode(65 + i)}: ${h}`).join('\n'));
} catch (err) {
  console.error('Sheet initialization failed:', err.message);
  process.exit(1);
}
