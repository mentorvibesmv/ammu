import { validateRegistrationPayload } from '../lib/validation.js';
import {
  getSheetsConfig,
  submitRegistrationToAppsScript,
} from '../lib/sheets.js';
import {
  getClientIp,
  checkRateLimit,
  acquireInFlightLock,
  releaseInFlightLock,
} from '../lib/rate-limit.js';

const MAX_BODY_BYTES = 16 * 1024;

function getAllowedOrigins(env = process.env) {
  const raw = env.ALLOWED_ORIGINS || '';
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function setSecurityHeaders(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  const origin = req.headers?.origin;
  const allowedOrigins = getAllowedOrigins();
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') {
    const size = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
    if (size > MAX_BODY_BYTES) {
      const err = new Error('Request payload too large.');
      err.status = 413;
      throw err;
    }
    return req.body;
  }

  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
      const err = new Error('Request payload too large.');
      err.status = 413;
      throw err;
    }
    return JSON.parse(req.body);
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        const err = new Error('Request payload too large.');
        err.status = 413;
        reject(err);
        req.destroy?.();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch {
        const err = new Error('Malformed JSON request body.');
        err.status = 400;
        reject(err);
      }
    });

    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(status).json(payload);
    return;
  }
  res.end(JSON.stringify(payload));
}

export function createPartnerRegisterHandler({
  env = process.env,
  fetchImpl = fetch,
  skipRateLimit = false,
} = {}) {
  return async function handler(req, res) {
    setSecurityHeaders(req, res);

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST, OPTIONS');
      return sendJson(res, 405, {
        status: 'error',
        code: 'METHOD_NOT_ALLOWED',
        error: 'Only POST requests are accepted.',
      });
    }

    const contentType = String(req.headers?.['content-type'] || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      return sendJson(res, 415, {
        status: 'error',
        code: 'UNSUPPORTED_MEDIA_TYPE',
        error: 'Content-Type must be application/json.',
      });
    }

    if (!skipRateLimit) {
      const maxReq = Math.max(1, Number(env.RATE_LIMIT_MAX_REQUESTS) || 6);
      const clientIp = getClientIp(req);
      const rate = checkRateLimit(clientIp, { maxRequests: maxReq });
      if (!rate.allowed) {
        res.setHeader('Retry-After', String(rate.retryAfterSec));
        return sendJson(res, 429, {
          status: 'error',
          code: 'RATE_LIMITED',
          error: 'Too many registration attempts. Please wait a few minutes and try again.',
          retryAfterSec: rate.retryAfterSec,
        });
      }
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      const status = err.status || 400;
      return sendJson(res, status, {
        status: 'error',
        code: status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_JSON',
        error: err.message || 'Invalid JSON body.',
      });
    }

    const validation = validateRegistrationPayload(body);
    if (!validation.valid) {
      return sendJson(res, validation.status, {
        status: 'error',
        code: validation.code || 'VALIDATION_ERROR',
        error: validation.error,
        ...(validation.fieldErrors ? { fieldErrors: validation.fieldErrors } : {}),
      });
    }

    const config = getSheetsConfig(env);
    if (!config.configured) {
      // Log only diagnostic variable names — never log secrets or personal fields.
      if (config.invalidUrl) {
        console.error('[partner-register] Invalid APPS_SCRIPT_WEB_APP_URL format.');
      } else {
        console.error('[partner-register] Missing env vars:', config.missing.join(', '));
      }
      return sendJson(res, 503, {
        status: 'error',
        code: config.invalidUrl ? 'INVALID_BACKEND_URL' : 'BACKEND_NOT_CONFIGURED',
        error:
          'Registration storage is not configured yet. Your details were not discarded — please retry once setup is complete or contact our team directly.',
      });
    }

    const { data } = validation;
    const lockAcquired = acquireInFlightLock(data.fingerprint);
    if (!lockAcquired) {
      return sendJson(res, 409, {
        status: 'duplicate',
        code: 'SUBMISSION_IN_PROGRESS',
        error: 'Your application is already being processed. Please wait a moment.',
      });
    }

    try {
      const saved = await submitRegistrationToAppsScript(config, data, { fetchImpl });

      if (saved.duplicate) {
        return sendJson(res, 409, {
          status: 'duplicate',
          code: 'DUPLICATE_REGISTRATION',
          registrationId: saved.registrationId,
          error:
            saved.error ||
            `We already received a recent registration for this shop (${saved.registrationId}). Our team will contact you for verification.`,
        });
      }

      return sendJson(res, 201, {
        status: 'success',
        registrationId: saved.registrationId,
        submissionDate: saved.submissionDate,
        submissionTime: saved.submissionTime,
        registrationStatus: saved.registrationStatus,
        verificationStatus: saved.verificationStatus,
        selectedPlan: saved.selectedPlan,
        message: 'Your partnership application has been saved successfully.',
      });
    } catch (err) {
      // Never log user PII or secret key.
      console.error('[partner-register] Apps Script error:', err.code || 'STORAGE_ERROR');
      const isTimeout = err.code === 'STORAGE_TIMEOUT';
      const status = isTimeout ? 504 : 502;

      return sendJson(res, status, {
        status: 'error',
        code: err.code || 'STORAGE_UNAVAILABLE',
        error: isTimeout
          ? 'The registration server took too long to respond. Your entered details are preserved — please retry in a moment.'
          : err.code === 'SHEETS_PERMISSION_ERROR'
            ? 'Google Sheets access is currently unavailable due to a permission setting. Your entered details are preserved — please retry shortly.'
            : 'We could not save your application right now because our registration database is temporarily unavailable. Your entered details are still on screen — please try again.',
        retryable: err.retryable !== false,
      });
    } finally {
      releaseInFlightLock(data.fingerprint);
    }
  };
}

export default createPartnerRegisterHandler();
