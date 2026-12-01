import { errors } from '@strapi/utils';

const { ApplicationError, ForbiddenError } = errors;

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

interface PhotoAuthorSummary {
  id: number;
  documentId: string;
}

interface PhotoDoc {
  id: number;
  documentId: string;
  author?: PhotoAuthorSummary | null;
}

interface UserDoc {
  id: number;
  documentId: string;
}

interface ReactionCreateEvent {
  params: {
    data: {
      photo?: RelationInput;
      user?: RelationInput;
      type?: string;
    };
  };
  state: {
    user?: UserDoc;
    photo?: PhotoDoc;
  };
}

interface ReactionAfterCreateEvent {
  result: {
    type?: string;
  };
  state: {
    user?: UserDoc;
    photo?: PhotoDoc;
  };
}

interface ReactionAfterDeleteEvent {
  result?: {
    type?: string;
    photo?: {
      documentId?: string;
    } | null;
    user?: {
      documentId?: string;
    } | null;
  } | null;
}

function extractId(val: RelationInput): string | number | null {
  if (!val) return null;
  if (typeof val === 'string' || typeof val === 'number') return val;
  if (Array.isArray(val.connect) && val.connect.length > 0) {
    const first = val.connect[0];
    if (typeof first === 'string' || typeof first === 'number') return first;
    return first.documentId || first.id || null;
  }
  if (Array.isArray(val.set) && val.set.length > 0) {
    const first = val.set[0];
    if (typeof first === 'string' || typeof first === 'number') return first;
    return first.documentId || first.id || null;
  }
  if (val.documentId) return val.documentId;
  if (val.id !== undefined) return val.id;
  return null;
}

async function findPhotoWithAuthor(extractedId: string | number): Promise<PhotoDoc | null> {
  const isNumeric = typeof extractedId === 'number' || !Number.isNaN(Number(extractedId));
  if (isNumeric) {
    return (await strapi.db.query('api::photo.photo').findOne({
      where: { id: Number(extractedId) },
      populate: { author: true },
    })) as PhotoDoc | null;
  }
  return (await strapi.documents('api::photo.photo').findOne({
    documentId: String(extractedId),
    populate: { author: true },
  })) as PhotoDoc | null;
}

async function findUserDoc(extractedId: string | number): Promise<UserDoc | null> {
  const isNumeric = typeof extractedId === 'number' || !Number.isNaN(Number(extractedId));
  if (isNumeric) {
    return (await strapi.db.query('plugin::users-permissions.user').findOne({
      where: { id: Number(extractedId) },
    })) as UserDoc | null;
  }
  return (await strapi.documents('plugin::users-permissions.user').findOne({
    documentId: String(extractedId),
  })) as UserDoc | null;
}

export default {
  async beforeCreate(event: ReactionCreateEvent) {
    const { data } = event.params;
    const { photo: rawPhoto, user: rawUser, type } = data;

    const photoId = extractId(rawPhoto);
    const userId = extractId(rawUser);

    if (!photoId || !userId) {
      throw new ApplicationError('Photo and User are required for a reaction');
    }

    if (type !== 'classic' && type !== 'cheddar') {
      throw new ApplicationError('Reaction type must be classic or cheddar');
    }

    await strapi.db.transaction(async ({ trx }) => {
      const photo = await findPhotoWithAuthor(photoId);
      if (!photo) {
        throw new ApplicationError('Photo not found');
      }

      const user = await findUserDoc(userId);
      if (!user) {
        throw new ApplicationError('User not found');
      }

      if (
        photo.author?.id === user.id ||
        (photo.author?.documentId && photo.author.documentId === user.documentId)
      ) {
        throw new ForbiddenError(
          'You cannot munch your own art! It must be from fellow artists.'
        );
      }

      const isSqlite = strapi.db.dialect.client === 'sqlite';

      if (type === 'classic') {
        const now = new Date();
        const todayStartUtc = new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
        );
        const nowBound = isSqlite ? now.getTime() : now.toISOString();
        const todayStartBound = isSqlite
          ? todayStartUtc.getTime()
          : todayStartUtc.toISOString();

        // Atomic conditional claim: prevents TOCTOU daily Classic double-spend
        // and atomically awards +1 Cheddar every 5th Classic given.
        const claimed = await trx('up_users')
          .where('id', user.id)
          .andWhere((qb) => {
            qb.whereNull('last_classic_munch_at').orWhere(
              'last_classic_munch_at',
              '<',
              todayStartBound
            );
          })
          .update({
            last_classic_munch_at: nowBound,
            classic_munch_given_total: trx.raw(
              'COALESCE(??, 0) + 1',
              ['classic_munch_given_total']
            ),
            cheddar_munch_balance: trx.raw(
              'COALESCE(??, 0) + CASE WHEN ((COALESCE(??, 0) + 1) % 5) = 0 THEN 1 ELSE 0 END',
              ['cheddar_munch_balance', 'classic_munch_given_total']
            ),
          });

        if (!claimed) {
          throw new ForbiddenError(
            "Everyone gets one classic chip per day. Use yours quickly, as chips don't accumulate!"
          );
        }
      } else {
        // Atomic conditional debit: balance can never go negative under concurrency.
        const debited = await trx('up_users')
          .where('id', user.id)
          .andWhereRaw('COALESCE(??, 0) >= 1', ['cheddar_munch_balance'])
          .update({
            cheddar_munch_balance: trx.raw('COALESCE(??, 0) - 1', ['cheddar_munch_balance']),
          });

        if (!debited) {
          throw new ForbiddenError(
            'You do not have any Cheddar chips to place your fave. Give 5 Classics to others to earn one!'
          );
        }
      }

      event.state.user = user;
      event.state.photo = photo;
    });
  },

  async afterCreate(event: ReactionAfterCreateEvent) {
    const { result, state } = event;
    const { photo } = state;
    const { type } = result;

    if (!photo || (type !== 'classic' && type !== 'cheddar')) return;

    const countColumn = type === 'classic' ? 'classic_munch_count' : 'cheddar_munch_count';

    await strapi.db.transaction(async ({ trx }) => {
      await trx('photos')
        .where('document_id', photo.documentId)
        .update({
          [countColumn]: trx.raw('COALESCE(??, 0) + 1', [countColumn]),
        });
    });
  },

  async afterDelete(event: ReactionAfterDeleteEvent) {
    const { result } = event;
    if (!result) return;

    const { photo, user, type } = result;
    if (type !== 'classic' && type !== 'cheddar') return;

    const countColumn = type === 'classic' ? 'classic_munch_count' : 'cheddar_munch_count';

    await strapi.db.transaction(async ({ trx }) => {
      if (photo?.documentId) {
        await trx('photos')
          .where('document_id', photo.documentId)
          .update({
            [countColumn]: trx.raw(
              'CASE WHEN COALESCE(??, 0) > 0 THEN COALESCE(??, 0) - 1 ELSE 0 END',
              [countColumn, countColumn]
            ),
          });
      }

      if (type === 'cheddar' && user?.documentId) {
        await trx('up_users')
          .where('document_id', user.documentId)
          .update({
            cheddar_munch_balance: trx.raw('COALESCE(??, 0) + 1', ['cheddar_munch_balance']),
          });
      }
    });
  },
};
