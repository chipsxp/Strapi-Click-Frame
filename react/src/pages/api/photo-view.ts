import type { APIRoute } from 'astro';

interface PhotoViewBody {
  photoId?: string;
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as PhotoViewBody;
    const photoId = body.photoId;

    if (!photoId || !/^[A-Za-z0-9_-]+$/.test(photoId)) {
      return new Response(JSON.stringify({ error: 'Valid photoId is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const strapiUrl = import.meta.env.STRAPI_URL || 'http://127.0.0.1:1337';
    const res = await fetch(`${strapiUrl}/api/photos/${encodeURIComponent(photoId)}/view`, {
      method: 'POST',
    });

    const data = await res.json();
    return new Response(JSON.stringify(data), {
      status: res.status,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
