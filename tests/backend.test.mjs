import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHEET_HEADERS,
  ALLOWED_PLANS,
  REGISTRATION_STATUSES,
  VERIFICATION_STATUSES,
  normalizePhone,
  normalizeOptionalLink,
  neutralizeFormula,
  validateRegistrationPayload,
  buildSheetRow,
  generateRegistrationId,
} from '../lib/validation.js';
import { getSheetsConfig } from '../lib/sheets.js';
import { checkRateLimit, resetRateLimitersForTest } from '../lib/rate-limit.js';
import { createPartnerRegisterHandler } from '../api/partner-register.js';
import { createHealthHandler } from '../api/health.js';

const TEST_ENV = {
  APPS_SCRIPT_WEB_APP_URL: 'https://script.google.com/macros/s/AKfycbTestDeploymentId123/exec',
  APPS_SCRIPT_SECRET_KEY: 'a7f3c91d4b82e06f9c13d5a84e27b610',
  APPS_SCRIPT_TIMEOUT_MS: '5000',
  RATE_LIMIT_MAX_REQUESTS: '6',
};

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
    },
    end(chunk = '') {
      this.body += chunk;
    },
    json() {
      return this.body ? JSON.parse(this.body) : {};
    },
  };
}

function createPostReq(payload, { headers = {} } = {}) {
  return {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': '203.0.113.10',
      ...headers,
    },
    body: payload,
  };
}

const VALID_PAYLOAD = {
  shopName: 'Madurai Wedding Press',
  ownerName: 'Karthik Raja',
  contactNumber: '9840012345',
  email: 'karthik@maduraipress.in',
  address: '45 Anna Salai, Madurai',
  instagramLink: '@maduraipress',
  shopWebsite: 'https://maduraipress.in',
  selectedPlan: ALLOWED_PLANS[2],
  companyTrap: '',
};

test('Sheet schema matches exact 16-column A:P specification and admin workflow statuses', () => {
  assert.equal(SHEET_HEADERS.length, 16);
  assert.equal(SHEET_HEADERS[0], 'Registration ID');
  assert.equal(SHEET_HEADERS[11], 'Registration Status');
  assert.equal(SHEET_HEADERS[12], 'Verification Status');
  assert.equal(SHEET_HEADERS[15], 'Last Updated');
  assert.deepEqual(REGISTRATION_STATUSES, [
    'NEW',
    'IN_PROGRESS',
    'READY',
    'CONFIRMED',
    'PAYMENT_PENDING',
    'PAID',
    'PUBLISHED',
  ]);
  assert.ok(VERIFICATION_STATUSES.includes('PENDING'));
});

test('Phone normalization, link sanitization, and formula neutralization work', () => {
  assert.deepEqual(normalizePhone('9876543210'), {
    valid: true,
    digits: '9876543210',
    display: '+91 98765 43210',
  });
  assert.equal(normalizePhone('12345').valid, false);
  assert.deepEqual(normalizeOptionalLink('@srilakshmicards', { mode: 'social' }), {
    valid: true,
    value: 'https://instagram.com/srilakshmicards',
  });
  assert.equal(normalizeOptionalLink('javascript:alert(1)', { mode: 'any' }).valid, false);
  assert.equal(neutralizeFormula('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(neutralizeFormula('@cmd'), "'@cmd");
});

test('Payload validator rejects empty/invalid inputs, catches honeypot, and maps A:P row', () => {
  const emptyRes = validateRegistrationPayload({});
  assert.equal(emptyRes.valid, false);
  assert.ok(emptyRes.fieldErrors.shopName);
  assert.ok(emptyRes.fieldErrors.email);
  assert.ok(emptyRes.fieldErrors.contactNumber);

  const botRes = validateRegistrationPayload({ ...VALID_PAYLOAD, companyTrap: 'https://spam.example' });
  assert.equal(botRes.valid, false);
  assert.equal(botRes.code, 'SPAM_DETECTED');

  const okRes = validateRegistrationPayload({
    ...VALID_PAYLOAD,
    interestedTemplate: 'Kanjeevaram Poster (POS-001)',
  });
  assert.equal(okRes.valid, true);
  const now = new Date('2026-12-21T15:20:00.000Z');
  const regId = generateRegistrationId(now);
  const row = buildSheetRow(okRes.data, now, regId);
  assert.equal(row.length, 16);
  assert.equal(row[1], '2026-12-21');
  assert.equal(row[2], '20:50:00 IST');
  assert.equal(row[11], 'NEW');
  assert.equal(row[12], 'PENDING');
  assert.equal(row[14], 'Partnership Landing Page');
});

test('Apps Script config validates URL format and never marks missing keys configured', () => {
  assert.equal(getSheetsConfig({}).configured, false);
  assert.deepEqual(getSheetsConfig({}).missing, ['APPS_SCRIPT_WEB_APP_URL', 'APPS_SCRIPT_SECRET_KEY']);
  assert.equal(
    getSheetsConfig({
      APPS_SCRIPT_WEB_APP_URL: 'https://example.com/not-apps-script',
      APPS_SCRIPT_SECRET_KEY: 'a'.repeat(32),
    }).invalidUrl,
    true
  );
  assert.equal(getSheetsConfig(TEST_ENV).configured, true);
});

test('API proxies to Apps Script with secretKey, returns 201 only on stored:true, and 409 on duplicate', async () => {
  resetRateLimitersForTest();

  let sentBody = null;
  let callCount = 0;
  const mockFetch = async (_url, options = {}) => {
    callCount += 1;
    sentBody = JSON.parse(options.body);
    if (callCount === 1) {
      return new Response(
        JSON.stringify({
          status: 'success',
          stored: true,
          registrationId: 'ARSH-20261224-ABCDEF',
          submissionDate: '2026-12-24',
          submissionTime: '20:45:00 IST',
          registrationStatus: 'NEW',
          verificationStatus: 'PENDING',
          selectedPlan: ALLOWED_PLANS[2],
        }),
        { status: 200 }
      );
    }
    return new Response(
      JSON.stringify({
        status: 'duplicate',
        code: 'DUPLICATE_REGISTRATION',
        registrationId: 'ARSH-20261224-ABCDEF',
        error: 'Duplicate found.',
      }),
      { status: 200 }
    );
  };

  const handler = createPartnerRegisterHandler({ env: TEST_ENV, fetchImpl: mockFetch });

  const res1 = createMockRes();
  await handler(createPostReq(VALID_PAYLOAD), res1);
  assert.equal(res1.statusCode, 201);
  assert.equal(sentBody.secretKey, TEST_ENV.APPS_SCRIPT_SECRET_KEY);
  assert.equal(sentBody.action, 'register');
  assert.equal(res1.json().registrationId, 'ARSH-20261224-ABCDEF');
  assert.equal(res1.json().registrationStatus, 'NEW');
  assert.equal(res1.json().verificationStatus, 'PENDING');

  const res2 = createMockRes();
  await handler(createPostReq(VALID_PAYLOAD), res2);
  assert.equal(res2.statusCode, 409);
  assert.equal(res2.json().status, 'duplicate');
  assert.equal(res2.json().registrationId, 'ARSH-20261224-ABCDEF');
});

test('API retries transient 503 and handles unconfirmed success, permission HTML, auth failure, and timeout honestly', async () => {
  resetRateLimitersForTest();

  // 1. Transient 503 -> retry succeeds
  let attempts = 0;
  const retryFetch = async () => {
    attempts += 1;
    if (attempts === 1) return new Response('busy', { status: 503 });
    return new Response(
      JSON.stringify({
        status: 'success',
        stored: true,
        registrationId: 'ARSH-20261224-RETRY1',
      }),
      { status: 200 }
    );
  };
  const hRetry = createPartnerRegisterHandler({ env: TEST_ENV, fetchImpl: retryFetch, skipRateLimit: true });
  const rRetry = createMockRes();
  await hRetry(createPostReq(VALID_PAYLOAD), rRetry);
  assert.equal(rRetry.statusCode, 201);
  assert.equal(attempts, 2);

  // 2. Unconfirmed stored:false -> NEVER 201
  const hUnconf = createPartnerRegisterHandler({
    env: TEST_ENV,
    skipRateLimit: true,
    fetchImpl: async () =>
      new Response(JSON.stringify({ status: 'success', stored: false, registrationId: 'FAKE' }), { status: 200 }),
  });
  const rUnconf = createMockRes();
  await hUnconf(createPostReq(VALID_PAYLOAD), rUnconf);
  assert.equal(rUnconf.statusCode, 502);
  assert.equal(rUnconf.json().code, 'STORAGE_UNCONFIRMED');

  // 3. Google permission HTML page -> 502 SHEETS_PERMISSION_ERROR
  const hPerm = createPartnerRegisterHandler({
    env: TEST_ENV,
    skipRateLimit: true,
    fetchImpl: async () =>
      new Response('<html><body>You need permission</body></html>', { status: 200 }),
  });
  const rPerm = createMockRes();
  await hPerm(createPostReq(VALID_PAYLOAD), rPerm);
  assert.equal(rPerm.statusCode, 502);
  assert.equal(rPerm.json().code, 'SHEETS_PERMISSION_ERROR');

  // 4. Secret mismatch -> 502 APPS_SCRIPT_AUTH_FAILED
  const hAuth = createPartnerRegisterHandler({
    env: TEST_ENV,
    skipRateLimit: true,
    fetchImpl: async () =>
      new Response(JSON.stringify({ status: 'error', code: 'UNAUTHORIZED', error: 'Unauthorized.' }), {
        status: 200,
      }),
  });
  const rAuth = createMockRes();
  await hAuth(createPostReq(VALID_PAYLOAD), rAuth);
  assert.equal(rAuth.statusCode, 502);
  assert.equal(rAuth.json().code, 'APPS_SCRIPT_AUTH_FAILED');

  // 5. Timeout (AbortError) -> 504 STORAGE_TIMEOUT
  const hTimeout = createPartnerRegisterHandler({
    env: TEST_ENV,
    skipRateLimit: true,
    fetchImpl: async () => {
      const e = new Error('aborted');
      e.name = 'AbortError';
      throw e;
    },
  });
  const rTimeout = createMockRes();
  await hTimeout(createPostReq(VALID_PAYLOAD), rTimeout);
  assert.equal(rTimeout.statusCode, 504);
  assert.equal(rTimeout.json().code, 'STORAGE_TIMEOUT');
  assert.equal(rTimeout.json().retryable, true);

  // 6. Network failure -> 502 STORAGE_NETWORK_ERROR
  const hNet = createPartnerRegisterHandler({
    env: TEST_ENV,
    skipRateLimit: true,
    fetchImpl: async () => {
      throw new TypeError('fetch failed');
    },
  });
  const rNet = createMockRes();
  await hNet(createPostReq(VALID_PAYLOAD), rNet);
  assert.equal(rNet.statusCode, 502);
  assert.equal(rNet.json().code, 'STORAGE_NETWORK_ERROR');
  assert.equal(rNet.json().retryable, true);
});

test('API guards wrong HTTP method, content type, missing config, and rate limiting', async () => {
  resetRateLimitersForTest();
  const handler = createPartnerRegisterHandler({ env: {} });

  const resGet = createMockRes();
  await handler({ method: 'GET', headers: {} }, resGet);
  assert.equal(resGet.statusCode, 405);

  const resText = createMockRes();
  await handler({ method: 'POST', headers: { 'content-type': 'text/plain' } }, resText);
  assert.equal(resText.statusCode, 415);

  const resMissing = createMockRes();
  await handler(createPostReq(VALID_PAYLOAD), resMissing);
  assert.equal(resMissing.statusCode, 503);
  assert.equal(resMissing.json().code, 'BACKEND_NOT_CONFIGURED');

  assert.equal(checkRateLimit('198.51.100.7', { maxRequests: 2, now: 1000 }).allowed, true);
  assert.equal(checkRateLimit('198.51.100.7', { maxRequests: 2, now: 2000 }).allowed, true);
  assert.equal(checkRateLimit('198.51.100.7', { maxRequests: 2, now: 3000 }).allowed, false);
});

test('/api/health returns safe diagnostics without exposing secrets or URLs', async () => {
  // Missing config -> 503 missing_configuration
  const hMissing = createHealthHandler({ env: {} });
  const rMissing = createMockRes();
  await hMissing({ method: 'GET', url: '/api/health' }, rMissing);
  assert.equal(rMissing.statusCode, 503);
  const jMissing = rMissing.json();
  assert.equal(jMissing.configurationStatus, 'missing_configuration');
  assert.equal(jMissing.diagnostics.appsScriptUrlConfigured, false);
  assert.equal(jMissing.diagnostics.appsScriptSecretConfigured, false);
  assert.equal(jMissing.diagnostics.appsScriptUrlFormatValid, false);
  assert.equal(jMissing.diagnostics.appsScriptConnectivity, 'unconfigured');

  // Invalid URL -> 503 invalid_url
  const hBadUrl = createHealthHandler({
    env: { APPS_SCRIPT_WEB_APP_URL: 'https://example.com/dev', APPS_SCRIPT_SECRET_KEY: 'a'.repeat(32) },
  });
  const rBadUrl = createMockRes();
  await hBadUrl({ method: 'GET', url: '/api/health' }, rBadUrl);
  assert.equal(rBadUrl.statusCode, 503);
  assert.equal(rBadUrl.json().configurationStatus, 'invalid_url');
  assert.equal(rBadUrl.json().diagnostics.appsScriptUrlFormatValid, false);

  // Configured + live probe OK -> 200 reachable, zero leaked secret/URL
  const hOk = createHealthHandler({
    env: TEST_ENV,
    fetchImpl: async () =>
      new Response(JSON.stringify({ status: 'ok', configured: true, sheetExists: true }), { status: 200 }),
  });
  const rOk = createMockRes();
  await hOk({ method: 'GET', url: '/api/health?probe=1' }, rOk);
  assert.equal(rOk.statusCode, 200);
  const rawOk = rOk.body;
  assert.equal(rawOk.includes(TEST_ENV.APPS_SCRIPT_SECRET_KEY), false);
  assert.equal(rawOk.includes(TEST_ENV.APPS_SCRIPT_WEB_APP_URL), false);
  assert.equal(rOk.json().diagnostics.appsScriptConnectivity, 'reachable');
  assert.equal(rOk.json().diagnostics.sheetExists, true);

  // Configured + probe secret mismatch -> 503 auth_failed
  const hAuthFail = createHealthHandler({
    env: TEST_ENV,
    fetchImpl: async () =>
      new Response(JSON.stringify({ status: 'error', code: 'UNAUTHORIZED' }), { status: 200 }),
  });
  const rAuthFail = createMockRes();
  await hAuthFail({ method: 'GET', url: '/api/health?probe=1' }, rAuthFail);
  assert.equal(rAuthFail.statusCode, 503);
  assert.equal(rAuthFail.json().diagnostics.appsScriptConnectivity, 'auth_failed');
});
