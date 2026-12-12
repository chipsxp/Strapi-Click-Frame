import type { Core } from '@strapi/strapi';
import type { Context, Next } from 'koa';
import type { StrapiMedia } from '../../../types/types-strapi-ts';

interface AuthenticatedStateUser {
  id: number;
  documentId?: string;
}

interface PopulatedRole {
  id: number;
  name: string;
  type: string;
}

interface PopulatedFollowedUser {
  id: number;
  documentId: string;
  username: string;
}

interface PopulatedUserRecord {
  id: number;
  email?: string;
  role?: PopulatedRole | null;
  following?: PopulatedFollowedUser[] | null;
  avatar?: StrapiMedia | null;
  support_cheddar_balance?: number | null;
}

interface MeResponseBody {
  id?: number;
  email?: string;
  role?: PopulatedRole;
  following?: PopulatedFollowedUser[];
  avatar?: StrapiMedia | null;
  support_cheddar_balance?: number;
}

interface UserControllerInstance {
  [action: string]: (ctx: Context, next?: Next) => Promise<void> | void;
  me: (ctx: Context, next?: Next) => Promise<void>;
}

type UserControllerSource =
  | UserControllerInstance
  | (({ strapi }: { strapi: Core.Strapi }) => UserControllerInstance);

interface ConfirmationUserInput {
  id?: number;
  email?: string;
  [key: string]: string | number | boolean | null | undefined | object;
}

interface UserServiceInstance {
  sendConfirmationEmail?: (user: ConfirmationUserInput) => Promise<void>;
}

type UserServiceFactory = ({ strapi }: { strapi: Core.Strapi }) => UserServiceInstance;

interface UsersPermissionsPlugin {
  controllers: {
    user: UserControllerSource;
  };
  services: {
    user: UserServiceFactory;
  };
}

export default (plugin: UsersPermissionsPlugin) => {
  // Replace `plugin.controllers.user` with a Strapi 5 controller factory so the
  // controller registry instantiates and caches our wrapped `me` handler whether
  // upstream exports a plain object (Strapi 5.46) or a factory function.
  const originalUserController = plugin.controllers.user;
  if (originalUserController) {
    plugin.controllers.user = ({ strapi: s }: { strapi: Core.Strapi }) => {
      const baseController: UserControllerInstance =
        typeof originalUserController === 'function'
          ? originalUserController({ strapi: s })
          : { ...originalUserController };
      const originalMe = baseController.me.bind(baseController);

      baseController.me = async (ctx: Context, next?: Next) => {
        // Strip client `populate` params before `originalMe` runs `validateQuery`,
        // preventing 400 `Invalid key role` when `authenticated` lacks `role.find`.
        if (ctx.query && typeof ctx.query === 'object' && 'populate' in ctx.query) {
          const sanitizedQuery = { ...ctx.query };
          delete sanitizedQuery.populate;
          ctx.query = sanitizedQuery;
        }

        await originalMe(ctx, next);

        const stateUser = ctx.state.user as AuthenticatedStateUser | undefined;
        const body = ctx.body as MeResponseBody | undefined;
        if (stateUser?.id && body && typeof body === 'object') {
          try {
            const userWithRelations = (await s.db
              .query('plugin::users-permissions.user')
              .findOne({
                where: { id: stateUser.id },
                populate: ['role', 'following', 'avatar'],
              })) as PopulatedUserRecord | null;

            if (userWithRelations) {
              if (userWithRelations.email) {
                body.email = userWithRelations.email;
              }
              if (userWithRelations.role) {
                body.role = {
                  id: userWithRelations.role.id,
                  name: userWithRelations.role.name,
                  type: userWithRelations.role.type,
                };
              }
              body.following = Array.isArray(userWithRelations.following)
                ? userWithRelations.following.map((u) => ({
                    id: u.id,
                    documentId: u.documentId,
                    username: u.username,
                  }))
                : [];
              if (userWithRelations.avatar !== undefined) {
                body.avatar = userWithRelations.avatar;
              }
              // Support Cheddar is private: only its owner sees it, surfaced here
              // on the self-scoped /users/me response (never on public user reads).
              body.support_cheddar_balance = userWithRelations.support_cheddar_balance ?? 0;
            }
          } catch (error) {
            s.log.error('[users-permissions] custom user.me enrichment failed', error);
          }
        }
      };

      return baseController;
    };
  }

  // C2/C5 interaction: the plugin's sendConfirmationEmail runs the user through
  // contentAPI.sanitize.output, which strips 'private' fields — and 'email' is
  // private since the C2 fix. The sanitized object then lacks email, so
  // the email provider fails without a recipient and register 400s whenever
  // email_confirmation is enabled. Override the service factory (Strapi docs:
  // a plugin service is a factory ({ strapi }) => object of methods; the
  // extension wraps the factory and returns a new factory whose instance gets
  // the wrapped method) so the instantiated service reattaches the real email
  // from the DB before sending.
  const originalUserServiceFactory = plugin.services.user;
  if (typeof originalUserServiceFactory === 'function') {
    plugin.services.user = ({ strapi: s }: { strapi: Core.Strapi }) => {
      const svc = originalUserServiceFactory({ strapi: s });
      if (svc && typeof svc.sendConfirmationEmail === 'function') {
        const originalSendConfirmationEmail = svc.sendConfirmationEmail.bind(svc);
        svc.sendConfirmationEmail = async (user: ConfirmationUserInput) => {
          if (!user?.id) {
            return originalSendConfirmationEmail(user);
          }
          try {
            const fresh = (await s.db.query('plugin::users-permissions.user').findOne({
              where: { id: user.id },
            })) as PopulatedUserRecord | null;
            if (fresh?.email) {
              return originalSendConfirmationEmail({ ...user, email: fresh.email });
            }
          } catch (e) {
            s.log.error('[users-permissions] sendConfirmationEmail override: failed to fetch user email', e);
          }
          return originalSendConfirmationEmail(user);
        };
      }
      return svc;
    };
  }

  return plugin;
};

