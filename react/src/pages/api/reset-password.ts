import type { APIRoute } from 'astro';

interface ResetPasswordBody {
  code?: string;
  password?: string;
}

interface StrapiResetPasswordResponse {
  jwt?: string;
  error?: {
    message?: string;
  };
}

function validateStrongPassword(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Z]/.test(password)) return 'Password must include at least one uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Password must include at least one lowercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must include at least one number.';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must include at least one special character.';
  return null;
}

export const POST: APIRoute = async ({ request, cookies }) => {
  let body: ResetPasswordBody = {};
  try {
    body = (await request.json()) as ResetPasswordBody;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const code = typeof body.code === 'string' ? body.code.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!code) {
    return new Response(JSON.stringify({ error: 'Missing password reset token.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const strengthError = validateStrongPassword(password);
  if (strengthError) {
    return new Response(JSON.stringify({ error: strengthError }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const strapiUrl = import.meta.env.STRAPI_URL || 'http://127.0.0.1:1337';

  try {
    const res = await fetch(`${strapiUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        code,
        password,
        passwordConfirmation: password,
      }),
    });

    if (res.status === 429) {
      return new Response(
        JSON.stringify({ error: 'Too many attempts. Please wait a minute and try again.' }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const data = (await res.json().catch(() => ({}))) as StrapiResetPasswordResponse;

    if (!res.ok) {
      const rawMsg = data.error?.message || '';
      const friendlyError =
        rawMsg === 'Incorrect code provided'
          ? 'This reset link is invalid or has already been used. Please request a new reset link.'
          : rawMsg || 'Unable to reset password.';
      return new Response(JSON.stringify({ error: friendlyError }), {
        status: res.status || 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Require manual sign-in after password reset; clear any existing session cookie.
    cookies.delete('strapi_jwt', { path: '/' });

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
