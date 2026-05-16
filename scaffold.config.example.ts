import { defineConfig } from '@scaffold/core'

/**
 * Scaffold configuration template.
 * Copy this file to your project root as `scaffold.config.ts` and customize.
 *
 * This file is the single source of truth for:
 * - Authentication (JWT + roles)
 * - Row-level permissions (per-model, per-role)
 * - Auto-injection (e.g. owner fields on create)
 * - Global defaults (pagination, etc.)
 */
export default defineConfig({
  // ─── Authentication ───
  auth: {
    roles: ['anon', 'user', 'admin'],
    jwt: {
      secret: process.env.JWT_SECRET ?? 'change-me-in-production',
      accessTokenExpiresIn: '15m',
      refreshTokenExpiresIn: '7d',
    },
    userRoleField: 'role',
    roleCacheTTL: 300,
  },

  // ─── Row-Level Permissions ───
  permissions: {
    Customer: {
      user: {
        read:   { createdById: '$auth.userId' },
        update: { createdById: '$auth.userId' },
        delete: { createdById: '$auth.userId' },
        create: true,
      },
      admin: '*',
    },
    Order: {
      user: {
        read:   { customer: { createdById: '$auth.userId' } },
        create: true,
      },
      admin: '*',
    },
  },

  // ─── Auto-Inject on Create ───
  autoInject: {
    Customer: { createdById: '$auth.userId' },
    Order:    {},
  },

  // ─── Global Defaults ───
  defaults: {
    pageSize: 20,
    maxPageSize: 100,
    searchLimit: 50,
  },
})
