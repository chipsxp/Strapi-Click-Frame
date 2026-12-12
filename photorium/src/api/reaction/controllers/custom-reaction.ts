import { Context } from 'koa';

interface StateUser {
  id: number;
  documentId: string;
}

interface StrapiUserStats {
  id: number;
  documentId: string;
  classic_munch_given_total?: number | null;
  cheddar_munch_balance?: number | null;
  cheddar_earned_total?: number | null;
  cheddar_spent_total?: number | null;
  support_cheddar_balance?: number | null;
  support_cheddar_spent_total?: number | null;
  last_classic_munch_at?: string | null;
}

interface StrapiPhotoStats {
  id: number;
  documentId: string;
  classic_munch_count?: number | null;
  cheddar_munch_count?: number | null;
  support_cheddar_count?: number | null;
}

interface GiveRequestPayload {
  photoId?: string;
  type?: string;
}

interface GiveRequestBody extends GiveRequestPayload {
  data?: GiveRequestPayload;
}

interface StrapiDomainError extends Error {
  status?: number;
}

export default {
  async give(ctx: Context) {
    try {
      const user = ctx.state.user as StateUser | undefined;
      if (!user) {
        return ctx.unauthorized('You must be logged in.');
      }

      const body = (ctx.request.body as GiveRequestBody | undefined) ?? {};
      const payload: GiveRequestPayload = body.data ?? body;
      const { photoId, type } = payload;

      if (!photoId || !type) {
        return ctx.badRequest('photoId and type are required.');
      }

      if (type !== 'classic' && type !== 'cheddar') {
        return ctx.badRequest('type must be classic or cheddar.');
      }

      const outcome = await strapi.db.transaction(async () => {
        const fullUser = (await strapi.documents('plugin::users-permissions.user').findOne({
          documentId: user.documentId,
        })) as StrapiUserStats | null;

        if (!fullUser) {
          return null;
        }

        await strapi.documents('api::reaction.reaction').create({
          data: {
            user: fullUser.documentId,
            photo: photoId,
            type,
          },
          status: 'published',
        });

        const updatedUser = (await strapi.documents('plugin::users-permissions.user').findOne({
          documentId: fullUser.documentId,
        })) as StrapiUserStats | null;

        const updatedPhoto = (await strapi.documents('api::photo.photo').findOne({
          documentId: photoId,
        })) as StrapiPhotoStats | null;

        return { updatedUser, updatedPhoto };
      });

      if (!outcome) {
        return ctx.notFound('User not found.');
      }

      return ctx.send({
        message: 'Success',
        type,
        user: {
          classic_munch_given_total: outcome.updatedUser?.classic_munch_given_total || 0,
          cheddar_munch_balance: outcome.updatedUser?.cheddar_munch_balance || 0,
          cheddar_earned_total: outcome.updatedUser?.cheddar_earned_total || 0,
          cheddar_spent_total: outcome.updatedUser?.cheddar_spent_total || 0,
          support_cheddar_balance: outcome.updatedUser?.support_cheddar_balance || 0,
          support_cheddar_spent_total: outcome.updatedUser?.support_cheddar_spent_total || 0,
          last_classic_munch_at: outcome.updatedUser?.last_classic_munch_at || null,
        },
        photo: {
          classic_munch_count: outcome.updatedPhoto?.classic_munch_count || 0,
          cheddar_munch_count: outcome.updatedPhoto?.cheddar_munch_count || 0,
          support_cheddar_count: outcome.updatedPhoto?.support_cheddar_count || 0,
        },
      });
    } catch (err) {
      const domainErr = err as StrapiDomainError;
      if (
        domainErr?.name === 'ApplicationError' ||
        domainErr?.name === 'ForbiddenError' ||
        domainErr?.status === 403
      ) {
        return ctx.badRequest(domainErr.message);
      }
      strapi.log.error('Error giving chip:', err);
      return ctx.internalServerError('Internal server error.');
    }
  },
};
