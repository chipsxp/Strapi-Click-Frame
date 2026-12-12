import type {
  StrapiCategory,
  StrapiCommunityStats,
  StrapiGlobal,
  StrapiProfileConfig,
} from '../types/strapi';

const GLOBAL_TTL_MS = 5 * 60_000;
const PROFILE_CONFIG_TTL_MS = 5 * 60_000;
const CATEGORIES_TTL_MS = 60_000;
const ANON_STATS_TTL_MS = 30_000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface GlobalApiEnvelope {
  data?: (StrapiGlobal & { attributes?: StrapiGlobal }) | null;
}

interface ProfileConfigApiEnvelope {
  data?: StrapiProfileConfig;
}

interface CategoriesApiEnvelope {
  data?: StrapiCategory[];
}

let globalEntry: CacheEntry<StrapiGlobal | null> | null = null;
let globalInFlight: Promise<StrapiGlobal | null> | null = null;

let profileConfigEntry: CacheEntry<StrapiProfileConfig | undefined> | null = null;
let profileConfigInFlight: Promise<StrapiProfileConfig | undefined> | null = null;

let categoriesEntry: CacheEntry<StrapiCategory[]> | null = null;
let categoriesInFlight: Promise<StrapiCategory[]> | null = null;

let anonStatsEntry: CacheEntry<StrapiCommunityStats | null> | null = null;
let anonStatsInFlight: Promise<StrapiCommunityStats | null> | null = null;

export async function fetchCachedGlobal(strapiUrl: string): Promise<StrapiGlobal | null> {
  const now = Date.now();
  if (globalEntry && globalEntry.expiresAt > now) {
    return globalEntry.value;
  }
  if (globalInFlight) {
    return globalInFlight;
  }

  globalInFlight = (async () => {
    try {
      const url = `${strapiUrl}/api/global?populate[defaultSeo][populate][shareImage]=true&populate[favicon]=true`;
      const res = await fetch(url);
      if (res.ok) {
        const json = (await res.json()) as GlobalApiEnvelope;
        const resolved = json.data?.attributes ?? json.data ?? null;
        globalEntry = { value: resolved, expiresAt: Date.now() + GLOBAL_TTL_MS };
        return resolved;
      }
      if (res.status === 404) {
        globalEntry = { value: null, expiresAt: Date.now() + GLOBAL_TTL_MS };
        return null;
      }
    } catch (error) {
      console.error('[SEO] Error fetching global SEO data:', error);
    }
    return globalEntry?.value ?? null;
  })().finally(() => {
    globalInFlight = null;
  });

  return globalInFlight;
}

export async function fetchCachedProfileConfig(
  strapiUrl: string
): Promise<StrapiProfileConfig | undefined> {
  const now = Date.now();
  if (profileConfigEntry && profileConfigEntry.expiresAt > now) {
    return profileConfigEntry.value;
  }
  if (profileConfigInFlight) {
    return profileConfigInFlight;
  }

  profileConfigInFlight = (async () => {
    try {
      const res = await fetch(`${strapiUrl}/api/profile-config?populate[cover_images]=true&populate[avatar_image]=true`);
      if (res.ok) {
        const json = (await res.json()) as ProfileConfigApiEnvelope;
        profileConfigEntry = {
          value: json.data,
          expiresAt: Date.now() + PROFILE_CONFIG_TTL_MS,
        };
        return json.data;
      }
      if (res.status === 404) {
        profileConfigEntry = {
          value: undefined,
          expiresAt: Date.now() + PROFILE_CONFIG_TTL_MS,
        };
      }
    } catch (error) {
      console.error('[Header] Error fetching profile config:', error);
    }
    return profileConfigEntry?.value;
  })().finally(() => {
    profileConfigInFlight = null;
  });

  return profileConfigInFlight;
}

export async function fetchCachedTopCategories(strapiUrl: string): Promise<StrapiCategory[]> {
  const now = Date.now();
  if (categoriesEntry && categoriesEntry.expiresAt > now) {
    return categoriesEntry.value;
  }
  if (categoriesInFlight) {
    return categoriesInFlight;
  }

  categoriesInFlight = (async () => {
    try {
      const res = await fetch(
        `${strapiUrl}/api/categories?sort=createdAt:desc&pagination[pageSize]=10`
      );
      if (res.ok) {
        const json = (await res.json()) as CategoriesApiEnvelope;
        const list = json.data || [];
        categoriesEntry = { value: list, expiresAt: Date.now() + CATEGORIES_TTL_MS };
        return list;
      }
    } catch (error) {
      console.error('[Categories] Error fetching top categories:', error);
    }
    return categoriesEntry?.value ?? [];
  })().finally(() => {
    categoriesInFlight = null;
  });

  return categoriesInFlight;
}

export function invalidateCategoriesCache(): void {
  categoriesEntry = null;
}

export async function fetchCommunityStats(
  strapiUrl: string,
  token?: string
): Promise<StrapiCommunityStats | null> {
  if (token) {
    try {
      const res = await fetch(`${strapiUrl}/api/community-stats`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        return (await res.json()) as StrapiCommunityStats;
      }
    } catch (error) {
      console.error('[Stats] Error fetching authenticated community stats:', error);
    }
    return null;
  }

  const now = Date.now();
  if (anonStatsEntry && anonStatsEntry.expiresAt > now) {
    return anonStatsEntry.value;
  }
  if (anonStatsInFlight) {
    return anonStatsInFlight;
  }

  anonStatsInFlight = (async () => {
    try {
      const res = await fetch(`${strapiUrl}/api/community-stats`);
      if (res.ok) {
        const stats = (await res.json()) as StrapiCommunityStats;
        anonStatsEntry = { value: stats, expiresAt: Date.now() + ANON_STATS_TTL_MS };
        return stats;
      }
    } catch (error) {
      console.error('[Stats] Error fetching community stats:', error);
    }
    return anonStatsEntry?.value ?? null;
  })().finally(() => {
    anonStatsInFlight = null;
  });

  return anonStatsInFlight;
}
