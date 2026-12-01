/**
 *  category controller
 */

import { factories } from '@strapi/strapi';
import { Context } from 'koa';

interface StateUser {
  id: number;
  documentId: string;
  role?: {
    type?: string;
  };
}

interface UserWithRole {
  id: number;
  role?: {
    type?: string;
  } | null;
}

interface CategoryDoc {
  id: number;
  documentId: string;
}

interface MergeRequestBody {
  data?: {
    targetDocumentId?: string;
  };
}

export default factories.createCoreController('api::category.category', ({ strapi }) => ({
  /**
   * Merges one category into another (Editor/Admin only).
   * Preserves all non-source category memberships on affected photos via
   * relation connect/disconnect inside an atomic DB transaction.
   */
  async merge(ctx: Context) {
    const { documentId } = ctx.params as { documentId?: string };
    const body = (ctx.request.body as MergeRequestBody | undefined) ?? {};
    const targetDocumentId = body.data?.targetDocumentId;
    const user = ctx.state.user as StateUser | undefined;

    if (!user) {
      return ctx.unauthorized();
    }

    let roleType = user.role?.type;
    if (!roleType) {
      const userRecord = (await strapi.db.query('plugin::users-permissions.user').findOne({
        where: { id: user.id },
        populate: { role: true },
      })) as UserWithRole | null;
      roleType = userRecord?.role?.type;
    }

    if (roleType !== 'editor' && roleType !== 'admin') {
      return ctx.forbidden('Only Editors or Admins can merge categories');
    }

    if (!documentId || !targetDocumentId) {
      return ctx.badRequest('Source and target document IDs are required');
    }

    if (documentId === targetDocumentId) {
      return ctx.badRequest('Source and target categories must be different');
    }

    const result = await strapi.db.transaction(async () => {
      const sourceCategory = (await strapi.documents('api::category.category').findOne({
        documentId,
      })) as CategoryDoc | null;

      if (!sourceCategory) {
        return { error: 'source_not_found' as const };
      }

      const targetCategory = (await strapi.documents('api::category.category').findOne({
        documentId: targetDocumentId,
      })) as CategoryDoc | null;

      if (!targetCategory) {
        return { error: 'target_not_found' as const };
      }

      const photosToMove = await strapi.documents('api::photo.photo').findMany({
        filters: {
          categories: {
            documentId,
          },
        },
      });

      for (const photo of photosToMove) {
        await strapi.documents('api::photo.photo').update({
          documentId: photo.documentId,
          data: {
            categories: {
              disconnect: [sourceCategory.documentId],
              connect: [targetCategory.documentId],
            },
          },
        });
      }

      await strapi.documents('api::category.category').delete({
        documentId: sourceCategory.documentId,
      });

      return { error: null, movedCount: photosToMove.length };
    });

    if (result.error === 'source_not_found') {
      return ctx.notFound('Source category not found');
    }

    if (result.error === 'target_not_found') {
      return ctx.notFound('Target category not found');
    }

    return { data: { success: true, movedCount: result.movedCount } };
  },
}));
