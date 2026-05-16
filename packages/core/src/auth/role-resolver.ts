import type { CacheStore } from '../cache/types.js'
import type { PrismaClient } from '@prisma/client'

export interface RoleResolverOptions {
  cacheTTL?: number
}

export function createRoleResolver(
  prisma: PrismaClient,
  cacheStore: CacheStore,
  options: RoleResolverOptions = {},
): (userId: string) => Promise<string | null> {
  const { cacheTTL = 300 } = options

  return async function resolveRole(userId: string): Promise<string | null> {
    // 1. Check cache first
    const cacheKey = `role:${userId}`
    const cached = await cacheStore.get(cacheKey)
    if (cached) return cached

    // 2. Cache miss, query database
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    })
    if (!user) return null

    // 3. Write to cache
    await cacheStore.set(cacheKey, user.role, cacheTTL)
    return user.role
  }
}
