import { Prisma } from '@prisma/client'
import type { AuthContext } from '../types/index.js'
import { ForbiddenError } from '../types/index.js'

/**
 * Extends PrismaClient to inject permission-based `where` conditions
 * on list/aggregate queries.
 *
 * ⚠️ Security boundaries:
 * - Only intercepts list/aggregate queries (findMany / findFirst / count / aggregate / groupBy)
 * - findUnique must be handled by route layer: fetch by PK first, then re-check with read rule
 * - create / update / delete must be handled by route layer
 */
export function createScaffoldPrismaClient(
  prisma: PrismaClient,
  getAuthContext: () => AuthContext | null,
  getPermissionWhere: (model: string, action: string, auth: AuthContext) => object | boolean | null,
) {
  return prisma.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const auth = getAuthContext()
          const normalizedAuth: AuthContext = auth ?? { userId: '', role: 'anon' }

          // Only inject on list/aggregate queries
          const actionMap: Record<string, string> = {
            findMany: 'read',
            findFirst: 'read',
            count: 'read',
            aggregate: 'read',
            groupBy: 'read',
          }

          const action = actionMap[operation]
          if (!action) return query(args)

          const permWhere = getPermissionWhere(model, action, normalizedAuth)

          if (!permWhere || permWhere === false) {
            throw new ForbiddenError(`No permission for ${action} on ${model}`)
          }

          // true = unrestricted; object = merge into where
          if (permWhere !== true) {
            args.where = args.where
              ? { AND: [args.where, permWhere as object] }
              : (permWhere as object)
          }

          return query(args)
        },
      },
    },
  })
}
