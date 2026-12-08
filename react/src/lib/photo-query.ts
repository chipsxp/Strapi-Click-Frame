import type { StrapiPhoto } from '../types/strapi';

export const PHOTO_SORT_OPTIONS = [
  { value: 'newest', label: 'Newest First' },
  { value: 'oldest', label: 'Oldest First' },
  { value: 'most_chips', label: 'Most Chips (🍟)' },
  { value: 'most_cheddar', label: 'Most Cheddar (🧀)' },
  { value: 'most_views', label: 'Most Eyeballed (👀)' },
  { value: 'title_asc', label: 'Title (A–Z)' },
] as const;

export type PhotoSortOption = (typeof PHOTO_SORT_OPTIONS)[number]['value'];

export const DEFAULT_PHOTO_SORT: PhotoSortOption = 'newest';

export const DEFAULT_PHOTO_PAGE_SIZE = 36;

export interface StrapiPaginationMeta {
  page: number;
  pageSize: number;
  pageCount: number;
  total: number;
}

export interface StrapiPaginatedPhotosResponse {
  data?: StrapiPhoto[];
  meta?: {
    pagination?: StrapiPaginationMeta;
  };
}

export function isValidPhotoSort(
  value: string | null | undefined
): value is PhotoSortOption {
  if (!value) return false;
  return PHOTO_SORT_OPTIONS.some((opt) => opt.value === value);
}

export function resolvePhotoSort(
  urlSort: string | null | undefined,
  userPreferredSort?: string | null
): PhotoSortOption {
  if (isValidPhotoSort(urlSort)) return urlSort;
  if (isValidPhotoSort(userPreferredSort)) return userPreferredSort;
  return DEFAULT_PHOTO_SORT;
}

export function parsePageParam(raw: string | null | undefined): number {
  if (!raw) return 1;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

export function appendStrapiPhotoSort(
  params: URLSearchParams,
  sort: PhotoSortOption
): void {
  switch (sort) {
    case 'oldest':
      params.append('sort[0]', 'createdAt:asc');
      params.append('sort[1]', 'id:asc');
      break;
    case 'most_chips':
      params.append('sort[0]', 'classic_munch_count:desc');
      params.append('sort[1]', 'createdAt:desc');
      break;
    case 'most_cheddar':
      params.append('sort[0]', 'cheddar_munch_count:desc');
      params.append('sort[1]', 'createdAt:desc');
      break;
    case 'most_views':
      params.append('sort[0]', 'views:desc');
      params.append('sort[1]', 'createdAt:desc');
      break;
    case 'title_asc':
      params.append('sort[0]', 'title:asc');
      params.append('sort[1]', 'createdAt:desc');
      break;
    case 'newest':
    default:
      params.append('sort[0]', 'createdAt:desc');
      params.append('sort[1]', 'id:desc');
      break;
  }
}