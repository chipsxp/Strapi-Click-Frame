import type { APIRoute } from 'astro';
import { invalidateCachedSession } from '../../lib/session-cache';

export const POST: APIRoute = async ({ request, cookies, locals }) => {
  const jwt = cookies.get('strapi_jwt')?.value;
  const user = locals.user;

  if (!jwt || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  try {
    const body = await request.json();
    const { bio, nickname, avatar, username } = body;

    const strapiUrl = import.meta.env.STRAPI_URL || 'http://127.0.0.1:1337';

    // Use the self-scoped user-ext endpoint instead of the plugin update route.
    const response = await fetch(`${strapiUrl}/api/user-ext/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jwt}`,
      },
      body: JSON.stringify({
        bio,
        nickname,
        avatar,
        username,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('Strapi update error:', data.error);
      return new Response(JSON.stringify({ error: data.error?.message || 'Failed to update profile' }), { 
        status: response.status 
      });
    }

    invalidateCachedSession(jwt);
    return new Response(JSON.stringify(data), { status: 200 });
  } catch (error) {
    console.error('Update profile error:', error);
    return new Response(JSON.stringify({ error: 'Internal server error' }), { status: 500 });
  }
};
