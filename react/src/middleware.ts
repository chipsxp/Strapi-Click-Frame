import { defineMiddleware } from 'astro:middleware';
import type { StrapiUser } from './types/strapi';

const SESSION_CACHE_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 500;

interface CachedSession {
  user: StrapiUser;
  expiresAt: number;
}

const sessionCache = new Map<string, CachedSession>();

const STATIC_PATH_PATTERN =
  /^\/(_astro\/|sfx\/|favicon|robots\.txt)|\.(?:png|jpe?g|gif|svg|ico|webp|avif|css|js|mjs|map|woff2?|ttf|mp3|txt)$/i;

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

export const onRequest = defineMiddleware(async (context, next) => {
  // M7: static assets never need a Strapi session lookup
  if (STATIC_PATH_PATTERN.test(context.url.pathname)) {
    context.locals.user = null;
    return next();
  }

  const jwt = context.cookies.get('strapi_jwt')?.value;
  const strapiUrl = import.meta.env.STRAPI_URL || 'http://127.0.0.1:1337';

  if (!jwt) {
    context.locals.user = null;
    return next();
  }

  const now = Date.now();
  const cached = sessionCache.get(jwt);
  if (cached && cached.expiresAt > now) {
    context.locals.user = cached.user;
    context.locals.token = jwt;
    return next();
  }

  try {
    const response = await fetch(`${strapiUrl}/api/users/me`, {
      headers: { Authorization: `Bearer ${jwt}` },
    });

    if (response.ok) {
      const user = (await response.json()) as StrapiUser;
      pruneCache(now);
      sessionCache.set(jwt, { user, expiresAt: now + SESSION_CACHE_TTL_MS });
      context.locals.user = user;
      context.locals.token = jwt;
    } else {
      sessionCache.delete(jwt);
      context.cookies.delete('strapi_jwt', { path: '/' });
      context.locals.user = null;
    }
  } catch (error) {
    console.error('Middleware auth error:', error);
    context.locals.user = null;
  }

  return next();
});
