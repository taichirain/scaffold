import type { CacheStore } from '../cache/types.js'

export async function invalidateRoleCache(
  cacheStore: CacheStore,
  userId: string,
): Promise<void> {
  await cacheStore.delete(`role:${userId}`)
}
