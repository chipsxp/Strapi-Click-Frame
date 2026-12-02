import type { APIRoute } from 'astro';

interface StrapiUploadErrorPayload {
  error?: {
    message?: string;
    details?: Record<string, string | number | boolean | null>;
  };
}

async function fetchWithRetry(
  url: string,
  options: RequestInit,
  retries = 2,
  timeoutMs = 60_000
): Promise<Response> {
  for (let i = 0; i < retries; i++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timer);

      if (res.ok || res.status === 400 || res.status === 401 || res.status === 403 || res.status === 413) {
        return res;
      }
      console.warn(`[Upload API] Attempt ${i + 1} returned ${res.status}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Network error';
      console.warn(`[Upload API] Attempt ${i + 1} error: ${message}`);
    }
    if (i < retries - 1) {
      await new Promise((resolve) => setTimeout(resolve, (i + 1) * 1000));
    }
  }
  throw new Error('Upload failed after multiple attempts');
}

export const POST: APIRoute = async ({ request, cookies }) => {
  const jwt = cookies.get('strapi_jwt')?.value;

  if (!jwt) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const formData = await request.formData();
    const strapiUrl = import.meta.env.STRAPI_URL || 'http://127.0.0.1:1337';

    const response = await fetchWithRetry(`${strapiUrl}/api/upload`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
      },
      body: formData,
    });

    const data = await response.json();

    if (!response.ok) {
      const errBody = data as StrapiUploadErrorPayload;
      console.error('[Upload API] Strapi upload error:', response.status, errBody.error?.message);
      return new Response(
        JSON.stringify({
          error: errBody.error?.message || 'Upload failed',
        }),
        {
          status: response.status,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('[Upload API] Error:', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
