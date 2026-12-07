export const LOGIN_WINDOW_MS = 60_000;
export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_MAX_FAILURES = 10;
export const LOGIN_LOCK_MS = 15 * 60_000;
export const MAX_TRACKED_CLIENTS = 10_000;

type ClientBucket = {
  attempts: number[];
  failures: number;
  lockedUntil: number;
  lastSeen: number;
};

export type LoginRateLimitResult =
  | { ok: true }
  | { ok: false; status: 429; retryAfterSeconds: number; error: string };

const buckets = new Map<string, ClientBucket>();
let lastSweep = 0;

const sweepStaleBuckets = (now: number) => {
  if (now - lastSweep < LOGIN_WINDOW_MS) return;
  lastSweep = now;

  for (const [ip, bucket] of buckets) {
    if (bucket.lockedUntil <= now && now - bucket.lastSeen > LOGIN_LOCK_MS) {
      buckets.delete(ip);
    }
  }
};

const capBucketCount = () => {
  while (buckets.size > MAX_TRACKED_CLIENTS) {
    const oldest = buckets.keys().next();
    if (oldest.done) return;
    buckets.delete(oldest.value);
  }
};

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = headers.get("x-real-ip")?.trim();

  return realIp || "unknown";
}

const secondsUntil = (target: number, now: number) => Math.max(1, Math.ceil((target - now) / 1000));

export function beginLoginAttempt(ip: string, now = Date.now()): LoginRateLimitResult {
  sweepStaleBuckets(now);

  let bucket = buckets.get(ip);
  if (!bucket) {
    bucket = { attempts: [], failures: 0, lockedUntil: 0, lastSeen: now };
    buckets.set(ip, bucket);
  }

  bucket.lastSeen = now;

  if (bucket.lockedUntil > now) {
    const retryAfterSeconds = secondsUntil(bucket.lockedUntil, now);

    return {
      ok: false,
      status: 429,
      retryAfterSeconds,
      error: `登录失败次数过多，请 ${retryAfterSeconds} 秒后再试`,
    };
  }

  if (bucket.lockedUntil > 0) {
    bucket.lockedUntil = 0;
    bucket.failures = 0;
    bucket.attempts = [];
  }

  bucket.attempts = bucket.attempts.filter((timestamp) => now - timestamp < LOGIN_WINDOW_MS);

  if (bucket.attempts.length >= LOGIN_MAX_ATTEMPTS) {
    const retryAfterSeconds = secondsUntil((bucket.attempts[0] ?? now) + LOGIN_WINDOW_MS, now);

    return {
      ok: false,
      status: 429,
      retryAfterSeconds,
      error: `尝试过于频繁，请 ${retryAfterSeconds} 秒后再试`,
    };
  }

  bucket.attempts.push(now);
  capBucketCount();

  return { ok: true };
}

export function recordLoginFailure(ip: string, now = Date.now()) {
  const bucket = buckets.get(ip);
  if (!bucket) return;

  bucket.failures += 1;
  bucket.lastSeen = now;

  if (bucket.failures >= LOGIN_MAX_FAILURES) {
    bucket.failures = 0;
    bucket.attempts = [];
    bucket.lockedUntil = now + LOGIN_LOCK_MS;
  }
}

export function recordLoginSuccess(ip: string) {
  buckets.delete(ip);
}

export function getTrackedClientCount() {
  return buckets.size;
}

export function resetRateLimitState() {
  buckets.clear();
  lastSweep = 0;
}
