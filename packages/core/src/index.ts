// ─── Types ───
export type { ScaffoldConfig, AuthConfig, PermissionMap, ModelPermissions, PermissionCondition } from './types/index.js'

// ─── Auth ───
export { createAuthPlugin } from './auth/index.js'
export { createRoleResolver } from './auth/role-resolver.js'
export { invalidateRoleCache } from './auth/invalidate-role.js'

// ─── RBAC ───
export { createPermissionResolver } from './rbac/index.js'

// ─── Prisma ───
export { default as prismaPlugin } from './prisma/plugin.js'
export { createPrismaClient, configureSQLite } from './prisma/client.js'
export { createScaffoldPrismaClient } from './prisma/middleware.js'

// ─── Schema Parser ───
export { parseSchemaAnnotations } from './schema-parser/index.js'

// ─── Config Loader ───
export { loadConfig, defineConfig } from './config-loader/index.js'

// ─── Cache ───
export type { CacheStore } from './cache/types.js'
export { MemoryCacheStore } from './cache/memory.js'

// ─── Session ───
export type { SessionStore, SessionData } from './session/types.js'
export { MemorySessionStore } from './session/memory.js'

// ─── Errors ───
export { default as errorHandlerPlugin } from './errors/handler.js'
