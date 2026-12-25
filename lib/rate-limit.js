const ipBuckets = new Map();
const inFlightFingerprints = new Map();

const DEFAULT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_MAX_REQUESTS = 6;
const MAX_TRACKED_IPS = 5000;

export function getClientIp(req) {
  const fwd = req?.headers?.['x-forwarded-for'] || req?.headers?.['X-Forwarded-For'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  const realIp = req?.headers?.['x-real-ip'] || req?.headers?.['X-Real-Ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return req?.socket?.remoteAddress || 'unknown';
}

export function checkRateLimit(
  ip,
  { maxRequests = DEFAULT_MAX_REQUESTS, windowMs = DEFAULT_WINDOW_MS, now = Date.now() } = {}
) {
  // Periodic memory guard for warm serverless instances
  if (ipBuckets.size > MAX_TRACKED_IPS) {
    for (const [key, timestamps] of ipBuckets.entries()) {
      const fresh = timestamps.filter((t) => now - t < windowMs);
      if (fresh.length === 0) ipBuckets.delete(key);
      else ipBuckets.set(key, fresh);
    }
  }

  const recent = (ipBuckets.get(ip) || []).filter((t) => now - t < windowMs);
  if (recent.length >= maxRequests) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    ipBuckets.set(ip, recent);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  recent.push(now);
  ipBuckets.set(ip, recent);
  return { allowed: true, remaining: maxRequests - recent.length, retryAfterSec: 0 };
}

export function acquireInFlightLock(fingerprint, ttlMs = 30_000) {
  const now = Date.now();
  const existing = inFlightFingerprints.get(fingerprint);
  if (existing && now - existing < ttlMs) {
    return false;
  }
  inFlightFingerprints.set(fingerprint, now);
  return true;
}

export function releaseInFlightLock(fingerprint) {
  inFlightFingerprints.delete(fingerprint);
}

export function resetRateLimitersForTest() {
  ipBuckets.clear();
  inFlightFingerprints.clear();
}
