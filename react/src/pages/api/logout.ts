import type { APIRoute } from 'astro';
import { invalidateCachedSession } from '../../lib/session-cache';

export const POST: APIRoute = async ({ cookies }) => {
  const jwt = cookies.get('strapi_jwt')?.value;
  invalidateCachedSession(jwt);
  cookies.delete('strapi_jwt', {
    path: '/',
  });

  return new Response(JSON.stringify({ message: 'Logged out' }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
    },
  });
};
