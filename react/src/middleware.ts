import { defineMiddleware } from 'astro:middleware';
import type { StrapiUser } from './types/strapi';
import {
  getCachedSession,
  setCachedSession,
  invalidateCachedSession,
} from './lib/session-cache';

const STATIC_PATH_PATTERN =
  /^\/(_astro\/|sfx\/|favicon|robots\.txt)|\.(?:png|jpe?g|gif|svg|ico|webp|avif|css|js|mjs|map|woff2?|ttf|mp3|txt)$/i;

const PRIVATE_ROUTE_PATTERN =
  /^\/(api(\/|$)|dashboard(\/|$)|admin(\/|$)|login(\/|$)|signup(\/|$)|confirm(\/|$)|forgot-password(\/|$)|reset-password(\/|$))/i;

const PUBLIC_EDGE_CACHEABLE_PATTERN =
  /^\/($|hash-brown-hub\/?$|search\/?$|photo\/[^/]+\/?$|artist\/[^/]+\/?$)/i;

function appendVaryCookie(headers: Headers): void {
  const existing = headers.get('Vary');
  if (!existing) {
    headers.set('Vary', 'Cookie');
    return;
  }
  const tokens = existing.split(',').map((t) => t.trim().toLowerCase());
  if (!tokens.includes('cookie')) {
    headers.set('Vary', `${existing}, Cookie`);
  }
}

function applyHtmlCacheHeaders(
  response: Response,
  pathname: string,
  method: string,
  hasAuthCookie: boolean
): Response {
  const isPrivateRoute = PRIVATE_ROUTE_PATTERN.test(pathname);
  const isSafeGet = method === 'GET' || method === 'HEAD';

  if (hasAuthCookie || isPrivateRoute || !isSafeGet || response.status !== 200) {
    if (!response.headers.has('Cache-Control')) {
      response.headers.set('Cache-Control', 'private, no-store');
    }
    appendVaryCookie(response.headers);
    return response;
  }

  if (PUBLIC_EDGE_CACHEABLE_PATTERN.test(pathname)) {
    response.headers.set(
      'Cache-Control',
      'public, max-age=0, s-maxage=60, stale-while-revalidate=300'
    );
    appendVaryCookie(response.headers);
  }

  return response;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  const method = context.request.method;

  // M7 + A7: static assets skip Strapi auth and emit explicit browser/edge TTLs
  if (STATIC_PATH_PATTERN.test(pathname)) {
    context.locals.user = null;
    const staticRes = await next();
    if (staticRes.status === 200 && !staticRes.headers.has('Cache-Control')) {
      if (pathname.startsWith('/_astro/')) {
        staticRes.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        staticRes.headers.set(
          'Cache-Control',
          'public, max-age=604800, stale-while-revalidate=86400'
        );
      }
    }
    return staticRes;
  }

  const jwt = context.cookies.get('strapi_jwt')?.value;
  const strapiUrl = import.meta.env.STRAPI_URL || 'http://127.0.0.1:1337';

  if (!jwt) {
    context.locals.user = null;
    const response = await next();
    return applyHtmlCacheHeaders(response, pathname, method, false);
  }

  const cachedUser = getCachedSession(jwt);
  if (cachedUser) {
    context.locals.user = cachedUser;
    context.locals.token = jwt;
    const response = await next();
    return applyHtmlCacheHeaders(response, pathname, method, true);
  }

  let hasValidSession = false;
  try {
    const response = await fetch(`${strapiUrl}/api/users/me`, {
      headers: { Authorization: `Bearer ${jwt}` },
    });

    if (response.ok) {
      const user = (await response.json()) as StrapiUser;
      setCachedSession(jwt, user);
      context.locals.user = user;
      context.locals.token = jwt;
      hasValidSession = true;
    } else {
      invalidateCachedSession(jwt);
      context.cookies.delete('strapi_jwt', { path: '/' });
      context.locals.user = null;
    }
  } catch (error) {
    console.error('Middleware auth error:', error);
    context.locals.user = null;
  }

  const pageResponse = await next();
  // Any request that arrived with a `strapi_jwt` cookie (even if expired and cleared via Set-Cookie)
  // must NEVER be stored in a shared edge cache.
  return applyHtmlCacheHeaders(pageResponse, pathname, method, Boolean(jwt) || hasValidSession);
});
