import type { Core } from '@strapi/strapi';

interface EmailTemplateFrom {
  name?: string;
  email?: string;
}

interface EmailTemplateOptions {
  from?: EmailTemplateFrom;
  response_email?: string;
  object?: string;
  message?: string;
}

interface EmailTemplateEntry {
  display?: string;
  icon?: string;
  options?: EmailTemplateOptions;
}

interface UsersPermissionsEmailStore {
  email_confirmation?: EmailTemplateEntry;
  reset_password?: EmailTemplateEntry;
  [key: string]: EmailTemplateEntry | undefined;
}

interface UsersPermissionsAdvancedStore {
  unique_email?: boolean;
  allow_register?: boolean;
  email_confirmation?: boolean;
  email_reset_password?: string | null;
  email_confirmation_redirection?: string | null;
  default_role?: string;
}

function parseSenderIdentity(rawFrom: string): { name: string; email: string } {
  const trimmed = rawFrom.trim();
  const angleMatch = trimmed.match(/^(?:"?([^"<]*)"?\s*)?<([^<>@\s]+@[^<>@\s]+)>$/);
  if (angleMatch) {
    return {
      name: (angleMatch[1] || '').trim() || 'ChipnCheddar',
      email: angleMatch[2].trim(),
    };
  }
  return {
    name: 'ChipnCheddar',
    email: trimmed || 'support@chipncheddar.com',
  };
}

function buildDefaultConfirmationTemplate(frontendUrl: string): string {
  const confirmHref = `${frontendUrl}/confirm?token=<%= CODE %>`;
  return [
    '<div style="font-family: sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #3d2b1f;">',
    '  <h2 style="margin-bottom: 12px;">Welcome to ChipnCheddar!</h2>',
    '  <p style="line-height: 1.6;">Thanks for joining Photorium. Click the button below to confirm your email address and activate your artist stash:</p>',
    `  <p style="margin: 28px 0;"><a href="${confirmHref}" style="background: #3d2b1f; color: #ffffff; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: 700; display: inline-block;">Confirm My Stash</a></p>`,
    '  <p style="font-size: 13px; color: #6d4c41; line-height: 1.5;">If the button doesn&#39;t work, copy and paste this link into your browser:<br />',
    `  <a href="${confirmHref}" style="color: #8b7355; word-break: break-all;">${confirmHref}</a></p>`,
    '</div>',
  ].join('\n');
}

function buildDefaultResetPasswordTemplate(frontendUrl: string): string {
  const resetHref = `${frontendUrl}/reset-password?code=<%= TOKEN %>`;
  return [
    '<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">',
    '  <h2 style="color: #3d2b1f;">Forgot your Secret Recipe?</h2>',
    '  <p style="color: #5d4037; line-height: 1.6;">No worries! Click the button below to choose a new password for your ChipnCheddar artist stash:</p>',
    `  <p style="margin: 30px 0;"><a href="${resetHref}" style="background: #ffc107; color: #3d2b1f; padding: 12px 25px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Reset My Password</a></p>`,
    '  <p style="font-size: 0.8rem; color: #666; line-height: 1.5;">If the button doesn&#39;t work, copy and paste this link into your browser:<br>',
    `  <span style="color: #ff9800; word-break: break-all;">${resetHref}</span></p>`,
    '  <p style="font-size: 0.8rem; color: #666; line-height: 1.5;">If you did not request a password reset, you can safely ignore this email—your current password will remain unchanged.</p>',
    '  <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">',
    '  <p style="font-size: 0.8rem; color: #999;">Happy Munching,<br>The Photorium Team</p>',
    '</div>',
  ].join('\n');
}

async function syncUsersPermissionsEmailConfig(strapi: Core.Strapi): Promise<void> {
  const rawFrontendUrl =
    process.env.FRONTEND_URL ||
    (process.env.NODE_ENV === 'production'
      ? 'https://chipncheddar.com'
      : 'http://localhost:4321');
  const frontendUrl = rawFrontendUrl.replace(/\/+$/, '');
  const sender = parseSenderIdentity(
    process.env.EMAIL_FROM || 'ChipnCheddar <support@chipncheddar.com>'
  );
  const replyTo = (process.env.EMAIL_REPLY_TO || sender.email).trim();

  const pluginStore = strapi.store({
    type: 'plugin',
    name: 'users-permissions',
  });

  const emailStore = (await pluginStore.get({
    key: 'email',
  })) as UsersPermissionsEmailStore | null;

  if (emailStore && typeof emailStore === 'object') {
    let emailUpdated = false;

    const confirmOpts = emailStore.email_confirmation?.options;
    if (confirmOpts) {
      if (
        confirmOpts.from?.email !== sender.email ||
        confirmOpts.from?.name !== sender.name
      ) {
        confirmOpts.from = { name: sender.name, email: sender.email };
        emailUpdated = true;
      }
      if (confirmOpts.response_email !== replyTo) {
        confirmOpts.response_email = replyTo;
        emailUpdated = true;
      }
      if (!confirmOpts.object || confirmOpts.object === 'Account confirmation') {
        confirmOpts.object = 'Confirm your ChipnCheddar account';
        emailUpdated = true;
      }

      const currentMsg = confirmOpts.message || '';
      let nextMsg = currentMsg;
      if (!currentMsg || currentMsg.includes('<%= URL %>')) {
        nextMsg = buildDefaultConfirmationTemplate(frontendUrl);
      } else {
        nextMsg = currentMsg.replace(
          /https?:\/\/[^\s"'<>]+\/confirm\?token=/gi,
          `${frontendUrl}/confirm?token=`
        );
      }
      if (nextMsg !== currentMsg) {
        confirmOpts.message = nextMsg;
        emailUpdated = true;
      }
    }

    const resetOpts = emailStore.reset_password?.options;
    if (resetOpts) {
      if (
        resetOpts.from?.email !== sender.email ||
        resetOpts.from?.name !== sender.name
      ) {
        resetOpts.from = { name: sender.name, email: sender.email };
        emailUpdated = true;
      }
      if (resetOpts.response_email !== replyTo) {
        resetOpts.response_email = replyTo;
        emailUpdated = true;
      }
      if (!resetOpts.object || resetOpts.object === 'Reset password') {
        resetOpts.object = 'Reset your ChipnCheddar password';
        emailUpdated = true;
      }

      const currentResetMsg = resetOpts.message || '';
      let nextResetMsg = currentResetMsg;
      if (!currentResetMsg || currentResetMsg.includes('<%= URL %>')) {
        nextResetMsg = buildDefaultResetPasswordTemplate(frontendUrl);
      } else {
        nextResetMsg = currentResetMsg.replace(
          /https?:\/\/[^\s"'<>]+\/reset-password\?code=/gi,
          `${frontendUrl}/reset-password?code=`
        );
      }
      if (nextResetMsg !== currentResetMsg) {
        resetOpts.message = nextResetMsg;
        emailUpdated = true;
      }
    }

    if (emailUpdated) {
      await pluginStore.set({
        key: 'email',
        value: emailStore,
      });
      console.log(`✅ Synced Users & Permissions email templates to ${frontendUrl}`);
    }
  }

  const advancedStore = (await pluginStore.get({
    key: 'advanced',
  })) as UsersPermissionsAdvancedStore | null;

  if (advancedStore && typeof advancedStore === 'object') {
    const targetRedirect = `${frontendUrl}/confirm`;
    const targetResetUrl = `${frontendUrl}/reset-password`;
    let advancedUpdated = false;

    if (advancedStore.allow_register !== true) {
      advancedStore.allow_register = true;
      advancedUpdated = true;
    }
    if (advancedStore.email_confirmation !== true) {
      advancedStore.email_confirmation = true;
      advancedUpdated = true;
    }
    if (advancedStore.email_confirmation_redirection !== targetRedirect) {
      advancedStore.email_confirmation_redirection = targetRedirect;
      advancedUpdated = true;
    }
    if (advancedStore.email_reset_password !== targetResetUrl) {
      advancedStore.email_reset_password = targetResetUrl;
      advancedUpdated = true;
    }

    if (advancedUpdated) {
      await pluginStore.set({
        key: 'advanced',
        value: advancedStore,
      });
      console.log(`✅ Synced Users & Permissions auth URLs to ${frontendUrl}`);
    }
  }
}

/**
 * One-time migration for the two-token cheddar model (organic hold + support).
 * Guarded by a store flag so it runs once; safe to leave in bootstrap.
 *  - Cheddar Earned  = floor(classic_munch_given_total / 5)  (deterministic)
 *  - Cheddar Spent   = historical cheddar reactions (all organic pre-launch)
 *  - Organic hold    = min(1, earned - spent)  (legacy combined balance split)
 *  - Support balance = leftover legacy balance (purchased surplus, preserved)
 */
async function migrateCheddarEconomy(strapi: Core.Strapi): Promise<void> {
  try {
    const store = strapi.store({ type: 'plugin', name: 'cheddar-economy' });
    const migrated = (await store.get({ key: 'migration_v1' })) as boolean | null;
    if (migrated) return;

    const users = (await strapi.db.query('plugin::users-permissions.user').findMany({
      select: ['id', 'classic_munch_given_total', 'cheddar_munch_balance'],
    })) as Array<{
      id: number;
      classic_munch_given_total?: number | null;
      cheddar_munch_balance?: number | null;
    }>;

    const cheddarCountRows = (await strapi.db
      .connection('reactions')
      .where('type', 'cheddar')
      .groupBy('user_id')
      .select('user_id')
      .count({ total: '*' })) as Array<{ user_id?: number; total?: number | string }>;

    const cheddarByUser = new Map<number, number>();
    for (const row of cheddarCountRows) {
      if (typeof row.user_id === 'number') {
        cheddarByUser.set(row.user_id, Number(row.total || 0));
      }
    }

    let updated = 0;
    for (const user of users) {
      const given = user.classic_munch_given_total || 0;
      const legacyBalance = user.cheddar_munch_balance || 0;
      const earned = Math.floor(given / 5);
      const cheddarGiven = cheddarByUser.get(user.id) || 0;
      const unspentEarned = Math.max(0, Math.min(1, earned - cheddarGiven));
      const supportBalance = Math.max(0, legacyBalance - unspentEarned);

      await strapi.db.query('plugin::users-permissions.user').update({
        where: { id: user.id },
        data: {
          cheddar_earned_total: earned,
          cheddar_spent_total: cheddarGiven,
          support_cheddar_spent_total: 0,
          cheddar_munch_balance: unspentEarned,
          support_cheddar_balance: supportBalance,
        },
      });
      updated += 1;
    }

    await store.set({ key: 'migration_v1', value: true });
    console.log(`🧀 Cheddar economy migration complete (${updated} users)`);
  } catch (e) {
    console.error('Cheddar economy migration failed:', e);
  }
}

/**
 * Persist last month's "Photo of the Month" so a photo can only ever win once.
 * The winning photo keeps a sticky `photo_of_month_month`; the live leaderboard
 * in community-stats only offers never-won photos, so an artist can win again
 * but only with a new photo. Idempotent per month via a store flag.
 */
async function finalizePreviousPhotoOfMonth(strapi: Core.Strapi): Promise<void> {
  try {
    const now = new Date();
    const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonthKey = `${prevStart.getFullYear()}-${String(prevStart.getMonth() + 1).padStart(2, '0')}`;
    const startIso = prevStart.toISOString();
    const endIso = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

    const store = strapi.store({ type: 'plugin', name: 'cheddar-economy' });
    const flagKey = `photo_of_month_finalized_${prevMonthKey}`;
    const already = (await store.get({ key: flagKey })) as boolean | null;
    if (already) return;

    const rows = (await strapi.db.query('api::reaction.reaction').findMany({
      where: { createdAt: { $gte: startIso, $lt: endIso } },
      select: ['type'],
      populate: { photo: { select: ['documentId'] } },
    })) as Array<{ type?: string; photo?: { documentId?: string } | null }>;

    const perPhoto = new Map<string, { cheddar: number; chips: number }>();
    for (const row of rows) {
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
      .map(([docId]) => docId);

    if (rankedIds.length > 0) {
      const eligible = (await strapi.db.query('api::photo.photo').findMany({
        where: {
          documentId: { $in: rankedIds },
          photo_of_month_month: { $null: true },
        },
        select: ['documentId'],
      })) as Array<{ documentId: string }>;

      const eligibleIds = new Set(eligible.map((p) => p.documentId));
      const winnerId = rankedIds.find((id) => eligibleIds.has(id));

      if (winnerId) {
        await strapi.db
          .connection('photos')
          .where('document_id', winnerId)
          .update({ photo_of_month_month: prevMonthKey });
        console.log(`🏆 Photo of the Month finalized for ${prevMonthKey}: ${winnerId}`);
      }
    }

    await store.set({ key: flagKey, value: true });
  } catch (e) {
    console.error('Photo of the Month finalize failed:', e);
  }
}

export default {
  /**
   * An asynchronous register function that runs before
   * your application is initialized.
   *
   * This gives you an opportunity to extend code.
   */
  register(/* { strapi }: { strapi: Core.Strapi } */) {},

  /**
   * An asynchronous bootstrap function that runs before
   * your application gets started.
   *
   * This gives you an opportunity to set up your data model,
   * run jobs, or perform some special logic.
   */
  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    const ensurePermission = async (roleId: number, action: string) => {
      const existing = await strapi.query('plugin::users-permissions.permission').findOne({
        where: {
          action,
          role: roleId,
        },
      });

      if (!existing) {
        return strapi.query('plugin::users-permissions.permission').create({
          data: {
            action,
            role: roleId,
          },
        });
      }
      return null;
    };

    try {
      // Bootstrap only ADDS grants, so stale rows from older releases must be revoked
      // explicitly (C1, C4, L3, L4). Idempotent: deleting nothing is a no-op.
      const revokeStale: Array<{ roleType: string; actions: string[] }> = [
        {
          roleType: 'public',
          actions: [
            'api::donation.donation.create',
            'api::reaction.reaction.find',
            'api::reaction.reaction.findOne',
            'plugin::upload.api.upload',
            'plugin::upload.content-api.upload',
          ],
        },
        {
          roleType: 'authenticated',
          actions: [
            'plugin::users-permissions.user.update',
            'plugin::upload.api.upload',
            'api::reaction.reaction.find',
            'api::reaction.reaction.findOne',
            'api::donation.donation.create',
          ],
        },
        {
          roleType: 'editor',
          actions: [
            'plugin::users-permissions.user.update',
            'plugin::upload.api.upload',
            'api::reaction.reaction.find',
            'api::reaction.reaction.findOne',
            'api::donation.donation.create',
          ],
        },
      ];

      for (const { roleType, actions } of revokeStale) {
        const role = await strapi.query('plugin::users-permissions.role').findOne({
          where: { type: roleType },
        });
        if (!role) continue;
        for (const action of actions) {
          const removed = await strapi.query('plugin::users-permissions.permission').deleteMany({
            where: { action, role: role.id },
          });
          if (removed?.count) {
            console.log(`🔒 Revoked stale grant ${action} from ${roleType}`);
          }
        }
      }

      const publicRole = await strapi.query('plugin::users-permissions.role').findOne({
        where: { type: 'public' },
      });

      if (publicRole) {
        const controllers = ['photo', 'category', 'tag', 'comment', 'global', 'about', 'community-stat'];
        const publicPermissionsToCreate = [];

        for (const controller of controllers) {
          const actions = ['find', 'findOne'];
          if (controller === 'community-stat') {
            actions.push('getStats');
          }
          if (controller === 'photo') {
            actions.push('incrementView');
          }
          for (const action of actions) {
            let controllerName = controller;
            if (controller === 'photo' && action === 'incrementView') {
              controllerName = 'custom-photo';
            }
            
            const permission = await ensurePermission(
              publicRole.id,
              `api::${controller}.${controllerName}.${action}`
            );
            if (permission) {
              publicPermissionsToCreate.push(permission);
            }
          }
        }
        
        if (publicPermissionsToCreate.length > 0) {
          await Promise.all(publicPermissionsToCreate);
          console.log('✅ Public permissions established automatically on bootstrap');
        }
        
        const publicUserPerms = [
          'plugin::users-permissions.user.find',
          'plugin::users-permissions.user.findOne',
          'plugin::users-permissions.auth.forgotPassword',
          'plugin::users-permissions.auth.resetPassword',
          'api::user-ext.user-ext.publicProfile',
          'api::user-ext.user-ext.checkConfirmationToken',
          'api::donation.paypal.createOrder',
          'api::donation.paypal.captureOrder'
        ];
        
        for (const action of publicUserPerms) {
          await ensurePermission(publicRole.id, action);
        }
      }

      const authRole = await strapi.query('plugin::users-permissions.role').findOne({
        where: { type: 'authenticated' },
      });

      if (authRole) {
        const authPermissionsToCreate = [];
        const authActions = [
          'api::reaction.custom-reaction.give',
          'plugin::users-permissions.user.find',
          'plugin::users-permissions.user.findOne',
          'plugin::users-permissions.user.me',
          'plugin::users-permissions.auth.callback',
          'plugin::upload.content-api.upload',
          'api::photo.photo.create',
          'api::photo.photo.update',
          'api::photo.photo.delete',
          'api::photo.photo.find',
          'api::photo.photo.findOne',
          'api::category.category.create',
          'api::category.category.update',
          'api::category.category.delete',
          'api::category.category.find',
          'api::category.category.findOne',
          'api::comment.comment.create',
          'api::comment.comment.find',
          'api::comment.comment.findOne',
          'api::donation.donation.record',
          'api::donation.paypal.createOrder',
          'api::donation.paypal.captureOrder',
          'api::notification.custom-notification.mine',
          'api::notification.custom-notification.markRead',
          'api::community-stat.community-stat.getStats',
          'api::user-ext.user-ext.updateMe',
          'api::user-ext.user-ext.toggleFollow'
        ];

        for (const action of authActions) {
          const permission = await ensurePermission(authRole.id, action);
          if (permission) {
            authPermissionsToCreate.push(permission);
          }
        }

        if (authPermissionsToCreate.length > 0) {
          await Promise.all(authPermissionsToCreate);
          console.log('✅ Authenticated permissions established automatically on bootstrap');
        }
      }

      // Add Editor Role Permissions
      let editorRole = await strapi.query('plugin::users-permissions.role').findOne({
        where: { type: 'editor' },
      });

      // Create Editor role if it doesn't exist
      if (!editorRole) {
        editorRole = await strapi.query('plugin::users-permissions.role').create({
          data: {
            name: 'Editor',
            description: 'Can manage most content but has limited administrative power.',
            type: 'editor',
          },
        });
        console.log('✅ Editor role created');
      }

      if (editorRole) {
        const editorActions = [
          'api::reaction.custom-reaction.give',
          'plugin::users-permissions.user.find',
          'plugin::users-permissions.user.findOne',
          'plugin::users-permissions.user.me',
          'plugin::users-permissions.auth.callback',
          'plugin::upload.content-api.upload',
          'api::photo.photo.create',
          'api::photo.photo.update',
          'api::photo.photo.delete',
          'api::photo.photo.find',
          'api::photo.photo.findOne',
          'api::category.category.create',
          'api::category.category.update',
          'api::category.category.delete',
          'api::category.category.find',
          'api::category.category.findOne',
          'api::category.category.merge',
          'api::comment.comment.create',
          'api::comment.comment.find',
          'api::comment.comment.findOne',
          'api::comment.comment.delete',
          'api::community-stat.community-stat.getStats',
          'api::donation.donation.record',
          'api::donation.paypal.createOrder',
          'api::donation.paypal.captureOrder',
          'api::notification.custom-notification.mine',
          'api::notification.custom-notification.markRead',
          'api::user-ext.user-ext.updateMe',
          'api::user-ext.user-ext.toggleFollow'
        ];

        for (const action of editorActions) {
          await ensurePermission(editorRole.id, action);
        }
        console.log('✅ Editor permissions established automatically on bootstrap');
      }

      await syncUsersPermissionsEmailConfig(strapi);
      await migrateCheddarEconomy(strapi);
      await finalizePreviousPhotoOfMonth(strapi);
    } catch (e) {
      console.error('Error setting permissions on bootstrap:', e);
    }
  },
};
