import type { ScaffoldConfig } from '../types/index.js'
import path from 'path'
import { pathToFileURL } from 'url'

/**
 * Load and validate scaffold.config.ts at runtime.
 * Dynamically imports the user's scaffold.config.ts and validates it.
 * 
 * @param configPath - Absolute path to the config file (.ts or .js)
 */
export async function loadConfig(configPath: string): Promise<ScaffoldConfig> {
  const resolvedPath = path.resolve(configPath)

  // Convert to file:// URL for ESM import compatibility on Windows
  const fileUrl = pathToFileURL(resolvedPath).href

  let config: ScaffoldConfig
  try {
    const mod = await import(fileUrl)
    config = mod.default as ScaffoldConfig
  } catch (err: unknown) {
    // If .ts import failed and we have a .js variant, try that
    if (resolvedPath.endsWith('.ts')) {
      const jsPath = resolvedPath.replace(/\.ts$/, '.js')
      try {
        const jsUrl = pathToFileURL(jsPath).href
        const mod = await import(jsUrl)
        config = mod.default as ScaffoldConfig
      } catch {
        // Re-throw the original error
        throw new ScaffoldConfigError(
          `Failed to load config from ${resolvedPath}\n  ${(err as Error).message}`,
        )
      }
    } else {
      throw new ScaffoldConfigError(
        `Failed to load config from ${resolvedPath}\n  ${(err as Error).message}`,
      )
    }
  }

  validateConfig(config)
  return config
}

/**
 * Helper to define config with full type inference.
 * Usage: export default defineConfig({ ... })
 */
export function defineConfig(config: ScaffoldConfig): ScaffoldConfig {
  return config
}

function validateConfig(config: ScaffoldConfig): void {
  const errors: string[] = []

  // Validate auth
  if (!config.auth) {
    errors.push('auth is required')
  } else {
    if (!config.auth.jwt?.secret) {
      errors.push('auth.jwt.secret is required — set via JWT_SECRET env var or directly')
    }
    if (!config.auth.roles?.length) {
      errors.push('auth.roles must have at least one role')
    }
    if (config.auth.roles) {
      const invalidRoles = config.auth.roles.filter(r => typeof r !== 'string' || r.length === 0)
      if (invalidRoles.length > 0) {
        errors.push(`auth.roles contains invalid entries: ${invalidRoles.join(', ')}`)
      }
    }
    if (!config.auth.userRoleField) {
      errors.push('auth.userRoleField is required (e.g. "role")')
    }
  }

  // Validate permissions
  if (config.permissions) {
    for (const [modelName, roles] of Object.entries(config.permissions)) {
      if (roles === '*') continue
      if (typeof roles !== 'object' || roles === null) {
        errors.push(`permissions.${modelName}: must be a model-permissions object or "*"`)
        continue
      }
      for (const roleName of Object.keys(roles)) {
        if (!config.auth?.roles?.includes(roleName)) {
          errors.push(`permissions.${modelName}.${roleName}: role "${roleName}" not defined in auth.roles`)
        }
      }
    }
  } else {
    errors.push('permissions is required — define at least one model permission')
  }

  // Validate autoInject
  if (config.autoInject) {
    for (const [modelName, fields] of Object.entries(config.autoInject)) {
      if (typeof fields !== 'object' || fields === null) {
        errors.push(`autoInject.${modelName}: must be an object mapping field names to placeholders`)
      }
    }
  }

  // Validate defaults
  if (config.defaults) {
    if (config.defaults.pageSize !== undefined && (typeof config.defaults.pageSize !== 'number' || config.defaults.pageSize < 1)) {
      errors.push('defaults.pageSize must be a positive number')
    }
    if (config.defaults.maxPageSize !== undefined && (typeof config.defaults.maxPageSize !== 'number' || config.defaults.maxPageSize < 1)) {
      errors.push('defaults.maxPageSize must be a positive number')
    }
    if (config.defaults.searchLimit !== undefined && (typeof config.defaults.searchLimit !== 'number' || config.defaults.searchLimit < 1)) {
      errors.push('defaults.searchLimit must be a positive number')
    }
  }

  if (errors.length > 0) {
    throw new ScaffoldConfigError(errors.join('\n'))
  }
}

export class ScaffoldConfigError extends Error {
  constructor(message: string) {
    super(`Scaffold config validation failed:\n${message}`)
    this.name = 'ScaffoldConfigError'
  }
}
