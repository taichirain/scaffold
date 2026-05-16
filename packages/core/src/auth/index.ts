import fp from 'fastify-plugin'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'
import type { FastifyInstance } from 'fastify'
import type { AuthConfig } from '../types/index.js'
import type { CacheStore } from '../cache/types.js'
import { createRoleResolver } from './role-resolver.js'

/**
 * Fastify plugin: registers JWT auth, password hashing, and role resolution.
 * JWT payload only contains `sub` (userId); role is resolved at runtime.
 */
export function createAuthPlugin(
  authConfig: AuthConfig,
  prisma: any,
  cacheStore: CacheStore,
) {
  const resolveRole = createRoleResolver(prisma as any, cacheStore, {
    cacheTTL: authConfig.roleCacheTTL,
  })

  // Decorate fastify with auth utilities
  return fp(async (fastify: FastifyInstance) => {
    fastify.decorate('auth', {
      signToken(userId: string): string {
        return jwt.sign({ sub: userId }, authConfig.jwt.secret, {
          expiresIn: authConfig.jwt.accessTokenExpiresIn,
        })
      },

      async verifyToken(token: string): Promise<{ userId: string; role: string } | null> {
        try {
          const payload = jwt.verify(token, authConfig.jwt.secret) as { sub: string }
          const role = await resolveRole(payload.sub)
          if (!role) return null
          return { userId: payload.sub, role }
        } catch {
          return null
        }
      },

      hashPassword(password: string): Promise<string> {
        return bcrypt.hash(password, 12)
      },

      verifyPassword(password: string, hash: string): Promise<boolean> {
        return bcrypt.compare(password, hash)
      },

      resolveRole,
    })
  }, {
    name: 'auth-plugin',
  })
}

// Type augmentation for Fastify
declare module 'fastify' {
  interface FastifyInstance {
    auth: {
      signToken(userId: string): string
      verifyToken(token: string): Promise<{ userId: string; role: string } | null>
      hashPassword(password: string): Promise<string>
      verifyPassword(password: string, hash: string): Promise<boolean>
      resolveRole(userId: string): Promise<string | null>
    }
  }

  interface FastifyRequest {
    auth?: {
      userId: string
      role: string
    }
  }
}
