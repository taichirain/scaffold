import { PrismaClient } from '@prisma/client'

export function createPrismaClient(databaseUrl: string) {
  const isSQLite = databaseUrl.startsWith('file:')

  return new PrismaClient({
    log: isSQLite ? ['warn', 'error'] : ['query', 'warn', 'error'],
    datasources: { db: { url: databaseUrl } },
  })
}

/**
 * Configure SQLite PRAGMA optimizations.
 * Should be called after PrismaClient initialization.
 */
export async function configureSQLite(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe('PRAGMA journal_mode = WAL')
  await prisma.$executeRawUnsafe('PRAGMA busy_timeout = 5000')
  await prisma.$executeRawUnsafe('PRAGMA synchronous = NORMAL')
  await prisma.$executeRawUnsafe('PRAGMA cache_size = -20000')  // 20MB cache
}
