import type { APIRoute } from 'astro';

interface ForgotPasswordBody {
  email?: string;
}

interface StrapiForgotPasswordResponse {
  ok?: boolean;
  error?: {
    message?: string;
  };
}

export const POST: APIRoute = async ({ request }) => {
  let body: ForgotPasswordBody = {};
  try {
    body = (await request.json()) as ForgotPasswordBody;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return new Response(JSON.stringify({ error: 'Please enter a valid email address.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const strapiUrl = import.meta.env.STRAPI_URL || 'http://127.0.0.1:1337';

  try {
    const res = await fetch(`${strapiUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ email }),
    });

    if (res.status === 429) {
      return new Response(
        JSON.stringify({ error: 'Too many reset attempts. Please wait a minute and try again.' }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const data = (await res.json().catch(() => ({}))) as StrapiForgotPasswordResponse;

    if (!res.ok) {
      return new Response(
        JSON.stringify({ error: data.error?.message || 'Unable to process reset request.' }),
        { status: res.status || 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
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
