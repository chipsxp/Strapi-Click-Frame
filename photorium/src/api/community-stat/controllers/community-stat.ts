import { Context } from 'koa';

interface StateUser {
  id: number;
  documentId?: string;
}

interface CountRelation {
  count?: number;
}

interface RawUserFollowerRow {
  username: string;
  nickname?: string | null;
  followers?: CountRelation;
}

interface RawDonorRow {
  amount: number | string;
  nickname?: string | null;
  user?: {
    username?: string;
    nickname?: string | null;
  } | null;
}

interface RawPhotoRow {
  documentId: string;
  title: string;
  classic_munch_count?: number | null;
  cheddar_munch_count?: number | null;
  support_cheddar_count?: number | null;
  views?: number | null;
  photo_of_month_month?: string | null;
  author?: {
    username?: string;
    nickname?: string | null;
  } | null;
}

interface SanitizedPhotoSummary {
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

interface PhotoOfMonthEntry {
  documentId: string;
  title: string;
  monthly_cheddar: number;
  monthly_chips: number;
  author: {
    username: string;
    nickname?: string;
  } | null;
}

interface MonthReactionRow {
  type?: string;
  photo?: {
    documentId?: string;
  } | null;
}

interface RawDonationAmount {
  amount?: number | string | null;
}

interface PopulatedStatsUser {
  documentId: string;
  classic_munch_given_total?: number | null;
  cheddar_munch_balance?: number | null;
  cheddar_earned_total?: number | null;
  cheddar_spent_total?: number | null;
  support_cheddar_balance?: number | null;
  support_cheddar_spent_total?: number | null;
  photos?: CountRelation;
  followers?: CountRelation;
  following?: CountRelation;
  donations?: RawDonationAmount[] | null;
}

interface CommunityPayload {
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
  top_donors: { nickname: string; amount: number }[];
  top_followed: { nickname: string; followers: number }[];
  top_photos_chips: SanitizedPhotoSummary[];
  top_photos_cheddar: SanitizedPhotoSummary[];
  top_photos_clicks: SanitizedPhotoSummary[];
}

interface SumQueryRow {
  total?: number | string | null;
}

const COMMUNITY_CACHE_TTL_MS = 60_000;
let cachedCommunity: { expiresAt: number; data: CommunityPayload } | null = null;

function sanitizeAuthor(
  author?: { username?: string; nickname?: string | null } | null
): { username: string; nickname?: string } | null {
  if (!author?.username) return null;
  return {
    username: author.username,
    ...(author.nickname ? { nickname: author.nickname } : {}),
  };
}

function sanitizePhoto(photo: RawPhotoRow): SanitizedPhotoSummary {
  return {
    documentId: photo.documentId,
    title: photo.title,
    classic_munch_count: Number(photo.classic_munch_count || 0),
    cheddar_munch_count: Number(photo.cheddar_munch_count || 0),
    support_cheddar_count: Number(photo.support_cheddar_count || 0),
    views: Number(photo.views || 0),
    author: sanitizeAuthor(photo.author),
  };
}

async function buildCommunityPayload(): Promise<CommunityPayload> {
  const now = new Date();
  if (cachedCommunity && cachedCommunity.expiresAt > now.getTime()) {
    return cachedCommunity.data;
  }

  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const monthStartIso = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const [
    topFollowedRaw,
    donationSumRow,
    topDonorsRaw,
    topPhotosByChipsRaw,
    topPhotosByCheddarRaw,
    topPhotosByClicksRaw,
    monthlyChips,
    monthlyOrganicCheddar,
    monthlySupportCheddar,
    monthReactionRows,
    totalUsersCount,
    totalPhotosCount,
    totalReactionsCount,
  ] = await Promise.all([
    strapi.documents('plugin::users-permissions.user').findMany({
      fields: ['username', 'nickname'],
      populate: {
        followers: { count: true },
      },
      limit: 20,
    }) as Promise<RawUserFollowerRow[]>,
    strapi.db
      .connection('donations')
      .where('month', currentMonth)
      .sum({ total: 'amount' })
      .first() as Promise<SumQueryRow | undefined>,
    strapi.db.query('api::donation.donation').findMany({
      where: { month: currentMonth, isAnonymous: false },
      orderBy: { amount: 'desc' },
      limit: 5,
      populate: {
        user: {
          select: ['username', 'nickname'],
        },
      },
    }) as Promise<RawDonorRow[]>,
    strapi.documents('api::photo.photo').findMany({
      fields: ['title', 'classic_munch_count', 'cheddar_munch_count', 'support_cheddar_count', 'views'],
      sort: 'classic_munch_count:desc',
      limit: 5,
      populate: {
        author: {
          fields: ['username', 'nickname'],
        },
      },
    }) as Promise<RawPhotoRow[]>,
    strapi.documents('api::photo.photo').findMany({
      fields: ['title', 'classic_munch_count', 'cheddar_munch_count', 'support_cheddar_count', 'views'],
      sort: 'cheddar_munch_count:desc',
      limit: 5,
      populate: {
        author: {
          fields: ['username', 'nickname'],
        },
      },
    }) as Promise<RawPhotoRow[]>,
    strapi.documents('api::photo.photo').findMany({
      fields: ['title', 'classic_munch_count', 'cheddar_munch_count', 'support_cheddar_count', 'views'],
      sort: 'views:desc',
      limit: 5,
      populate: {
        author: {
          fields: ['username', 'nickname'],
        },
      },
    }) as Promise<RawPhotoRow[]>,
    strapi.db.query('api::reaction.reaction').count({
      where: {
        type: 'classic',
        createdAt: { $gte: monthStartIso },
      },
    }),
    strapi.db.query('api::reaction.reaction').count({
      where: {
        type: 'cheddar',
        source: 'organic',
        createdAt: { $gte: monthStartIso },
      },
    }),
    strapi.db.query('api::reaction.reaction').count({
      where: {
        type: 'cheddar',
        source: 'support',
        createdAt: { $gte: monthStartIso },
      },
    }),
    strapi.db.query('api::reaction.reaction').findMany({
      where: { createdAt: { $gte: monthStartIso } },
      select: ['type'],
      populate: { photo: { select: ['documentId'] } },
    }) as Promise<MonthReactionRow[]>,
    strapi.db.query('plugin::users-permissions.user').count(),
    strapi.db.query('api::photo.photo').count({
      where: { publishedAt: { $notNull: true } },
    }),
    strapi.db.query('api::reaction.reaction').count(),
  ]);

  // Photo of the Month: rank this month's photos by cheddar (organic + support,
  // counted identically), tie-broken by chips. A photo can only win once, so
  // photos already flagged with a winning month are excluded.
  const perPhoto = new Map<string, { cheddar: number; chips: number }>();
  for (const row of monthReactionRows) {
    const docId = row.photo?.documentId;
    if (!docId) continue;
    const entry = perPhoto.get(docId) ?? { cheddar: 0, chips: 0 };
    if (row.type === 'cheddar') entry.cheddar += 1;
    else if (row.type === 'classic') entry.chips += 1;
    perPhoto.set(docId, entry);
  }

  const rankedIds = [...perPhoto.entries()]
    .filter(([, stats]) => stats.cheddar > 0)
    .sort((a, b) => b[1].cheddar - a[1].cheddar || b[1].chips - a[1].chips)
    .map(([docId]) => docId)
    .slice(0, 10);

  let photoOfMonthLeaders: PhotoOfMonthEntry[] = [];
  if (rankedIds.length > 0) {
    const candidatePhotos = (await strapi.documents('api::photo.photo').findMany({
      filters: {
        documentId: { $in: rankedIds },
        photo_of_month_month: { $null: true },
      },
      fields: ['title'],
      populate: {
        author: {
          fields: ['username', 'nickname'],
        },
      },
    })) as RawPhotoRow[];

    const byDocumentId = new Map(candidatePhotos.map((p) => [p.documentId, p]));

    photoOfMonthLeaders = rankedIds
      .map((docId) => {
        const photo = byDocumentId.get(docId);
        const stats = perPhoto.get(docId);
        if (!photo || !stats) return null;
        return {
          documentId: photo.documentId,
          title: photo.title,
          monthly_cheddar: stats.cheddar,
          monthly_chips: stats.chips,
          author: sanitizeAuthor(photo.author),
        };
      })
      .filter((entry): entry is PhotoOfMonthEntry => entry !== null)
      .slice(0, 5);
  }

  const data: CommunityPayload = {
    total_users: totalUsersCount,
    total_photos: totalPhotosCount,
    total_munching: totalReactionsCount,
    monthly_total_donation: Number(donationSumRow?.total || 0),
    monthly_chips: monthlyChips,
    monthly_cheddar: monthlyOrganicCheddar + monthlySupportCheddar,
    monthly_organic_cheddar: monthlyOrganicCheddar,
    monthly_support_cheddar: monthlySupportCheddar,
    photo_of_month: photoOfMonthLeaders[0] ?? null,
    photo_of_month_leaders: photoOfMonthLeaders,
    top_donors: topDonorsRaw.map((d) => ({
      nickname: d.nickname || d.user?.nickname || d.user?.username || 'Anonymous',
      amount: Number(d.amount || 0),
    })),
    top_followed: topFollowedRaw
      .map((u) => ({
        nickname: u.nickname || u.username,
        followers: u.followers?.count || 0,
      }))
      .sort((a, b) => b.followers - a.followers)
      .slice(0, 5),
    top_photos_chips: topPhotosByChipsRaw.map(sanitizePhoto),
    top_photos_cheddar: topPhotosByCheddarRaw.map(sanitizePhoto),
    top_photos_clicks: topPhotosByClicksRaw.map(sanitizePhoto),
  };

  cachedCommunity = {
    expiresAt: Date.now() + COMMUNITY_CACHE_TTL_MS,
    data,
  };

  return data;
}

export default {
  async getStats(ctx: Context) {
    try {
      const community = await buildCommunityPayload();

      let userStats: {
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
      } | null = null;

      const stateUser = ctx.state.user as StateUser | undefined;
      if (stateUser) {
        let docId = stateUser.documentId;
        if (!docId) {
          const found = (await strapi.db.query('plugin::users-permissions.user').findOne({
            where: { id: stateUser.id },
            select: ['documentId'],
          })) as { documentId?: string } | null;
          docId = found?.documentId;
        }

        if (docId) {
          const user = (await strapi.documents('plugin::users-permissions.user').findOne({
            documentId: docId,
            populate: {
              donations: {
                fields: ['amount'],
              },
              photos: { count: true },
              followers: { count: true },
              following: { count: true },
            },
          })) as PopulatedStatsUser | null;

          if (user) {
            const totalDonated = Array.isArray(user.donations)
              ? user.donations.reduce((sum, d) => sum + Number(d.amount || 0), 0)
              : 0;
            userStats = {
              classic_munch_given_total: user.classic_munch_given_total || 0,
              cheddar_munch_balance: user.cheddar_munch_balance || 0,
              cheddar_earned_total: user.cheddar_earned_total || 0,
              cheddar_spent_total: user.cheddar_spent_total || 0,
              support_cheddar_balance: user.support_cheddar_balance || 0,
              support_cheddar_spent_total: user.support_cheddar_spent_total || 0,
              total_photos_fried: user.photos?.count ?? 0,
              total_followers: user.followers?.count ?? 0,
              total_following: user.following?.count ?? 0,
              total_donations_given: totalDonated,
            };
          }
        }
      }

      return ctx.send({
        community,
        user: userStats,
      });
    } catch (err) {
      strapi.log.error('Error fetching community stats:', err);
      return ctx.internalServerError('Error fetching community stats.');
    }
  },
};
