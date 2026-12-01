import { errors } from '@strapi/utils';

const { ApplicationError, ValidationError } = errors;

interface RelationConnectItem {
  id?: number | string;
  documentId?: string;
}

type RelationInput =
  | string
  | number
  | {
      id?: number | string;
      documentId?: string;
      connect?: Array<RelationConnectItem | string | number>;
      set?: Array<RelationConnectItem | string | number>;
    }
  | null
  | undefined;

interface CommentBeforeCreateEvent {
  params: {
    data: {
      parent?: RelationInput;
      photo?: RelationInput;
    };
  };
}

interface CommentAfterCreateEvent {
  result?: {
    documentId?: string;
  } | null;
}

interface CommentWithRelations {
  id: number;
  documentId: string;
  reply?: { id: number } | null;
  parent?: { id: number } | null;
}

interface PopulatedCreatedComment {
  documentId: string;
  author?: {
    documentId?: string;
  } | null;
  photo?: {
    documentId?: string;
    author?: {
      documentId?: string;
    } | null;
  } | null;
  parent?: {
    documentId?: string;
    author?: {
      documentId?: string;
    } | null;
  } | null;
}

function extractRelationId(val: RelationInput): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return String(val);
  if (Array.isArray(val.connect) && val.connect.length > 0) {
    const first = val.connect[0];
    if (typeof first === 'string' || typeof first === 'number') return String(first);
    return first.documentId || (first.id !== undefined ? String(first.id) : undefined);
  }
  if (Array.isArray(val.set) && val.set.length > 0) {
    const first = val.set[0];
    if (typeof first === 'string' || typeof first === 'number') return String(first);
    return first.documentId || (first.id !== undefined ? String(first.id) : undefined);
  }
  return val.documentId || (val.id !== undefined ? String(val.id) : undefined);
}

export default {
  async beforeCreate(event: CommentBeforeCreateEvent) {
    const photoRef = extractRelationId(event.params.data.photo);
    if (!photoRef) {
      throw new ValidationError('Target photo is required for a comment.');
    }

    const isNumericPhoto = /^\d+$/.test(photoRef);
    const targetPhoto = isNumericPhoto
      ? await strapi.db.query('api::photo.photo').findOne({ where: { id: Number(photoRef) } })
      : await strapi.documents('api::photo.photo').findOne({ documentId: photoRef });

    if (!targetPhoto) {
      throw new ValidationError('Target photo does not exist.');
    }

    const parentDocId = extractRelationId(event.params.data.parent);
    if (parentDocId) {
      const parentComment = (await strapi.documents('api::comment.comment').findOne({
        documentId: parentDocId,
        populate: {
          reply: true,
          parent: true,
        },
      })) as CommentWithRelations | null;

      if (!parentComment) {
        throw new ValidationError('Parent comment does not exist.');
      }

      if (parentComment.reply) {
        throw new ApplicationError('This comment already has a reply. Maximum 1 reply allowed.');
      }

      if (parentComment.parent) {
        throw new ApplicationError('Cannot reply to a reply. Maximum depth is 2.');
      }
    }
  },

  async afterCreate(event: CommentAfterCreateEvent) {
    const commentDocId = event.result?.documentId;
    if (!commentDocId) return;

    try {
      const newComment = (await strapi.documents('api::comment.comment').findOne({
        documentId: commentDocId,
        populate: {
          author: true,
          photo: { populate: { author: true } },
          parent: { populate: { author: true } },
        },
      })) as PopulatedCreatedComment | null;

      const senderId = newComment?.author?.documentId;
      if (!newComment || !senderId) return;

      let recipientId: string | undefined;
      let notificationType: 'comment_on_photo' | 'reply_to_comment' | undefined;
      const photoId = newComment.photo?.documentId;

      if (newComment.parent) {
        notificationType = 'reply_to_comment';
        recipientId = newComment.parent.author?.documentId;
      } else if (newComment.photo) {
        notificationType = 'comment_on_photo';
        recipientId = newComment.photo.author?.documentId;
      }

      if (recipientId && recipientId !== senderId && notificationType) {
        await strapi.db.query('api::notification.notification').create({
          data: {
            type: notificationType,
            is_read: false,
            recipient: (
              await strapi.db
                .query('plugin::users-permissions.user')
                .findOne({ where: { documentId: recipientId }, select: ['id'] })
            )?.id,
            sender: (
              await strapi.db
                .query('plugin::users-permissions.user')
                .findOne({ where: { documentId: senderId }, select: ['id'] })
            )?.id,
            photo: photoId
              ? (
                  await strapi.db
                    .query('api::photo.photo')
                    .findOne({ where: { documentId: photoId }, select: ['id'] })
                )?.id
              : undefined,
            comment: (
              await strapi.db
                .query('api::comment.comment')
                .findOne({ where: { documentId: commentDocId }, select: ['id'] })
            )?.id,
          },
        });
      }
    } catch (err) {
      strapi.log.error('Error creating notification for comment:', err);
    }
  },
};
