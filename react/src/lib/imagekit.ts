import type { StrapiMedia, StrapiPhoto } from '../types/strapi';

export interface MediaDimensions {
  width?: number;
  height?: number;
}

export function isImageKitUrl(url: string): boolean {
  return url.startsWith('https://ik.imagekit.io/') || url.startsWith('http://ik.imagekit.io/');
}

/**
 * Appends or replaces an ImageKit `tr=` query parameter safely even when
 * Strapi's ImageKit URLs already include `?updatedAt=...`.
 */
export function transformImageKitUrl(url: string, transform: string): string {
  if (!isImageKitUrl(url) || !transform) return url;

  const stripped = url
    .replace(/([?&])tr=[^&]*(&|$)/, (_match, prefix: string, suffix: string) =>
      suffix === '&' ? prefix : ''
    )
    .replace(/[?&]$/, '');

  const separator = stripped.includes('?') ? '&' : '?';
  return `${stripped}${separator}tr=${transform}`;
}

/**
 * Builds a responsive `srcset` for ImageKit URLs using `c-at_max` so smaller
 * source images are never upscaled beyond their intrinsic resolution.
 */
export function buildImageKitSrcSet(
  url: string,
  widths: readonly number[],
  quality = 80,
  intrinsicWidth?: number
): string | undefined {
  if (!isImageKitUrl(url)) return undefined;

  const filteredWidths = intrinsicWidth
    ? widths.filter((w) => w <= intrinsicWidth)
    : [...widths];

  const candidateWidths =
    filteredWidths.length > 0
      ? filteredWidths
      : intrinsicWidth
        ? [intrinsicWidth]
        : [...widths];

  return candidateWidths
    .map((w) => `${transformImageKitUrl(url, `w-${w},c-at_max,q-${quality},f-auto`)} ${w}w`)
    .join(', ');
}

export function getMediaDimensions(media: StrapiMedia | null | undefined): MediaDimensions {
  const rawWidth = media?.width ?? media?.data?.attributes?.width;
  const rawHeight = media?.height ?? media?.data?.attributes?.height;
  return {
    width: typeof rawWidth === 'number' && rawWidth > 0 ? rawWidth : undefined,
    height: typeof rawHeight === 'number' && rawHeight > 0 ? rawHeight : undefined,
  };
}

/**
 * Resolves a browser-facing media URL using `PUBLIC_STRAPI_URL` (never internal `STRAPI_URL`)
 * so server-to-server `STRAPI_URL` can safely use Railway's private network.
 */
export function resolvePublicMediaUrl(
  rawUrl: string | null | undefined,
  fallback = '/favicon.png'
): string {
  if (!rawUrl) return fallback;
  if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
    return rawUrl;
  }
  if (rawUrl.startsWith('/uploads/')) {
    const publicBase = (import.meta.env.PUBLIC_STRAPI_URL || '').replace(/\/$/, '');
    return publicBase ? `${publicBase}${rawUrl}` : rawUrl;
  }
  return rawUrl;
}

export function resolvePhotoImageUrl(photo: StrapiPhoto, fallback = '/favicon.png'): string {
  if (photo.ik_url) {
    return resolvePublicMediaUrl(photo.ik_url, fallback);
  }
  const mediaUrl = photo.image?.url || photo.image?.data?.attributes?.url;
  return resolvePublicMediaUrl(mediaUrl, fallback);
}
