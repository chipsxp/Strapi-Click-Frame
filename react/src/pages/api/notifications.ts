import type { APIRoute } from 'astro';
import type { StrapiUser } from '../../types/strapi';

interface PopulatedFollowingPhoto {
  documentId: string;
  title: string;
  createdAt: string;
  author?: {
    username?: string;
    nickname?: string;
    avatar?: {
      url?: string;
    } | null;
  } | null;
}

interface StrapiPhotosResponse {
  data?: PopulatedFollowingPhoto[];
}

export const GET: APIRoute = async ({ cookies, locals }) => {
  const jwt = cookies.get('strapi_jwt')?.value;
  const user = locals.user;

  if (!jwt || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const strapiUrl = import.meta.env.STRAPI_URL || 'http://127.0.0.1:1337';
    const following = user.following || [];

    if (following.length === 0) {
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const followingIds = following
      .map((u: StrapiUser) => u.documentId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);

    if (followingIds.length === 0) {
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const params = new URLSearchParams();
    followingIds.forEach((id, index) => {
      params.append(`filters[author][documentId][$in][${index}]`, id);
    });
    params.append('sort', 'createdAt:desc');
    params.append('pagination[limit]', '10');
    params.append('fields[0]', 'title');
    params.append('fields[1]', 'createdAt');
    params.append('populate[author][fields][0]', 'username');
    params.append('populate[author][fields][1]', 'nickname');
    params.append('populate[author][populate][avatar][fields][0]', 'url');

    const photosRes = await fetch(`${strapiUrl}/api/photos?${params.toString()}`, {
      headers: {
        Authorization: `Bearer ${jwt}`,
      },
    });

    if (!photosRes.ok) {
      throw new Error('Failed to fetch following feed');
    }

    const photosJson = (await photosRes.json()) as StrapiPhotosResponse;
    const normalized = (photosJson.data || []).map((photo) => {
      const rawAvatar = photo.author?.avatar?.url;
      const resolvedAvatar = rawAvatar
        ? rawAvatar.startsWith('http')
          ? rawAvatar
          : `${strapiUrl}${rawAvatar}`
        : null;

      return {
        documentId: photo.documentId,
        title: photo.title,
        createdAt: photo.createdAt,
        author: photo.author
          ? {
              username: photo.author.username,
              nickname: photo.author.nickname,
              avatar: resolvedAvatar ? { url: resolvedAvatar } : null,
            }
          : null,
      };
    });

    return new Response(JSON.stringify({ data: normalized }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('Fetch notifications error:', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
