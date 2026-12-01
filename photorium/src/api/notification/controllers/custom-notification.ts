import { Context } from 'koa';

interface StateUser {
  id: number;
  documentId: string;
}

interface RawNotificationRow {
  documentId: string;
  type: 'comment_on_photo' | 'reply_to_comment';
  is_read: boolean;
  createdAt: string;
  recipient?: {
    id: number;
    documentId: string;
  } | null;
  sender?: {
    username?: string;
    nickname?: string | null;
    avatar?: {
      url?: string;
    } | null;
  } | null;
  photo?: {
    documentId?: string;
    title?: string;
  } | null;
}

const NOTIFICATION_UID = 'api::notification.notification' as const;

export default {
  /**
   * GET /api/notifications/mine
   * Returns unread notifications addressed ONLY to the authenticated caller,
   * with sender/photo fields strictly allow-listed (no emails or private fields).
   */
  async mine(ctx: Context) {
    const user = ctx.state.user as StateUser | undefined;
    if (!user) {
      return ctx.unauthorized('You must be logged in.');
    }

    const rows = (await strapi.db.query(NOTIFICATION_UID).findMany({
      where: {
        recipient: { id: user.id },
        is_read: false,
      },
      orderBy: { createdAt: 'desc' },
      limit: 15,
      populate: {
        sender: {
          select: ['username', 'nickname'],
          populate: {
            avatar: {
              select: ['url'],
            },
          },
        },
        photo: {
          select: ['documentId', 'title'],
        },
      },
    })) as RawNotificationRow[];

    const sanitized = rows.map((row) => ({
      documentId: row.documentId,
      type: row.type,
      createdAt: row.createdAt,
      sender: row.sender?.username
        ? {
            username: row.sender.username,
            ...(row.sender.nickname ? { nickname: row.sender.nickname } : {}),
            avatarUrl: row.sender.avatar?.url || null,
          }
        : null,
      photo: row.photo?.documentId
        ? {
            documentId: row.photo.documentId,
            title: row.photo.title || 'Untitled Photo',
          }
        : null,
    }));

    return ctx.send({ data: sanitized });
  },

  /**
   * POST /api/notifications/:documentId/read
   * Marks a single notification read ONLY if owned by the authenticated caller.
   */
  async markRead(ctx: Context) {
    const user = ctx.state.user as StateUser | undefined;
    if (!user) {
      return ctx.unauthorized('You must be logged in.');
    }

    const { documentId } = ctx.params as { documentId?: string };
    if (!documentId) {
      return ctx.badRequest('Notification documentId is required.');
    }

    const existing = (await strapi.db.query(NOTIFICATION_UID).findOne({
      where: { documentId },
      populate: {
        recipient: {
          select: ['id', 'documentId'],
        },
      },
    })) as RawNotificationRow | null;

    if (!existing) {
      return ctx.notFound('Notification not found.');
    }

    if (existing.recipient?.id !== user.id) {
      return ctx.forbidden('You can only mark your own notifications as read.');
    }

    await strapi.db.query(NOTIFICATION_UID).updateMany({
      where: { documentId },
      data: { is_read: true },
    });

    return ctx.send({ success: true });
  },
};
