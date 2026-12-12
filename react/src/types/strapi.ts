// Strict TypeScript types for Strapi content types

import type { PhotoSortOption } from '../lib/photo-query';

export interface StrapiPhoto {
  id: number;
  documentId: string;
  title: string;
  description: string;
  image: StrapiMedia;
  author: StrapiUser;
  favorites: StrapiUser[];
  og_title?: string;
  og_description?: string;
  ik_file_id?: string;
  ik_url?: string;
  ik_thumbnail_url?: string;
  tags?: StrapiTag[];
  views: number;
  classic_munch_count: number;
  cheddar_munch_count: number;
  support_cheddar_count?: number;
  photo_of_month_month?: string | null;
  categories?: StrapiCategory[];
  createdAt: string;
  updatedAt: string;
  comments?: StrapiComment[];
}

export interface StrapiComment {
  id: number;
  documentId: string;
  content: string;
  author: StrapiUser;
  photo: StrapiPhoto | number;
  parent?: StrapiComment;
  reply?: StrapiComment;
  createdAt: string;
  updatedAt: string;
}

export interface StrapiUser {
  id: number;
  documentId: string;
  username: string;
  email?: string;
  nickname?: string;
  photos?: StrapiPhoto[];
  favorite_photos?: StrapiPhoto[];
  bio?: string;
  avatar?: StrapiMedia;
  cheddar_munch_balance?: number;
  cheddar_earned_total?: number;
  cheddar_spent_total?: number;
  support_cheddar_balance?: number;
  support_cheddar_spent_total?: number;
  classic_munch_given_total?: number;
  preferred_sort?: PhotoSortOption;
  following?: StrapiUser[];
  followers?: StrapiUser[];
  role?: {
    id: number;
    name: string;
    type: string;
  };
}

export interface PublicArtistProfile {
  documentId: string;
  username: string;
  nickname?: string;
  bio?: string;
  avatar?: StrapiMedia;
  followersCount: number;
  followingCount: number;
  photosCount?: number;
}

export interface StrapiCategory {
  id: number;
  documentId: string;
  name: string;
  slug: string;
  user?: StrapiUser;
  photos?: StrapiPhoto[];
}

export interface StrapiTag {
  id: number;
  documentId: string;
  name: string;
  slug: string;
  photos?: StrapiPhoto[];
}

export interface StrapiMedia {
  id: number;
  documentId: string;
  name: string;
  alternativeText?: string;
  caption?: string;
  width?: number;
  height?: number;
  formats?: {
    thumbnail?: StrapiMediaFormat;
    small?: StrapiMediaFormat;
    medium?: StrapiMediaFormat;
    large?: StrapiMediaFormat;
  };
  hash: string;
  ext: string;
  mime: string;
  size: number;
  url: string;
  previewUrl?: string;
  provider: string;
  createdAt: string;
  updatedAt: string;
  data?: {
    id: number;
    attributes: {
      url: string;
      alternativeText?: string;
      caption?: string;
      width?: number;
      height?: number;
    };
  };
}

export interface StrapiProfileConfig {
  id: number;
  documentId: string;
  cover_images?: StrapiMedia[];
  avatar_image?: StrapiMedia;
  total_users_display?: number;
  total_munching_display?: number;
  createdAt: string;
  updatedAt: string;
}

export interface StrapiMediaFormat {
  name: string;
  hash: string;
  ext: string;
  mime: string;
  width: number;
  height: number;
  size: number;
  url: string;
}

export interface StrapiSeo {
  metaTitle: string;
  metaDescription: string;
  shareImage?: StrapiMedia;
  metaViewport?: string;
  canonicalURL?: string;
}

export interface StrapiGlobal {
  id: number;
  documentId: string;
  siteName: string;
  siteDescription: string;
  favicon?: StrapiMedia;
  defaultSeo: StrapiSeo;
  createdAt: string;
  updatedAt: string;
}

export interface StrapiDonation {
  id: number;
  documentId: string;
  amount: number;
  isAnonymous: boolean;
  user?: StrapiUser;
  nickname?: string;
  month: string;
  createdAt: string;
  updatedAt: string;
}

export interface SanitizedPhotoSummary {
  documentId: string;
  title: string;
  classic_munch_count: number;
  cheddar_munch_count: number;
  support_cheddar_count: number;
  views: number;
  author: {
    username: string;
    nickname?: string;
  } | null;
}

export interface PhotoOfMonthEntry {
  documentId: string;
  title: string;
  monthly_cheddar: number;
  monthly_chips: number;
  author: {
    username: string;
    nickname?: string;
  } | null;
}

export interface StrapiCommunityStats {
  community: {
    total_users: number;
    total_photos: number;
    total_munching: number;
    monthly_total_donation: number;
    monthly_chips: number;
    monthly_cheddar: number;
    monthly_organic_cheddar: number;
    monthly_support_cheddar: number;
    photo_of_month: PhotoOfMonthEntry | null;
    photo_of_month_leaders: PhotoOfMonthEntry[];
    top_donors: {
      nickname: string;
      amount: number;
    }[];
    top_followed: {
      nickname: string;
      followers: number;
    }[];
    top_photos_chips: SanitizedPhotoSummary[];
    top_photos_cheddar: SanitizedPhotoSummary[];
    top_photos_clicks: SanitizedPhotoSummary[];
  };
  user: {
    classic_munch_given_total: number;
    cheddar_munch_balance: number;
    cheddar_earned_total: number;
    cheddar_spent_total: number;
    support_cheddar_balance: number;
    support_cheddar_spent_total: number;
    total_photos_fried: number;
    total_followers: number;
    total_following: number;
    total_donations_given: number;
  } | null;
}