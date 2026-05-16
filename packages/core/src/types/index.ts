// ─── Auth Config ───
export interface AuthConfig {
  roles: string[]
  jwt: {
    secret: string
    accessTokenExpiresIn: string
    refreshTokenExpiresIn: string
  }
  userRoleField: string
  roleCacheTTL: number
}

// ─── Permission Types ───
export type PermissionCondition = Record<string, unknown> | boolean

export interface ModelActions {
  readonly create?: PermissionCondition
  readonly read?: PermissionCondition
  readonly update?: PermissionCondition
  readonly delete?: PermissionCondition
}

export type ModelPermissions = Record<string, ModelActions | '*'>
export interface PermissionMap {
  [modelName: string]: ModelPermissions
}

// ─── Auto Inject ───
export interface AutoInjectMap {
  [modelName: string]: Record<string, string>
}

// ─── Global Defaults ───
export interface GlobalDefaults {
  pageSize?: number
  maxPageSize?: number
  searchLimit?: number
}

// ─── Root Config ───
export interface ScaffoldConfig {
  auth: AuthConfig
  permissions: PermissionMap
  autoInject?: AutoInjectMap
  defaults?: GlobalDefaults
}

// ─── Auth Context (runtime) ───
export interface AuthContext {
  userId: string
  role: string
}

// ─── Forbidden Error ───
export class ForbiddenError extends Error {
  public readonly statusCode = 403
  constructor(message: string) {
    super(message)
    this.name = 'ForbiddenError'
  }
}
