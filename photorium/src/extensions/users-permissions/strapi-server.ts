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
}

interface MeResponseBody {
  id?: number;
  email?: string;
  role?: PopulatedRole;
  following?: PopulatedFollowedUser[];
  avatar?: StrapiMedia | null;
}

interface UserControllerInstance {
  [action: string]: (ctx: Context, next?: Next) => Promise<void> | void;
  me: (ctx: Context, next?: Next) => Promise<void>;
}

type UserControllerSource =
  | UserControllerInstance
  | (({ strapi }: { strapi: Core.Strapi }) => UserControllerInstance);

interface AuthControllerInstance {
  [action: string]: (ctx: Context, next: Next, returnUser?: boolean) => Promise<void> | void;
  emailConfirmation: (ctx: Context, next: Next, returnUser?: boolean) => Promise<void>;
}

type AuthControllerFactory = ({ strapi }: { strapi: Core.Strapi }) => AuthControllerInstance;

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
    auth: AuthControllerFactory;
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
            }
          } catch (error) {
            s.log.error('[users-permissions] custom user.me enrichment failed', error);
          }
        }
      };

      return baseController;
    };
  }

  // Make email confirmation idempotent. Strapi nulls confirmationToken on first
  // use, so mail scanners / link prefetchers that open the link first make the
  // real click fail with ValidationError('Invalid token'). Treat exactly that
  // case as "already confirmed". Every other error is rethrown untouched.
  //
  // In Strapi 5, `plugin.controllers.auth` is a controller FACTORY
  // ({ strapi }) => ({ ...methods }) and @strapi/core's controller registry
  // instantiates that factory (and caches the instance) on first use.
  // Assigning a method on the factory function itself is therefore a silent
  // no-op — the registry only ever calls the factory. The wrapper must
  // REPLACE the factory and wrap the method on the instantiated controller,
  // the same pattern as the services.user override below.
  const originalAuthControllerFactory = plugin.controllers.auth;
  if (typeof originalAuthControllerFactory === 'function') {
    plugin.controllers.auth = ({ strapi: s }: { strapi: Core.Strapi }) => {
      const authController = originalAuthControllerFactory({ strapi: s });
      const originalEmailConfirmation = authController.emailConfirmation;
      authController.emailConfirmation = async (
        ctx: Context,
        next: Next,
        returnUser?: boolean
      ) => {
        try {
          await originalEmailConfirmation(ctx, next, returnUser);
        } catch (err) {
          const e = err as Error;
          // Match on the exact message rather than instanceof: keeps the
          // check robust regardless of which ValidationError class copy the
          // plugin throws.
          if (e?.message === 'Invalid token') {
            ctx.send({ ok: true, alreadyConfirmed: true });
            return;
          }
          throw err;
        }
      };
      return authController;
    };
  }

  // C2/C5 interaction: the plugin's sendConfirmationEmail runs the user through
  // contentAPI.sanitize.output, which strips 'private' fields — and 'email' is
  // private since the C2 fix. The sanitized object then lacks email, so
  // nodemailer fails with "No recipients defined" and register 400s whenever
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

