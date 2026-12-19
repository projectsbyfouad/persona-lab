/**
 * In-memory login rate limiter and temporary lockout store.
 *
 * Why: Protects the public login endpoint against brute-force attacks per IP and per username.
 * How: Tracks failed attempts in a 15-minute sliding window; 5 failures trigger a 15-minute lockout.
 */

const MAX_FAILED_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;
const MAX_TRACKED_KEYS = 10_000;

interface AttemptRecord {
  count: number;
  firstAttemptAt: number;
  lockedUntil: number | null;
}

const attempts = new Map<string, AttemptRecord>();

/**
 * Evict expired login-attempt entries and enforce an upper bound on tracked keys.
 *
 * Why: Without sweeping unused keys, rotated usernames or spoofed IPs could
 * grow the in-memory map unboundedly over long server uptimes.
 */
function sweepAttemptsIfNeeded(now: number): void {
  if (attempts.size < MAX_TRACKED_KEYS) {
    return;
  }

  for (const key of attempts.keys()) {
    pruneIfExpired(key, now);
  }

  while (attempts.size >= MAX_TRACKED_KEYS) {
    const oldestKey = attempts.keys().next().value;
    if (oldestKey === undefined) break;
    attempts.delete(oldestKey);
  }
}

function pruneIfExpired(key: string, now: number): AttemptRecord | null {
  const record = attempts.get(key);
  if (!record) return null;

  if (record.lockedUntil !== null) {
    if (now >= record.lockedUntil) {
      attempts.delete(key);
      return null;
    }
    return record;
  }

  if (now - record.firstAttemptAt > WINDOW_MS) {
    attempts.delete(key);
    return null;
  }

  return record;
}

export interface LockoutStatus {
  locked: boolean;
  retryAfterSeconds: number;
}

/** Check whether any of the provided keys (e.g. IP, username) is currently locked out. */
export function checkLoginLockout(keys: string[], now = Date.now()): LockoutStatus {
  let maxRemainingMs = 0;

  for (const key of keys) {
    const record = pruneIfExpired(key, now);
    if (record?.lockedUntil && record.lockedUntil > now) {
      maxRemainingMs = Math.max(maxRemainingMs, record.lockedUntil - now);
    }
  }

  return {
    locked: maxRemainingMs > 0,
    retryAfterSeconds: Math.ceil(maxRemainingMs / 1000),
  };
}

/** Record a failed login attempt for each key and lock out if threshold is reached. */
export function recordFailedLogin(keys: string[], now = Date.now()): LockoutStatus {
  sweepAttemptsIfNeeded(now);
  let maxRemainingMs = 0;

  for (const key of keys) {
    const existing = pruneIfExpired(key, now);
    if (!existing) {
      attempts.set(key, {
        count: 1,
        firstAttemptAt: now,
        lockedUntil: null,
      });
      continue;
    }

    if (existing.lockedUntil && existing.lockedUntil > now) {
      maxRemainingMs = Math.max(maxRemainingMs, existing.lockedUntil - now);
      continue;
    }

    const nextCount = existing.count + 1;
    if (nextCount >= MAX_FAILED_ATTEMPTS) {
      const lockedUntil = now + LOCKOUT_MS;
      attempts.set(key, {
        count: nextCount,
        firstAttemptAt: existing.firstAttemptAt,
        lockedUntil,
      });
      maxRemainingMs = Math.max(maxRemainingMs, LOCKOUT_MS);
    } else {
      attempts.set(key, {
        count: nextCount,
        firstAttemptAt: existing.firstAttemptAt,
        lockedUntil: null,
      });
    }
  }

  return {
    locked: maxRemainingMs > 0,
    retryAfterSeconds: Math.ceil(maxRemainingMs / 1000),
  };
}

/** Clear failed login counters for the given keys after a successful login. */
export function clearLoginAttempts(keys: string[]): void {
  for (const key of keys) {
    attempts.delete(key);
  }
}

const LLM_WINDOW_MS = 10 * 60 * 1000;
const LLM_MAX_REQUESTS_PER_WINDOW = 30;
const llmRequests = new Map<string, number[]>();

/** Evict idle session buckets when the LLM rate-limit map approaches its cap. */
function sweepLlmRequestsIfNeeded(cutoff: number): void {
  if (llmRequests.size < MAX_TRACKED_KEYS) {
    return;
  }

  for (const [key, timestamps] of llmRequests) {
    const recent = timestamps.filter((ts) => ts > cutoff);
    if (recent.length === 0) {
      llmRequests.delete(key);
    } else {
      llmRequests.set(key, recent);
    }
  }

  while (llmRequests.size >= MAX_TRACKED_KEYS) {
    const oldestKey = llmRequests.keys().next().value;
    if (oldestKey === undefined) break;
    llmRequests.delete(oldestKey);
  }
}

export interface LlmRateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  message: string;
}

/**
 * Enforce a per-session sliding-window rate limit on LLM-calling endpoints.
 *
 * Why: Prevents a runaway script or compromised session from draining AI API quota.
 * How: Tracks request timestamps per session key over a 10-minute window.
 */
export function checkLlmRateLimit(
  sessionKey: string,
  now = Date.now(),
): LlmRateLimitResult {
  const cutoff = now - LLM_WINDOW_MS;
  sweepLlmRequestsIfNeeded(cutoff);
  const recent = (llmRequests.get(sessionKey) ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= LLM_MAX_REQUESTS_PER_WINDOW) {
    const oldestInWindow = recent[0]!;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldestInWindow + LLM_WINDOW_MS - now) / 1000),
    );
    llmRequests.set(sessionKey, recent);
    return {
      allowed: false,
      retryAfterSeconds,
      message: `Rate limit exceeded for AI requests. Please wait ${retryAfterSeconds} seconds before trying again.`,
    };
  }

  recent.push(now);
  llmRequests.set(sessionKey, recent);
  return {
    allowed: true,
    retryAfterSeconds: 0,
    message: "",
  };
}
