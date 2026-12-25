import crypto from 'node:crypto';

export const ALLOWED_PLANS = [
  'Starter Partner ₹499/year',
  'Studio Partner ₹599/year',
  'Enterprise Partner ₹699/month',
];

export const REGISTRATION_STATUSES = [
  'NEW',
  'IN_PROGRESS',
  'READY',
  'CONFIRMED',
  'PAYMENT_PENDING',
  'PAID',
  'PUBLISHED',
];

export const VERIFICATION_STATUSES = [
  'PENDING',
  'VERIFIED',
  'NEEDS_INFO',
  'REJECTED',
];

export const SHEET_HEADERS = [
  'Registration ID',
  'Submission Date',
  'Submission Time',
  'Shop Name',
  'Owner Name',
  'Contact Number',
  'Email Address',
  'Shop Address',
  'Instagram / Social Link',
  'Website',
  'Selected Partnership Plan',
  'Registration Status',
  'Verification Status',
  'Admin Notes',
  'Source',
  'Last Updated',
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Removes control characters, trims, collapses internal runs of whitespace,
 * and truncates cleanly. Safe for plain-text storage with Sheets `RAW` mode.
 */
export function cleanText(value, maxLen = 200) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(CONTROL_CHARS_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Prevents spreadsheet formula injection if CSV/Excel exports are opened later.
 * Only neutralizes values starting with formula-trigger characters (`=`, `+`, `@`, `\t`, `\r`, or `-` non-phone).
 */
export function neutralizeFormula(value, { allowLeadingPlus = false } = {}) {
  if (!value) return '';
  const str = String(value);
  const first = str.charAt(0);
  if (first === '=' || first === '@' || first === '\t' || first === '\r') {
    return "'" + str;
  }
  if (first === '+' && !allowLeadingPlus) {
    return "'" + str;
  }
  if (first === '-' && !/^-\d/.test(str)) {
    return "'" + str;
  }
  return str;
}

/**
 * Normalizes Indian phone numbers to a 10-digit canonical key for duplicate checks,
 * while returning a clean human-readable display string.
 */
export function normalizePhone(raw) {
  const cleaned = cleanText(raw, 30);
  const digits = cleaned.replace(/\D/g, '');

  let core = digits;
  if (digits.length === 12 && digits.startsWith('91')) {
    core = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    core = digits.slice(1);
  }

  const isValidIndianMobile = /^[6-9]\d{9}$/.test(core);
  const isValidFallback = digits.length >= 10 && digits.length <= 13;

  if (!isValidIndianMobile && !isValidFallback) {
    return { valid: false, digits: core, display: cleaned };
  }

  const display = isValidIndianMobile
    ? `+91 ${core.slice(0, 5)} ${core.slice(5)}`
    : cleaned;

  return { valid: true, digits: core, display };
}

/**
 * Validates and normalizes an optional Instagram handle / social link or website URL.
 * Rejects dangerous protocols such as `javascript:` or `data:`.
 */
export function normalizeOptionalLink(raw, { mode = 'any' } = {}) {
  const val = cleanText(raw, 300);
  if (!val || val.toLowerCase() === 'not provided') {
    return { valid: true, value: '' };
  }

  if (/^(javascript|data|vbscript|file):/i.test(val)) {
    return { valid: false, value: '' };
  }

  if (mode === 'social' && /^@[A-Za-z0-9._]{1,30}$/.test(val)) {
    return { valid: true, value: `https://instagram.com/${val.slice(1)}` };
  }

  let candidate = val;
  if (!/^https?:\/\//i.test(candidate)) {
    if (candidate.includes('.') && !candidate.includes(' ')) {
      candidate = `https://${candidate}`;
    } else if (mode === 'social' && /^[A-Za-z0-9._]{1,30}$/.test(candidate)) {
      candidate = `https://instagram.com/${candidate}`;
    } else {
      return { valid: false, value: '' };
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, value: '' };
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return { valid: false, value: '' };
    }
    return { valid: true, value: parsed.toString().replace(/\/$/, '') };
  } catch {
    return { valid: false, value: '' };
  }
}

export function isInstagramUrl(url) {
  return /^https?:\/\/(www\.)?instagram\.com\//i.test(url || '');
}

/**
 * Formats an IST (Asia/Kolkata, UTC+05:30) submission date and time cleanly.
 */
export function getIstTimestampParts(date = new Date()) {
  const istFormatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = {};
  for (const part of istFormatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }

  const submissionDate = `${parts.year}-${parts.month}-${parts.day}`;
  const submissionTime = `${parts.hour}:${parts.minute}:${parts.second} IST`;
  const compactDate = `${parts.year}${parts.month}${parts.day}`;

  return {
    submissionDate,
    submissionTime,
    compactDate,
    isoTimestamp: date.toISOString(),
  };
}

export function generateRegistrationId(date = new Date()) {
  const { compactDate } = getIstTimestampParts(date);
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ARSH-${compactDate}-${rand}`;
}

export function createSubmissionFingerprint({ phoneDigits, email, shopName }) {
  const raw = `${phoneDigits}|${email.toLowerCase()}|${shopName.toLowerCase().trim()}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24);
}

/**
 * Validates and normalizes the incoming registration payload.
 * Preserves backward compatibility with legacy payloads (`gmailId`, `socialLink`, `website` honeypot)
 * while supporting dedicated `email`, `instagramLink`, `shopWebsite`, and `companyTrap` honeypot.
 */
export function validateRegistrationPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, status: 400, error: 'Invalid request payload.' };
  }

  // Honeypot detection: support both new `companyTrap` and legacy `website` (when `shopWebsite` is absent).
  const hasExplicitShopWebsite = Object.prototype.hasOwnProperty.call(body, 'shopWebsite');
  const honeypotValue = cleanText(
    body.companyTrap ?? (hasExplicitShopWebsite ? '' : body.website),
    100
  );
  if (honeypotValue) {
    return { valid: false, status: 400, code: 'SPAM_DETECTED', error: 'Unable to process request.' };
  }

  const fieldErrors = {};

  const shopName = cleanText(body.shopName, 120);
  if (shopName.length < 2) {
    fieldErrors.shopName = 'Please enter your printing shop name (at least 2 characters).';
  }

  const ownerName = cleanText(body.ownerName, 100);
  if (ownerName.length < 2) {
    fieldErrors.ownerName = 'Please enter the owner or primary contact name.';
  }

  const phoneCheck = normalizePhone(body.contactNumber);
  if (!phoneCheck.valid) {
    fieldErrors.contactNumber = 'Please enter a valid 10-digit mobile or WhatsApp number.';
  }

  const emailRaw = cleanText(body.email ?? body.gmailId, 160).toLowerCase();
  if (!EMAIL_RE.test(emailRaw)) {
    fieldErrors.email = 'Please enter a valid email address.';
  }

  const address = cleanText(body.address ?? body.shopAddress, 300);
  if (address.length < 8) {
    fieldErrors.address = 'Please enter your street, area, and city.';
  }

  const selectedPlan = cleanText(body.selectedPlan, 80);
  if (!ALLOWED_PLANS.includes(selectedPlan)) {
    fieldErrors.selectedPlan = 'Please select one of the listed partnership plans.';
  }

  // Optional Instagram / Social Link (Col I) and Website (Col J)
  let instagramRaw = body.instagramLink ?? '';
  let websiteRaw = hasExplicitShopWebsite ? body.shopWebsite : '';

  // Legacy compatibility: route single `socialLink` field cleanly to Instagram vs Website column.
  if (!instagramRaw && !websiteRaw && body.socialLink) {
    const legacyNormalized = normalizeOptionalLink(body.socialLink, { mode: 'social' });
    if (!legacyNormalized.valid) {
      fieldErrors.instagramLink = 'Please enter a valid Instagram handle or website URL.';
    } else if (isInstagramUrl(legacyNormalized.value)) {
      instagramRaw = legacyNormalized.value;
    } else {
      websiteRaw = legacyNormalized.value;
    }
  }

  const instagramCheck = normalizeOptionalLink(instagramRaw, { mode: 'social' });
  if (!instagramCheck.valid && !fieldErrors.instagramLink) {
    fieldErrors.instagramLink = 'Enter a valid @handle or Instagram/social link.';
  }

  const websiteCheck = normalizeOptionalLink(websiteRaw, { mode: 'website' });
  if (!websiteCheck.valid) {
    fieldErrors.shopWebsite = 'Enter a valid website URL (e.g., https://yourshop.in).';
  }

  const interestedTemplate = cleanText(body.interestedTemplate, 120);
  const source = cleanText(body.source, 60) || 'Partnership Landing Page';

  if (Object.keys(fieldErrors).length > 0) {
    const firstMessage = Object.values(fieldErrors)[0];
    return {
      valid: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: firstMessage,
      fieldErrors,
    };
  }

  const adminNotes = interestedTemplate
    ? neutralizeFormula(`Interested template: ${interestedTemplate}`)
    : '';

  return {
    valid: true,
    data: {
      shopName: neutralizeFormula(shopName),
      ownerName: neutralizeFormula(ownerName),
      contactNumber: phoneCheck.display,
      contactDigits: phoneCheck.digits,
      email: emailRaw,
      address: neutralizeFormula(address),
      instagramLink: instagramCheck.value,
      website: websiteCheck.value,
      selectedPlan,
      adminNotes,
      source: neutralizeFormula(source),
      fingerprint: createSubmissionFingerprint({
        phoneDigits: phoneCheck.digits,
        email: emailRaw,
        shopName,
      }),
    },
  };
}

/**
 * Builds an exact A:P row array matching the `Partner_Registrations` specification.
 */
export function buildSheetRow(data, now = new Date(), registrationId = generateRegistrationId(now)) {
  const { submissionDate, submissionTime, isoTimestamp } = getIstTimestampParts(now);

  return [
    registrationId,             // A: Registration ID
    submissionDate,             // B: Submission Date (IST)
    submissionTime,             // C: Submission Time (IST)
    data.shopName,              // D: Shop Name
    data.ownerName,             // E: Owner Name
    data.contactNumber,         // F: Contact Number
    data.email,                 // G: Email Address
    data.address,               // H: Shop Address
    data.instagramLink,         // I: Instagram / Social Link
    data.website,               // J: Website
    data.selectedPlan,          // K: Selected Partnership Plan
    'NEW',                      // L: Registration Status
    'PENDING',                  // M: Verification Status
    data.adminNotes,            // N: Admin Notes
    data.source,                // O: Source
    isoTimestamp,               // P: Last Updated (ISO UTC)
  ];
}
