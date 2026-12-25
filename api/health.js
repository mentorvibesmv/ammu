import { getSheetsConfig, probeAppsScriptHealth } from '../lib/sheets.js';

export function createHealthHandler({ env = process.env, fetchImpl = fetch } = {}) {
  return async function handler(req, res) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      res.statusCode = 405;
      res.end(JSON.stringify({ status: 'error', code: 'METHOD_NOT_ALLOWED', error: 'Method not allowed.' }));
      return;
    }

    const config = getSheetsConfig(env);
    const shouldProbe = /[?&]probe=(?:1|true)(?:&|$)/i.test(String(req.url || ''));

    let connectivity = config.configured ? 'not_checked' : 'unconfigured';
    let connectivityCode = config.configured ? 'NOT_CHECKED' : config.configurationStatus.toUpperCase();
    let sheetExists = null;

    if (shouldProbe && config.configured) {
      const probe = await probeAppsScriptHealth(config, { fetchImpl });
      connectivity = probe.connectivity;
      connectivityCode = probe.code;
      sheetExists = probe.sheetExists;
    }

    const healthy = config.configured && (!shouldProbe || connectivity === 'reachable');

    // Never expose secrets, complete Web App URLs, Google credentials, or PII.
    const payload = {
      status: healthy ? 'ok' : 'degraded',
      service: 'arshivi-partnership-api',
      integration: 'google-apps-script',
      sheetsConfigured: config.configured,
      configurationStatus: config.configurationStatus,
      diagnostics: {
        appsScriptUrlConfigured: config.urlConfigured,
        appsScriptSecretConfigured: config.secretConfigured,
        appsScriptUrlFormatValid: config.urlFormatValid,
        appsScriptConnectivity: connectivity,
        connectivityCode,
        ...(sheetExists !== null ? { sheetExists } : {}),
        ...(config.missing.length ? { missingVariables: config.missing } : {}),
      },
      timestamp: new Date().toISOString(),
    };

    res.statusCode = healthy ? 200 : 503;
    res.end(JSON.stringify(payload));
  };
}

export default createHealthHandler();
