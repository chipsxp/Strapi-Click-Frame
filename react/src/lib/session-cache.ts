import type { StrapiUser } from '../types/strapi';

const SESSION_CACHE_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 500;

interface CachedSession {
  user: StrapiUser;
  expiresAt: number;
}

const sessionCache = new Map<string, CachedSession>();

function pruneCache(now: number): void {
  if (sessionCache.size < MAX_CACHE_ENTRIES) return;
  for (const [key, entry] of sessionCache.entries()) {
    if (entry.expiresAt <= now) sessionCache.delete(key);
  }
  if (sessionCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = sessionCache.keys().next().value;
    if (oldest !== undefined) sessionCache.delete(oldest);
  }
}

export function getCachedSession(jwt: string, now = Date.now()): StrapiUser | null {
  const cached = sessionCache.get(jwt);
  if (cached && cached.expiresAt > now) {
    return cached.user;
  }
  if (cached) {
    sessionCache.delete(jwt);
  }
  return null;
}

export function setCachedSession(jwt: string, user: StrapiUser, now = Date.now()): void {
  pruneCache(now);
  sessionCache.set(jwt, { user, expiresAt: now + SESSION_CACHE_TTL_MS });
}

export function invalidateCachedSession(jwt: string | undefined): void {
  if (jwt) {
    sessionCache.delete(jwt);
  }
}
