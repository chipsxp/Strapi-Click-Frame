import type { Core } from '@strapi/strapi';

interface PolicyUser {
  id: number;
  role?: {
    type?: string;
  };
}

interface EditorPolicyContext extends Core.PolicyContext {
  state: {
    user?: PolicyUser;
  };
}

interface UserWithRole {
  id: number;
  role?: {
    type?: string;
  } | null;
}

export default async (
  policyContext: EditorPolicyContext,
  _config: Record<string, never>,
  { strapi }: { strapi: Core.Strapi }
) => {
  const user = policyContext.state.user;
  if (!user) {
    return false;
  }

  let roleType = user.role?.type;
  if (!roleType) {
    const userRecord = (await strapi.db.query('plugin::users-permissions.user').findOne({
      where: { id: user.id },
      populate: { role: true },
    })) as UserWithRole | null;
    roleType = userRecord?.role?.type;
  }

  return roleType === 'editor' || roleType === 'admin';
};
