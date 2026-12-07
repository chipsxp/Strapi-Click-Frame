import type { Core } from '@strapi/strapi';
import type { Context, Next } from 'koa';

interface RateLimitConfig {
  windowMs?: number;
  max?: number;
  keyPrefix?: string;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

interface TierRule {
  prefix: string;
  max: number;
  windowMs: number;
}

const buckets = new Map<string, BucketEntry>();
const MAX_BUCKETS = 10_000;
let lastSweepAt = Date.now();

function sweepExpiredBuckets(now: number): void {
  if (now - lastSweepAt < 60_000 && buckets.size < MAX_BUCKETS) {
    return;
  }
  lastSweepAt = now;
  for (const [key, entry] of buckets.entries()) {
    if (entry.resetAt <= now) {
      buckets.delete(key);
    }
  }
}

function resolveTier(path: string, method: string, defaultMax: number, defaultWindowMs: number): TierRule {
  if (path.startsWith('/api/auth/') || path.startsWith('/api/user-ext/check-confirmation-token')) {
    return { prefix: 'auth', max: 10, windowMs: 60_000 };
  }
  if (path.startsWith('/api/upload') && method !== 'GET') {
    return { prefix: 'upload', max: 10, windowMs: 60_000 };
  }
  if ((path.startsWith('/api/donations') || path.startsWith('/api/paypal')) && method !== 'GET') {
    return { prefix: 'donation', max: 10, windowMs: 60_000 };
  }
  if (path.startsWith('/api/comments') && method !== 'GET') {
    return { prefix: 'comment-write', max: 15, windowMs: 60_000 };
  }
  if (method === 'POST' && /^\/api\/photos\/[^/]+\/view\/?$/.test(path)) {
    return { prefix: 'photo-view', max: 30, windowMs: 60_000 };
  }
  if (path.startsWith('/api/community-stats')) {
    return { prefix: 'community-stats', max: 30, windowMs: 60_000 };
  }
  return { prefix: 'api-default', max: defaultMax, windowMs: defaultWindowMs };
}

export default (config: RateLimitConfig = {}, _deps?: { strapi: Core.Strapi }) => {
  const defaultWindowMs = config.windowMs ?? 60_000;
  const defaultMax = config.max ?? 180;

  return async (ctx: Context, next: Next) => {
    const path = ctx.path || '';

    // Only rate-limit Content API endpoints; skip Strapi Admin assets & static files
    if (!path.startsWith('/api/') && !config.keyPrefix) {
      return next();
    }

    const now = Date.now();
    sweepExpiredBuckets(now);

    const tier: TierRule = config.keyPrefix
      ? { prefix: config.keyPrefix, max: defaultMax, windowMs: defaultWindowMs }
      : resolveTier(path, ctx.method.toUpperCase(), defaultMax, defaultWindowMs);

    const clientIp = ctx.request.ip || ctx.ip || 'unknown';
    const key = `${tier.prefix}:${clientIp}`;

    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + tier.windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;

    const remaining = Math.max(0, tier.max - entry.count);
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    ctx.set('X-RateLimit-Limit', String(tier.max));
    ctx.set('X-RateLimit-Remaining', String(remaining));

    if (entry.count > tier.max) {
      ctx.set('Retry-After', String(retryAfterSec));
      ctx.status = 429;
      ctx.body = {
        data: null,
        error: {
          status: 429,
          name: 'TooManyRequestsError',
          message: 'Too many requests, please try again later.',
          details: {},
        },
      };
      return;
    }

    await next();
  };
};
