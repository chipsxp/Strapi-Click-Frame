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

type ReactionSource = 'organic' | 'support';

interface ReactionCreateEvent {
  params: {
    data: {
      photo?: RelationInput;
      user?: RelationInput;
      type?: string;
      source?: ReactionSource;
    };
  };
  state: {
    user?: UserDoc;
    photo?: PhotoDoc;
    source?: ReactionSource;
  };
}

interface ReactionAfterCreateEvent {
  result: {
    type?: string;
    source?: string;
  };
  state: {
    user?: UserDoc;
    photo?: PhotoDoc;
  };
}

interface ReactionAfterDeleteEvent {
  result?: {
    type?: string;
    source?: string | null;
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
            // Organic Cheddar hold is capped at 1 (no unbounded hoarding).
            cheddar_munch_balance: trx.raw(
              'CASE WHEN COALESCE(??, 0) >= 1 THEN COALESCE(??, 0) ELSE COALESCE(??, 0) + CASE WHEN ((COALESCE(??, 0) + 1) % 5) = 0 THEN 1 ELSE 0 END END',
              [
                'cheddar_munch_balance',
                'cheddar_munch_balance',
                'cheddar_munch_balance',
                'classic_munch_given_total',
              ]
            ),
            // Lifetime "Cheddar Earned" tracks every 5th Classic milestone.
            cheddar_earned_total: trx.raw(
              'COALESCE(??, 0) + CASE WHEN ((COALESCE(??, 0) + 1) % 5) = 0 THEN 1 ELSE 0 END',
              ['cheddar_earned_total', 'classic_munch_given_total']
            ),
          });

        if (!claimed) {
          throw new ForbiddenError(
            "Everyone gets one classic chip per day. Use yours quickly, as chips don't accumulate!"
          );
        }
      } else {
        // Give Cheddar: spend free/organic Cheddar first, then purchased Support
        // Cheddar. Both are tagged with a `source` so the Hub can tally organic
        // vs support, but they count identically toward a photo.
        let source: ReactionSource | null = null;

        const organicDebited = await trx('up_users')
          .where('id', user.id)
          .andWhereRaw('COALESCE(??, 0) >= 1', ['cheddar_munch_balance'])
          .update({
            cheddar_munch_balance: trx.raw('COALESCE(??, 0) - 1', ['cheddar_munch_balance']),
            cheddar_spent_total: trx.raw('COALESCE(??, 0) + 1', ['cheddar_spent_total']),
          });

        if (organicDebited) {
          source = 'organic';
        } else {
          const supportDebited = await trx('up_users')
            .where('id', user.id)
            .andWhereRaw('COALESCE(??, 0) >= 1', ['support_cheddar_balance'])
            .update({
              support_cheddar_balance: trx.raw('COALESCE(??, 0) - 1', ['support_cheddar_balance']),
              support_cheddar_spent_total: trx.raw('COALESCE(??, 0) + 1', [
                'support_cheddar_spent_total',
              ]),
            });

          if (supportDebited) {
            source = 'support';
          }
        }

        if (!source) {
          throw new ForbiddenError(
            'You do not have any Cheddar to place a fave. Give 5 Classics to earn one, or buy Support Cheddar to boost your favorite artist!'
          );
        }

        data.source = source;
        event.state.source = source;
      }

      event.state.user = user;
      event.state.photo = photo;
    });
  },

  async afterCreate(event: ReactionAfterCreateEvent) {
    const { result, state } = event;
    const { photo } = state;
    const { type, source } = result;

    if (!photo || (type !== 'classic' && type !== 'cheddar')) return;

    await strapi.db.transaction(async ({ trx }) => {
      if (type === 'classic') {
        await trx('photos')
          .where('document_id', photo.documentId)
          .update({
            classic_munch_count: trx.raw('COALESCE(??, 0) + 1', ['classic_munch_count']),
          });
        return;
      }

      if (source === 'support') {
        await trx('photos')
          .where('document_id', photo.documentId)
          .update({
            cheddar_munch_count: trx.raw('COALESCE(??, 0) + 1', ['cheddar_munch_count']),
            support_cheddar_count: trx.raw('COALESCE(??, 0) + 1', ['support_cheddar_count']),
          });
      } else {
        await trx('photos')
          .where('document_id', photo.documentId)
          .update({
            cheddar_munch_count: trx.raw('COALESCE(??, 0) + 1', ['cheddar_munch_count']),
          });
      }
    });
  },

  async afterDelete(event: ReactionAfterDeleteEvent) {
    const { result } = event;
    if (!result) return;

    const { photo, user, type, source } = result;
    if (type !== 'classic' && type !== 'cheddar') return;

    const effectiveSource: ReactionSource = source === 'support' ? 'support' : 'organic';

    await strapi.db.transaction(async ({ trx }) => {
      if (photo?.documentId) {
        if (type === 'classic') {
          await trx('photos')
            .where('document_id', photo.documentId)
            .update({
              classic_munch_count: trx.raw(
                'CASE WHEN COALESCE(??, 0) > 0 THEN COALESCE(??, 0) - 1 ELSE 0 END',
                ['classic_munch_count', 'classic_munch_count']
              ),
            });
        } else if (effectiveSource === 'support') {
          await trx('photos')
            .where('document_id', photo.documentId)
            .update({
              cheddar_munch_count: trx.raw(
                'CASE WHEN COALESCE(??, 0) > 0 THEN COALESCE(??, 0) - 1 ELSE 0 END',
                ['cheddar_munch_count', 'cheddar_munch_count']
              ),
              support_cheddar_count: trx.raw(
                'CASE WHEN COALESCE(??, 0) > 0 THEN COALESCE(??, 0) - 1 ELSE 0 END',
                ['support_cheddar_count', 'support_cheddar_count']
              ),
            });
        } else {
          await trx('photos')
            .where('document_id', photo.documentId)
            .update({
              cheddar_munch_count: trx.raw(
                'CASE WHEN COALESCE(??, 0) > 0 THEN COALESCE(??, 0) - 1 ELSE 0 END',
                ['cheddar_munch_count', 'cheddar_munch_count']
              ),
            });
        }
      }

      if (type === 'cheddar' && user?.documentId) {
        if (effectiveSource === 'support') {
          await trx('up_users')
            .where('document_id', user.documentId)
            .update({
              support_cheddar_balance: trx.raw('COALESCE(??, 0) + 1', ['support_cheddar_balance']),
              support_cheddar_spent_total: trx.raw(
                'CASE WHEN COALESCE(??, 0) > 0 THEN COALESCE(??, 0) - 1 ELSE 0 END',
                ['support_cheddar_spent_total', 'support_cheddar_spent_total']
              ),
            });
        } else {
          await trx('up_users')
            .where('document_id', user.documentId)
            .update({
              cheddar_munch_balance: trx.raw(
                'CASE WHEN COALESCE(??, 0) >= 1 THEN COALESCE(??, 0) ELSE COALESCE(??, 0) + 1 END',
                ['cheddar_munch_balance', 'cheddar_munch_balance', 'cheddar_munch_balance']
              ),
              cheddar_spent_total: trx.raw(
                'CASE WHEN COALESCE(??, 0) > 0 THEN COALESCE(??, 0) - 1 ELSE 0 END',
                ['cheddar_spent_total', 'cheddar_spent_total']
              ),
            });
        }
      }
    });
  },
};
