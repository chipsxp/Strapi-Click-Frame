import { defineMiddleware } from 'astro:middleware';
import type { StrapiUser } from './types/strapi';
import {
  getCachedSession,
  setCachedSession,
  invalidateCachedSession,
} from './lib/session-cache';

const STATIC_PATH_PATTERN =
  /^\/(_astro\/|sfx\/|favicon|robots\.txt)|\.(?:png|jpe?g|gif|svg|ico|webp|avif|css|js|mjs|map|woff2?|ttf|mp3|txt)$/i;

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

  const cachedUser = getCachedSession(jwt);
  if (cachedUser) {
    context.locals.user = cachedUser;
    context.locals.token = jwt;
    return next();
  }

  try {
    const response = await fetch(`${strapiUrl}/api/users/me`, {
      headers: { Authorization: `Bearer ${jwt}` },
    });

    if (response.ok) {
      const user = (await response.json()) as StrapiUser;
      setCachedSession(jwt, user);
      context.locals.user = user;
      context.locals.token = jwt;
    } else {
      invalidateCachedSession(jwt);
      context.cookies.delete('strapi_jwt', { path: '/' });
      context.locals.user = null;
    }
  } catch (error) {
    console.error('Middleware auth error:', error);
    context.locals.user = null;
  }

  return next();
});
