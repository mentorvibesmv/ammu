/**
 * ARSHIVI Partnership Registration Backend — Google Apps Script (Code.gs)
 *
 * Zero Google Cloud Console / Service Account required.
 * Connects directly to the bound Google Spreadsheet (or Script Property `SPREADSHEET_ID`).
 *
 * Required Script Properties (Project Settings -> Script Properties):
 *   - APPS_SCRIPT_SECRET_KEY : 32-character random shared secret (NOT your Sheet ID)
 *
 * Optional Script Properties:
 *   - SPREADSHEET_ID         : Only needed if this script is standalone (not bound to the Sheet)
 *   - SHEET_NAME             : Defaults to "Partner_Registrations"
 *   - DUPLICATE_WINDOW_HOURS : Defaults to "72"
 *
 * NOTE: Never expose APPS_SCRIPT_SECRET_KEY in frontend HTML/JS. Call this Web App
 * strictly through the server-side proxy (`POST /api/partner-register`).
 */

var DEFAULT_SHEET_NAME = 'Partner_Registrations';
var DEFAULT_DUPLICATE_WINDOW_HOURS = 72;
var TIMEZONE_IST = 'Asia/Kolkata';

var SHEET_HEADERS = [
  'Registration ID',          // A
  'Submission Date',          // B
  'Submission Time',          // C
  'Shop Name',                // D
  'Owner Name',               // E
  'Contact Number',           // F
  'Email Address',            // G
  'Shop Address',             // H
  'Instagram / Social Link',  // I
  'Website',                  // J
  'Selected Partnership Plan',// K
  'Registration Status',      // L
  'Verification Status',      // M
  'Admin Notes',              // N
  'Source',                   // O
  'Last Updated',             // P
];

var ALLOWED_PLANS = [
  'Starter Partner ₹499/year',
  'Studio Partner ₹599/year',
  'Enterprise Partner ₹699/month',
];

var REGISTRATION_STATUSES = [
  'NEW',
  'IN_PROGRESS',
  'READY',
  'CONFIRMED',
  'PAYMENT_PENDING',
  'PAID',
  'PUBLISHED',
];

var INACTIVE_DUPLICATE_STATUSES = ['REJECTED', 'CANCELLED', 'DUPLICATE'];

var VERIFICATION_STATUSES = [
  'PENDING',
  'VERIFIED',
  'NEEDS_INFO',
  'REJECTED',
];

var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* ==========================================================================
   ENTRYPOINTS
   ========================================================================== */

/**
 * Lightweight GET health endpoint (never exposes secrets, emails, or sheet data).
 */
function doGet() {
  var props = PropertiesService.getScriptProperties();
  var configured = Boolean(props.getProperty('APPS_SCRIPT_SECRET_KEY'));
  return jsonResponse({
    status: configured ? 'ok' : 'degraded',
    service: 'arshivi-apps-script',
    configured: configured,
    sheetName: getSheetName_(),
    timestamp: new Date().toISOString(),
  });
}

/**
 * Main POST API handler. Supports actions:
 *   - "register" (default): validate, deduplicate, and append a new A:P row
 *   - "init"              : create/verify the Partner_Registrations A1:P1 header row
 *   - "health"            : authenticated configuration check
 *   - "list"              : admin-ready read (gated by secretKey)
 *   - "updateStatus"      : admin-ready status update (gated by secretKey)
 */
function doPost(e) {
  var payload;
  try {
    var rawBody = e && e.postData && e.postData.contents ? String(e.postData.contents) : '';
    if (!rawBody) {
      return jsonResponse({ status: 'error', code: 'EMPTY_BODY', error: 'Request body is required.' });
    }
    if (rawBody.length > 16384) {
      return jsonResponse({ status: 'error', code: 'PAYLOAD_TOO_LARGE', error: 'Request payload too large.' });
    }
    payload = JSON.parse(rawBody);
  } catch (parseErr) {
    return jsonResponse({ status: 'error', code: 'INVALID_JSON', error: 'Malformed JSON request body.' });
  }

  // Constant-time secret key verification
  var authCheck = verifySecretKey_(payload && payload.secretKey);
  if (!authCheck.ok) {
    return jsonResponse({
      status: 'error',
      code: authCheck.code,
      error: authCheck.error,
    });
  }

  var action = cleanText_(payload.action || 'register', 32).toLowerCase();

  try {
    if (action === 'health') {
      var sheet = getOrCreateSheet_(false);
      return jsonResponse({
        status: 'ok',
        configured: true,
        sheetExists: Boolean(sheet),
        sheetName: getSheetName_(),
        timestamp: new Date().toISOString(),
      });
    }

    if (action === 'init') {
      return handleInit_();
    }

    if (action === 'list') {
      return handleList_(payload);
    }

    if (action === 'updatestatus') {
      return handleUpdateStatus_(payload);
    }

    if (action === 'register') {
      return handleRegister_(payload);
    }

    return jsonResponse({
      status: 'error',
      code: 'UNKNOWN_ACTION',
      error: 'Unsupported action requested.',
    });
  } catch (err) {
    // Log generic error code only — never log secrets or personal registration fields.
    console.error('ARSHIVI Apps Script error: ' + (err && err.name ? err.name : 'Error'));
    return jsonResponse({
      status: 'error',
      code: 'SHEET_ERROR',
      error: 'Unable to access the registration spreadsheet right now.',
    });
  }
}

/* ==========================================================================
   ACTION HANDLERS
   ========================================================================== */

function handleInit_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonResponse({ status: 'error', code: 'LOCK_TIMEOUT', error: 'Spreadsheet is busy. Please retry.' });
  }
  try {
    var sheet = getOrCreateSheet_(true);
    ensureHeaders_(sheet);
    return jsonResponse({
      status: 'success',
      spreadsheetTitle: sheet.getParent().getName(),
      sheetName: sheet.getName(),
      sheetId: sheet.getSheetId(),
      columns: SHEET_HEADERS.length,
      headers: SHEET_HEADERS,
    });
  } finally {
    lock.releaseLock();
  }
}

function handleRegister_(payload) {
  var validation = validateRegistration_(payload);
  if (!validation.valid) {
    var errOut = {
      status: 'error',
      code: validation.code || 'VALIDATION_ERROR',
      error: validation.error,
    };
    if (validation.fieldErrors) errOut.fieldErrors = validation.fieldErrors;
    return jsonResponse(errOut);
  }

  var data = validation.data;

  // Serialize concurrent submissions to prevent duplicate rows / race conditions
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonResponse({
      status: 'error',
      code: 'LOCK_TIMEOUT',
      error: 'Another registration is currently being saved. Please retry in a moment.',
      retryable: true,
    });
  }

  try {
    var sheet = getOrCreateSheet_(true);
    ensureHeaders_(sheet);

    var now = new Date();
    var windowHours = getDuplicateWindowHours_();
    var dup = findDuplicate_(sheet, data, windowHours, now);

    if (dup.isDuplicate) {
      return jsonResponse({
        status: 'duplicate',
        code: 'DUPLICATE_REGISTRATION',
        registrationId: dup.existingRegistrationId,
        error:
          'We already received a recent registration for this shop (' +
          dup.existingRegistrationId +
          '). Our team will contact you for verification.',
      });
    }

    var registrationId = generateRegistrationId_(now);
    var ts = getIstTimestampParts_(now);

    var rowValues = [
      registrationId,          // A: Registration ID
      ts.submissionDate,       // B: Submission Date (IST)
      ts.submissionTime,       // C: Submission Time (IST)
      data.shopName,           // D: Shop Name
      data.ownerName,          // E: Owner Name
      data.contactNumber,      // F: Contact Number
      data.email,              // G: Email Address
      data.address,            // H: Shop Address
      data.instagramLink,      // I: Instagram / Social Link
      data.website,            // J: Website
      data.selectedPlan,       // K: Selected Partnership Plan
      'NEW',                   // L: Registration Status
      'PENDING',               // M: Verification Status
      data.adminNotes,         // N: Admin Notes
      data.source,             // O: Source
      ts.isoTimestamp,         // P: Last Updated (ISO UTC)
    ];

    // Write as plain text so phone numbers keep formatting and formulas never execute
    var nextRow = Math.max(2, sheet.getLastRow() + 1);
    var range = sheet.getRange(nextRow, 1, 1, SHEET_HEADERS.length);
    range.setNumberFormat('@');
    range.setValues([rowValues]);
    SpreadsheetApp.flush();

    return jsonResponse({
      status: 'success',
      stored: true,
      registrationId: registrationId,
      rowNumber: nextRow,
      submissionDate: ts.submissionDate,
      submissionTime: ts.submissionTime,
      registrationStatus: 'NEW',
      verificationStatus: 'PENDING',
      selectedPlan: data.selectedPlan,
      message: 'Your partnership application has been saved successfully.',
    });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Admin-compatible read endpoint (only callable via trusted server proxy with secretKey).
 */
function handleList_(payload) {
  var sheet = getOrCreateSheet_(false);
  if (!sheet || sheet.getLastRow() < 2) {
    return jsonResponse({ status: 'success', total: 0, records: [] });
  }

  var filterStatus = cleanText_(payload.statusFilter || '', 32).toUpperCase();
  var limit = Math.min(500, Math.max(1, Number(payload.limit) || 100));
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, SHEET_HEADERS.length).getValues();
  var records = [];

  for (var i = rows.length - 1; i >= 0 && records.length < limit; i -= 1) {
    var r = rows[i];
    var status = String(r[11] || '').trim().toUpperCase();
    if (filterStatus && status !== filterStatus) continue;
    records.push({
      registrationId: String(r[0] || ''),
      submissionDate: String(r[1] || ''),
      submissionTime: String(r[2] || ''),
      shopName: String(r[3] || ''),
      ownerName: String(r[4] || ''),
      contactNumber: String(r[5] || ''),
      email: String(r[6] || ''),
      address: String(r[7] || ''),
      instagramLink: String(r[8] || ''),
      website: String(r[9] || ''),
      selectedPlan: String(r[10] || ''),
      registrationStatus: status || 'NEW',
      verificationStatus: String(r[12] || 'PENDING'),
      adminNotes: String(r[13] || ''),
      source: String(r[14] || ''),
      lastUpdated: String(r[15] || ''),
    });
  }

  return jsonResponse({ status: 'success', total: records.length, records: records });
}

/**
 * Admin-compatible status update endpoint (preserves workflow statuses).
 */
function handleUpdateStatus_(payload) {
  var registrationId = cleanText_(payload.registrationId || '', 40);
  if (!registrationId) {
    return jsonResponse({ status: 'error', code: 'VALIDATION_ERROR', error: 'registrationId is required.' });
  }

  var newRegStatus = cleanText_(payload.registrationStatus || '', 32).toUpperCase();
  var newVerStatus = cleanText_(payload.verificationStatus || '', 32).toUpperCase();
  var hasNotes = Object.prototype.hasOwnProperty.call(payload, 'adminNotes');

  var allowedUpdates = REGISTRATION_STATUSES.concat(INACTIVE_DUPLICATE_STATUSES);
  if (newRegStatus && allowedUpdates.indexOf(newRegStatus) === -1) {
    return jsonResponse({
      status: 'error',
      code: 'INVALID_STATUS',
      error: 'Unsupported registrationStatus value.',
    });
  }
  if (newVerStatus && VERIFICATION_STATUSES.indexOf(newVerStatus) === -1) {
    return jsonResponse({
      status: 'error',
      code: 'INVALID_VERIFICATION_STATUS',
      error: 'Unsupported verificationStatus value.',
    });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonResponse({ status: 'error', code: 'LOCK_TIMEOUT', error: 'Spreadsheet is busy. Please retry.' });
  }

  try {
    var sheet = getOrCreateSheet_(false);
    if (!sheet || sheet.getLastRow() < 2) {
      return jsonResponse({ status: 'error', code: 'NOT_FOUND', error: 'Registration ID not found.' });
    }

    var idValues = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
    var targetRow = -1;
    for (var i = 0; i < idValues.length; i += 1) {
      if (String(idValues[i][0] || '').trim() === registrationId) {
        targetRow = i + 2;
        break;
      }
    }

    if (targetRow === -1) {
      return jsonResponse({ status: 'error', code: 'NOT_FOUND', error: 'Registration ID not found.' });
    }

    var isoNow = new Date().toISOString();
    if (newRegStatus) sheet.getRange(targetRow, 12).setValue(newRegStatus);
    if (newVerStatus) sheet.getRange(targetRow, 13).setValue(newVerStatus);
    if (hasNotes) {
      sheet.getRange(targetRow, 14).setValue(neutralizeFormula_(cleanText_(payload.adminNotes, 500)));
    }
    sheet.getRange(targetRow, 16).setValue(isoNow);
    SpreadsheetApp.flush();

    return jsonResponse({
      status: 'success',
      registrationId: registrationId,
      registrationStatus: newRegStatus || undefined,
      verificationStatus: newVerStatus || undefined,
      lastUpdated: isoNow,
    });
  } finally {
    lock.releaseLock();
  }
}

/* ==========================================================================
   VALIDATION, SECURITY & HELPERS
   ========================================================================== */

function verifySecretKey_(provided) {
  var props = PropertiesService.getScriptProperties();
  var expected = String(props.getProperty('APPS_SCRIPT_SECRET_KEY') || '').trim();
  if (!expected) {
    return {
      ok: false,
      code: 'SECRET_NOT_CONFIGURED',
      error: 'Apps Script secret key is not configured in Script Properties.',
    };
  }
  var candidate = String(provided || '').trim();
  if (!constantTimeEquals_(expected, candidate)) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      error: 'Unauthorized request.',
    };
  }
  return { ok: true };
}

function constantTimeEquals_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  var len = Math.max(a.length, b.length);
  var diff = a.length ^ b.length;
  for (var i = 0; i < len; i += 1) {
    var ca = i < a.length ? a.charCodeAt(i) : 0;
    var cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

function validateRegistration_(body) {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Invalid request payload.' };
  }

  // Honeypot spam protection
  var hasExplicitWebsite = Object.prototype.hasOwnProperty.call(body, 'shopWebsite');
  var trap = cleanText_(body.companyTrap !== undefined ? body.companyTrap : hasExplicitWebsite ? '' : body.website, 100);
  if (trap) {
    return { valid: false, code: 'SPAM_DETECTED', error: 'Unable to process request.' };
  }

  var fieldErrors = {};

  var shopName = cleanText_(body.shopName, 120);
  if (shopName.length < 2) {
    fieldErrors.shopName = 'Please enter your printing shop name (at least 2 characters).';
  }

  var ownerName = cleanText_(body.ownerName, 100);
  if (ownerName.length < 2) {
    fieldErrors.ownerName = 'Please enter the owner or primary contact name.';
  }

  var phone = normalizePhone_(body.contactNumber);
  if (!phone.valid) {
    fieldErrors.contactNumber = 'Please enter a valid 10-digit mobile or WhatsApp number.';
  }

  var email = cleanText_(body.email !== undefined ? body.email : body.gmailId, 160).toLowerCase();
  if (!EMAIL_RE.test(email)) {
    fieldErrors.email = 'Please enter a valid email address.';
  }

  var address = cleanText_(body.address !== undefined ? body.address : body.shopAddress, 300);
  if (address.length < 8) {
    fieldErrors.address = 'Please enter your street, area, and city.';
  }

  var selectedPlan = cleanText_(body.selectedPlan, 80);
  if (ALLOWED_PLANS.indexOf(selectedPlan) === -1) {
    fieldErrors.selectedPlan = 'Please select one of the listed partnership plans.';
  }

  var instagramCheck = normalizeOptionalLink_(body.instagramLink || '', 'social');
  if (!instagramCheck.valid) {
    fieldErrors.instagramLink = 'Enter a valid @handle or Instagram/social link.';
  }

  var websiteCheck = normalizeOptionalLink_(hasExplicitWebsite ? body.shopWebsite : body.website || '', 'website');
  if (!websiteCheck.valid) {
    fieldErrors.shopWebsite = 'Enter a valid website URL (e.g., https://yourshop.in).';
  }

  var keys = Object.keys(fieldErrors);
  if (keys.length > 0) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      error: fieldErrors[keys[0]],
      fieldErrors: fieldErrors,
    };
  }

  var adminNotes = cleanText_(body.adminNotes || '', 240);
  if (!adminNotes && body.interestedTemplate) {
    adminNotes = 'Interested template: ' + cleanText_(body.interestedTemplate, 120);
  }
  var source = cleanText_(body.source || 'Partnership Landing Page', 60) || 'Partnership Landing Page';

  return {
    valid: true,
    data: {
      shopName: neutralizeFormula_(shopName),
      ownerName: neutralizeFormula_(ownerName),
      contactNumber: phone.display,
      contactDigits: phone.digits,
      email: email,
      address: neutralizeFormula_(address),
      instagramLink: instagramCheck.value,
      website: websiteCheck.value,
      selectedPlan: selectedPlan,
      adminNotes: neutralizeFormula_(adminNotes),
      source: neutralizeFormula_(source),
    },
  };
}

function findDuplicate_(sheet, candidate, windowHours, now) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return { isDuplicate: false };

  var rows = sheet.getRange(2, 1, lastRow - 1, SHEET_HEADERS.length).getValues();
  var windowMs = windowHours * 60 * 60 * 1000;
  var cShop = String(candidate.shopName || '').replace(/^'/, '').trim().toLowerCase();
  var cEmail = String(candidate.email || '').trim().toLowerCase();

  for (var i = rows.length - 1; i >= 0; i -= 1) {
    var row = rows[i];
    var rowStatus = String(row[11] || '').trim().toUpperCase();
    if (INACTIVE_DUPLICATE_STATUSES.indexOf(rowStatus) !== -1) continue;

    var rowUpdated = String(row[15] || '');
    var rowTimeMs = Date.parse(rowUpdated);
    var withinWindow = isNaN(rowTimeMs) || now.getTime() - rowTimeMs <= windowMs;
    if (!withinWindow) continue;

    var rowShop = String(row[3] || '').replace(/^'/, '').trim().toLowerCase();
    var rowPhone = normalizePhone_(String(row[5] || '')).digits;
    var rowEmail = String(row[6] || '').trim().toLowerCase();
    var rowPlan = String(row[10] || '').trim();

    var sameEmail = rowEmail && rowEmail === cEmail;
    var samePhone = rowPhone && rowPhone === candidate.contactDigits;
    var sameShop = rowShop && rowShop === cShop;
    var samePlan = rowPlan && rowPlan === candidate.selectedPlan;

    if (((sameEmail || samePhone) && sameShop) || (sameEmail && samePhone && samePlan)) {
      return {
        isDuplicate: true,
        existingRegistrationId: String(row[0] || ''),
        existingStatus: rowStatus || 'NEW',
      };
    }
  }
  return { isDuplicate: false };
}

function getSpreadsheet_() {
  var props = PropertiesService.getScriptProperties();
  var sheetId = String(props.getProperty('SPREADSHEET_ID') || '').trim();
  if (sheetId) {
    return SpreadsheetApp.openById(sheetId);
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error('NO_BOUND_SPREADSHEET');
  }
  return active;
}

function getSheetName_() {
  var props = PropertiesService.getScriptProperties();
  return String(props.getProperty('SHEET_NAME') || DEFAULT_SHEET_NAME).trim() || DEFAULT_SHEET_NAME;
}

function getDuplicateWindowHours_() {
  var props = PropertiesService.getScriptProperties();
  var num = Number(props.getProperty('DUPLICATE_WINDOW_HOURS') || DEFAULT_DUPLICATE_WINDOW_HOURS);
  return num > 0 ? num : DEFAULT_DUPLICATE_WINDOW_HOURS;
}

function getOrCreateSheet_(createIfMissing) {
  var ss = getSpreadsheet_();
  var name = getSheetName_();
  var sheet = ss.getSheetByName(name);
  if (!sheet && createIfMissing) {
    sheet = ss.insertSheet(name);
  }
  return sheet;
}

function ensureHeaders_(sheet) {
  var firstRow = sheet.getRange(1, 1, 1, SHEET_HEADERS.length).getValues()[0];
  var isEmpty = firstRow.every(function (cell) {
    return String(cell || '').trim() === '';
  });
  if (isEmpty) {
    sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setValues([SHEET_HEADERS]);
    sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
}

function cleanText_(value, maxLen) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen || 200);
}

function neutralizeFormula_(str) {
  if (!str) return '';
  var s = String(str);
  var first = s.charAt(0);
  if (first === '=' || first === '@' || first === '\t' || first === '\r' || first === '+') {
    return "'" + s;
  }
  if (first === '-' && !/^-\d/.test(s)) {
    return "'" + s;
  }
  return s;
}

function normalizePhone_(raw) {
  var cleaned = cleanText_(raw, 30);
  var digits = cleaned.replace(/\D/g, '');
  var core = digits;
  if (digits.length === 12 && digits.indexOf('91') === 0) core = digits.slice(2);
  else if (digits.length === 11 && digits.indexOf('0') === 0) core = digits.slice(1);

  var isIndian = /^[6-9]\d{9}$/.test(core);
  var isFallback = digits.length >= 10 && digits.length <= 13;
  if (!isIndian && !isFallback) {
    return { valid: false, digits: core, display: cleaned };
  }
  var display = isIndian ? '+91 ' + core.slice(0, 5) + ' ' + core.slice(5) : cleaned;
  return { valid: true, digits: core, display: display };
}

function normalizeOptionalLink_(raw, mode) {
  var val = cleanText_(raw, 300);
  if (!val || val.toLowerCase() === 'not provided') {
    return { valid: true, value: '' };
  }
  if (/^(javascript|data|vbscript|file):/i.test(val)) {
    return { valid: false, value: '' };
  }
  if (mode === 'social' && /^@[A-Za-z0-9._]{1,30}$/.test(val)) {
    return { valid: true, value: 'https://instagram.com/' + val.slice(1) };
  }
  var candidate = val;
  if (!/^https?:\/\//i.test(candidate)) {
    if (candidate.indexOf('.') !== -1 && candidate.indexOf(' ') === -1) {
      candidate = 'https://' + candidate;
    } else if (mode === 'social' && /^[A-Za-z0-9._]{1,30}$/.test(candidate)) {
      candidate = 'https://instagram.com/' + candidate;
    } else {
      return { valid: false, value: '' };
    }
  }
  if (!/^https?:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?:[/:?#].*)?$/i.test(candidate)) {
    return { valid: false, value: '' };
  }
  return { valid: true, value: candidate.replace(/\/$/, '') };
}

function getIstTimestampParts_(date) {
  var d = date || new Date();
  var submissionDate = Utilities.formatDate(d, TIMEZONE_IST, 'yyyy-MM-dd');
  var submissionTime = Utilities.formatDate(d, TIMEZONE_IST, 'HH:mm:ss') + ' IST';
  var compactDate = Utilities.formatDate(d, TIMEZONE_IST, 'yyyyMMdd');
  return {
    submissionDate: submissionDate,
    submissionTime: submissionTime,
    compactDate: compactDate,
    isoTimestamp: d.toISOString(),
  };
}

function generateRegistrationId_(date) {
  var ts = getIstTimestampParts_(date);
  var hex = Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
  return 'ARSH-' + ts.compactDate + '-' + hex;
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * Optional manual setup helper: run `initializeArshiviSheet()` once from the Apps Script editor
 * to create the `Partner_Registrations` tab and freeze Row 1 headers immediately.
 */
function initializeArshiviSheet() {
  var sheet = getOrCreateSheet_(true);
  ensureHeaders_(sheet);
  Logger.log('Initialized worksheet: ' + sheet.getName() + ' with ' + SHEET_HEADERS.length + ' columns.');
}
