import { Prisma } from '@prisma/client'
import type { AuthContext } from '../types/index.js'
import { ForbiddenError } from '../types/index.js'
import type { ScaffoldConfig } from '../types/index.js'

/**
 * Create a permission resolver from the scaffold config.
 * Returns a function that, given model + action + auth context, returns
 * a Prisma `where` condition (object), `true` (unrestricted), or `null` (deny).
 */
export function createPermissionResolver(config: ScaffoldConfig) {
  const { permissions, auth } = config

  return function resolvePermission(
    model: string,
    action: string,
    authCtx: AuthContext,
  ): object | boolean | null {
    // Resolve the effective role (check admin wildcard first)
    const modelPerms = permissions[model]
    if (!modelPerms) return null // not defined → deny-all

    // Admin shorthand '*'
    if (modelPerms === '*') return true
    if (authCtx.role === 'admin') {
      // Check admin-specific permissions first, fallback to admin wildcard
      const adminPerms = modelPerms['admin']
      if (adminPerms === '*') return true
      if (adminPerms && typeof adminPerms === 'object') {
        const cond = (adminPerms as Record<string, unknown>)[action]
        if (cond !== undefined) {
          return resolveCondition(cond, authCtx)
        }
      }
      // If admin has no explicit rule, fall back to role matching
    }

    // Check role-specific permissions
    const rolePerms = modelPerms[authCtx.role]
    if (!rolePerms) {
      // Check if role exists; if not configured for this model, deny
      return null
    }
    if (rolePerms === '*') return true

    const cond = (rolePerms as Record<string, unknown>)[action]
    if (cond === undefined) return null
    return resolveCondition(cond, authCtx)
  }
}

function resolveCondition(
  cond: unknown,
  authCtx: AuthContext,
): object | boolean | null {
  if (cond === true) return true
  if (cond === false || cond === null) return null
  if (typeof cond === 'object' && cond !== null) {
    // Substitute $auth.xxx placeholders
    return substituteAuthPlaceholders(cond as Record<string, unknown>, authCtx)
  }
  return null
}

function substituteAuthPlaceholders(
  obj: Record<string, unknown>,
  authCtx: AuthContext,
): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(obj)) {
    if (value === '$auth.userId') {
      result[key] = authCtx.userId
    } else if (value === '$auth.role') {
      result[key] = authCtx.role
    } else if (typeof value === 'object' && value !== null) {
      result[key] = substituteAuthPlaceholders(value as Record<string, unknown>, authCtx)
    } else {
      result[key] = value
    }
  }
  return result
}
