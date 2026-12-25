/**
 * ARSHIVI Apps Script Web App Client (Zero Google Cloud Console / Service Account deps).
 * Communicates strictly server-side using `APPS_SCRIPT_WEB_APP_URL` and `APPS_SCRIPT_SECRET_KEY`.
 */

const DEFAULT_TIMEOUT_MS = 12_000;
const APPS_SCRIPT_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(?:\?.*)?$/i;

export function getSheetsConfig(env = process.env) {
  const webAppUrl = String(env.APPS_SCRIPT_WEB_APP_URL || '').trim();
  const secretKey = String(env.APPS_SCRIPT_SECRET_KEY || '').trim();
  const sheetName = String(env.GOOGLE_SHEET_NAME || 'Partner_Registrations').trim();
  const timeoutMs = Math.max(2000, Math.min(30_000, Number(env.APPS_SCRIPT_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS));

  const missing = [];
  if (!webAppUrl) missing.push('APPS_SCRIPT_WEB_APP_URL');
  if (!secretKey) missing.push('APPS_SCRIPT_SECRET_KEY');

  const urlConfigured = Boolean(webAppUrl);
  const secretConfigured = Boolean(secretKey);
  const urlFormatValid = urlConfigured && APPS_SCRIPT_URL_RE.test(webAppUrl);
  const invalidUrl = urlConfigured && !urlFormatValid;

  const configurationStatus =
    missing.length > 0
      ? 'missing_configuration'
      : invalidUrl
        ? 'invalid_url'
        : 'configured';

  return {
    configured: missing.length === 0 && urlFormatValid,
    missing,
    invalidUrl,
    urlConfigured,
    secretConfigured,
    urlFormatValid,
    configurationStatus,
    webAppUrl,
    secretKey,
    sheetName,
    timeoutMs,
  };
}

function isRetryableStatus(status) {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeError(code, message, { upstreamStatus = null, retryable = true, detail = '' } = {}) {
  const err = new Error(message);
  err.code = code;
  err.upstreamStatus = upstreamStatus;
  err.retryable = retryable;
  err.detail = detail;
  return err;
}

/**
 * Sends a POST JSON command to the deployed Google Apps Script Web App.
 * Handles timeouts, transient retries, Google 302 echo redirects, and non-JSON permission pages.
 */
export async function callAppsScript(
  config,
  payload,
  { fetchImpl = fetch, retries = 2, baseDelayMs = 300 } = {}
) {
  const body = JSON.stringify({
    ...payload,
    secretKey: config.secretKey,
  });

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);

    try {
      const response = await fetchImpl(config.webAppUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body,
        redirect: 'follow',
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (response.status === 401 || response.status === 403) {
        throw makeError(
          'SHEETS_PERMISSION_ERROR',
          'Apps Script deployment denied access. Confirm Web App access is set to "Anyone" and authorized.',
          { upstreamStatus: response.status, retryable: false }
        );
      }

      if (isRetryableStatus(response.status) && attempt < retries) {
        const jitter = Math.floor(Math.random() * 140);
        await sleep(baseDelayMs * Math.pow(2, attempt) + jitter);
        continue;
      }

      const rawText = await response.text().catch(() => '');
      let json = null;
      try {
        json = rawText ? JSON.parse(rawText) : null;
      } catch {
        // Google returns HTML if deployment URL is wrong, not deployed as Web App, or needs authorization.
        if (response.ok && /accounts\.google\.com|Google Drive|You need permission|Sorry, unable to open/i.test(rawText)) {
          throw makeError(
            'SHEETS_PERMISSION_ERROR',
            'Apps Script returned a Google sign-in or permission page instead of JSON.',
            { upstreamStatus: response.status, retryable: false }
          );
        }
        if (attempt < retries && !response.ok) {
          const jitter = Math.floor(Math.random() * 140);
          await sleep(baseDelayMs * Math.pow(2, attempt) + jitter);
          continue;
        }
        throw makeError(
          'INVALID_UPSTREAM_RESPONSE',
          'Apps Script did not return valid JSON.',
          { upstreamStatus: response.status, retryable: true }
        );
      }

      if (!response.ok) {
        throw makeError(
          'APPS_SCRIPT_HTTP_ERROR',
          (json && json.error) || `Apps Script responded with HTTP ${response.status}.`,
          { upstreamStatus: response.status, retryable: isRetryableStatus(response.status) }
        );
      }

      if (!json || typeof json !== 'object') {
        throw makeError('INVALID_UPSTREAM_RESPONSE', 'Apps Script returned an empty response.', {
          retryable: true,
        });
      }

      if (json.code === 'UNAUTHORIZED' || json.code === 'SECRET_NOT_CONFIGURED') {
        throw makeError(
          'APPS_SCRIPT_AUTH_FAILED',
          'Apps Script secret verification failed. Confirm APPS_SCRIPT_SECRET_KEY matches Script Properties.',
          { upstreamStatus: response.status, retryable: false }
        );
      }

      return json;
    } catch (err) {
      clearTimeout(timer);

      if (err?.name === 'AbortError') {
        lastError = makeError(
          'STORAGE_TIMEOUT',
          'The registration database timed out before confirming storage.',
          { retryable: true }
        );
      } else if (err?.code) {
        if (err.retryable === false) throw err;
        lastError = err;
      } else {
        lastError = makeError(
          'STORAGE_NETWORK_ERROR',
          'Could not reach the Google Apps Script Web App.',
          { retryable: true }
        );
      }

      if (attempt === retries) throw lastError;
      const jitter = Math.floor(Math.random() * 140);
      await sleep(baseDelayMs * Math.pow(2, attempt) + jitter);
    }
  }

  throw lastError;
}

/**
 * Submits a validated registration to Google Apps Script and requires explicit storage confirmation.
 */
export async function submitRegistrationToAppsScript(config, data, { fetchImpl = fetch } = {}) {
  const result = await callAppsScript(
    config,
    {
      action: 'register',
      shopName: data.shopName,
      ownerName: data.ownerName,
      contactNumber: data.contactNumber,
      email: data.email,
      address: data.address,
      instagramLink: data.instagramLink,
      shopWebsite: data.website,
      selectedPlan: data.selectedPlan,
      adminNotes: data.adminNotes,
      source: data.source,
      companyTrap: '',
    },
    { fetchImpl }
  );

  if (result.status === 'duplicate') {
    return {
      duplicate: true,
      registrationId: String(result.registrationId || ''),
      error: result.error,
    };
  }

  if (result.status === 'error') {
    throw makeError(
      result.code || 'APPS_SCRIPT_REJECTED',
      result.error || 'Apps Script rejected the registration.',
      { retryable: result.retryable !== false }
    );
  }

  const confirmedId = typeof result.registrationId === 'string' ? result.registrationId.trim() : '';
  if (result.status !== 'success' || result.stored !== true || !confirmedId) {
    throw makeError(
      'STORAGE_UNCONFIRMED',
      'Google Sheets did not confirm that the registration was saved.',
      { retryable: true }
    );
  }

  return {
    duplicate: false,
    registrationId: confirmedId,
    submissionDate: result.submissionDate || '',
    submissionTime: result.submissionTime || '',
    registrationStatus: result.registrationStatus || 'NEW',
    verificationStatus: result.verificationStatus || 'PENDING',
    selectedPlan: result.selectedPlan || data.selectedPlan,
  };
}

/**
 * Calls Apps Script `init` action to create/verify Partner_Registrations A1:P1 headers.
 */
export async function ensureSheetHeaders(config, { fetchImpl = fetch } = {}) {
  const result = await callAppsScript(config, { action: 'init' }, { fetchImpl, retries: 1 });
  if (result.status !== 'success') {
    throw makeError(result.code || 'INIT_FAILED', result.error || 'Could not initialize worksheet.', {
      retryable: false,
    });
  }
  return result;
}

/**
 * Safely probes the deployed Apps Script Web App (`action: "health"`) and validates JSON response.
 * Never returns secrets, URLs, or personal data.
 */
export async function probeAppsScriptHealth(config, { fetchImpl = fetch } = {}) {
  if (!config.configured) {
    return { connectivity: 'unconfigured', code: config.configurationStatus.toUpperCase(), sheetExists: false };
  }
  try {
    const result = await callAppsScript(config, { action: 'health' }, { fetchImpl, retries: 0 });
    if (result.status === 'ok' && result.configured === true) {
      return {
        connectivity: 'reachable',
        code: 'OK',
        sheetExists: Boolean(result.sheetExists),
      };
    }
    return {
      connectivity: 'unreachable',
      code: result.code || 'UNEXPECTED_RESPONSE',
      sheetExists: false,
    };
  } catch (err) {
    const code = err?.code || 'STORAGE_NETWORK_ERROR';
    const connectivity =
      code === 'SHEETS_PERMISSION_ERROR'
        ? 'permission_error'
        : code === 'APPS_SCRIPT_AUTH_FAILED'
          ? 'auth_failed'
          : code === 'STORAGE_TIMEOUT'
            ? 'timeout'
            : 'unreachable';
    return { connectivity, code, sheetExists: false };
  }
}
