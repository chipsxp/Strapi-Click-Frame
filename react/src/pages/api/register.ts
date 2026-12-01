import type { APIRoute } from 'astro';
import type { StrapiUser } from '../../types/strapi';

interface RegisterBody {
  username?: string;
  email?: string;
  password?: string;
}

interface StrapiRegisterResponse {
  jwt?: string;
  user?: StrapiUser;
  error?: {
    message?: string;
  };
}

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const body = (await request.json()) as RegisterBody;
    const { username, email, password } = body;

    if (!username || !email || !password) {
      return new Response(
        JSON.stringify({ error: 'Username, email, and password are required' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const strapiUrl = import.meta.env.STRAPI_URL || 'http://127.0.0.1:1337';

    const response = await fetch(`${strapiUrl}/api/auth/local/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username, email, password }),
    });

    const data = (await response.json()) as StrapiRegisterResponse;

    if (!response.ok) {
      return new Response(
        JSON.stringify({ error: data.error?.message || 'Registration failed' }),
        { status: response.status, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // When Email Confirmation is OFF, Strapi returns a JWT immediately.
    // Store it exclusively in an HttpOnly cookie (ADR-009), matching login.ts.
    if (data.jwt) {
      cookies.set('strapi_jwt', data.jwt, {
        path: '/',
        httpOnly: true,
        secure: import.meta.env.PROD,
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 7, // 1 week, aligned with login.ts
      });

      return new Response(
        JSON.stringify({
          message: 'Registration successful. Redirecting to dashboard...',
          user: data.user,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({
        message: 'Registration successful. Please check your email to confirm your account.',
        user: data.user,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('Registration error:', message);
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
