import { Context } from 'koa';

interface PhotoViewsRow {
  views?: number | null;
}

export default {
  async incrementView(ctx: Context) {
    try {
      const { id } = ctx.params as { id?: string };

      if (!id) {
        return ctx.badRequest('Photo ID is required.');
      }

      const views = await strapi.db.transaction(async ({ trx }) => {
        const updatedRows = await trx('photos')
          .where('document_id', id)
          .update({
            views: trx.raw('COALESCE(??, 0) + 1', ['views']),
          });

        if (!updatedRows) {
          return null;
        }

        const row = (await trx('photos')
          .select('views')
          .where('document_id', id)
          .first()) as PhotoViewsRow | undefined;

        return Number(row?.views || 0);
      });

      if (views === null) {
        return ctx.notFound('Photo not found.');
      }

      return ctx.send({ message: 'Success', views });
    } catch (err) {
      strapi.log.error('Error incrementing view:', err);
      return ctx.internalServerError('Error incrementing view.');
    }
  },
};
