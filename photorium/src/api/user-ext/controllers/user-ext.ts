import { Context } from 'koa';

interface AuthenticatedUser {
  id: number;
  documentId: string;
}

interface UpdateMeBody {
  bio?: string;
  nickname?: string;
  username?: string;
  real_name?: string;
  avatar?: number | null;
  preferred_sort?: string;
}

interface UpdateMeData {
  bio?: string;
  nickname?: string;
  username?: string;
  real_name?: string;
  avatar?: number | null;
  preferred_sort?: PhotoSortOption;
}

interface ToggleFollowBody {
  targetUserDocumentId?: string;
}

const ALLOWED_SORT_OPTIONS = [
  'newest',
  'oldest',
  'most_chips',
  'most_cheddar',
  'most_views',
  'title_asc',
] as const;

type PhotoSortOption = (typeof ALLOWED_SORT_OPTIONS)[number];

function isPhotoSortOption(value: string): value is PhotoSortOption {
  return (ALLOWED_SORT_OPTIONS as readonly string[]).includes(value);
}

const USER_UID = 'plugin::users-permissions.user';

export default {
  /**
   * PUT /api/user-ext/me
   * Updates ONLY the authenticated caller, and ONLY whitelisted profile fields.
   * Economy counters, role, email, blocked and confirmed are never writable here.
   */
  async updateMe(ctx: Context) {
    const user = ctx.state.user as AuthenticatedUser | undefined;
    if (!user) {
      return ctx.unauthorized('You must be logged in.');
    }

    const body = (ctx.request.body as UpdateMeBody | undefined) ?? {};
    const data: UpdateMeData = {};

    if (typeof body.bio === 'string') data.bio = body.bio;
    if (typeof body.nickname === 'string') data.nickname = body.nickname;
    if (typeof body.username === 'string') data.username = body.username;
    if (typeof body.real_name === 'string') data.real_name = body.real_name;
    if (typeof body.avatar === 'number' || body.avatar === null) data.avatar = body.avatar;
    if (typeof body.preferred_sort === 'string' && isPhotoSortOption(body.preferred_sort)) {
      data.preferred_sort = body.preferred_sort;
    }

    const updated = await strapi.documents(USER_UID).update({
      documentId: user.documentId,
      data,
    });

    return ctx.send({ data: { documentId: updated.documentId } });
  },

  /**
   * POST /api/user-ext/toggle-follow
   * Adds or removes ONE follow edge for the authenticated caller.
   * Uses relation connect/disconnect, so concurrent toggles never overwrite
   * each other's list.
   */
  async toggleFollow(ctx: Context) {
    const user = ctx.state.user as AuthenticatedUser | undefined;
    if (!user) {
      return ctx.unauthorized('You must be logged in.');
    }

    const body = (ctx.request.body as ToggleFollowBody | undefined) ?? {};
    const targetDocumentId = body.targetUserDocumentId;

    if (!targetDocumentId) {
      return ctx.badRequest('targetUserDocumentId is required.');
    }

    if (targetDocumentId === user.documentId) {
      return ctx.badRequest('You cannot follow yourself.');
    }

    const target = await strapi.documents(USER_UID).findOne({
      documentId: targetDocumentId,
    });

    if (!target) {
      return ctx.notFound('Target artist not found.');
    }

    const alreadyFollowing =
      (await strapi.documents(USER_UID).count({
        filters: {
          documentId: user.documentId,
          following: { documentId: targetDocumentId },
        },
      })) > 0;

    await strapi.documents(USER_UID).update({
      documentId: user.documentId,
      data: {
        following: alreadyFollowing
          ? { disconnect: [targetDocumentId] }
          : { connect: [targetDocumentId] },
      },
    });

    return ctx.send({ success: true, isFollowing: !alreadyFollowing });
  },

  /**
   * GET /api/user-ext/public-profile/:username
   * Public, read-only artist card. Returns an explicit allow-list of fields,
   * so private fields (email, real_name, special_date) can never leak here.
   */
  async publicProfile(ctx: Context) {
    const { username } = ctx.params as { username?: string };

    if (!username) {
      return ctx.badRequest('Username is required.');
    }

    const artist = await strapi.documents(USER_UID).findFirst({
      filters: { username },
      populate: ['avatar'],
    });

    if (!artist) {
      return ctx.notFound('Artist not found.');
    }

    const [followersCount, followingCount, photosCount] = await Promise.all([
      strapi.documents(USER_UID).count({
        filters: { following: { documentId: artist.documentId } },
      }),
      strapi.documents(USER_UID).count({
        filters: { followers: { documentId: artist.documentId } },
      }),
      strapi.documents('api::photo.photo').count({
        filters: { author: { documentId: artist.documentId } },
        status: 'published',
      }),
    ]);

    return ctx.send({
      data: {
        documentId: artist.documentId,
        username: artist.username,
        nickname: artist.nickname,
        bio: artist.bio,
        avatar: artist.avatar,
        followersCount,
        followingCount,
        photosCount,
      },
    });
  },

  /**
   * GET /api/user-ext/check-confirmation-token?token=...
   * Strictly read-only check so /confirm can suppress the button once a one-time
   * confirmation token has already been consumed, without mutating on GET.
   */
  async checkConfirmationToken(ctx: Context) {
    const query = ctx.query as { token?: string };
    const token = typeof query?.token === 'string' ? query.token.trim() : '';

    if (!token || !/^[a-f0-9]{20,128}$/i.test(token)) {
      return ctx.send({ valid: false });
    }

    const matchCount = await strapi.db.query(USER_UID).count({
      where: {
        confirmationToken: token,
        confirmed: false,
      },
    });

    return ctx.send({ valid: matchCount > 0 });
  },
};
