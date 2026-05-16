/**
 * API Generator — 从 Prisma Schema + Scaffold Config 自动生成 CRUD 路由。
 *
 * 为每张模型生成：
 *   GET    /api/{model}       → 列表（分页、筛选、排序、搜索）
 *   GET    /api/{model}/:id   → 详情
 *   POST   /api/{model}       → 创建（autoInject 字段自动注入）
 *   PATCH  /api/{model}/:id   → 部分更新
 *   DELETE /api/{model}/:id   → 软删除（若 @scaffold.softDelete）或硬删除
 *
 * 安全：
 * - 查询参数走白名单校验
 * - hidden 字段在响应中硬拦截
 * - 写操作先查后判（先 fetch 记录，再校验权限）
 */

import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { ScaffoldConfig } from '../types/index.js'
import { ForbiddenError } from '../types/index.js'
import { createPermissionResolver } from '../rbac/index.js'
import type { ScaffoldSchemaMeta, ScaffoldFieldMeta } from '../schema-parser/index.js'
import { z } from 'zod'

// ─── 导出的主入口 ───

export function registerAutoRoutes(
  fastify: FastifyInstance,
  schemaMeta: ScaffoldSchemaMeta,
  config: ScaffoldConfig,
): void {
  const resolvePermission = createPermissionResolver(config)
  const modelNames = Object.keys(schemaMeta.models)

  for (const modelName of modelNames) {
    registerModelRoutes(fastify, modelName, schemaMeta, config, resolvePermission)
  }
}

// ─── 工具函数 ───

/** 首字母小写（Prisma model accessor 的命名规则） */
function uncapitalize(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1)
}

/** 驼峰转 kebab-case */
function kebabCase(str: string): string {
  return str
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
}

/** Hidden 字段列表（响应中绝不返回） */
function getHiddenFields(modelMeta: { fields: Record<string, ScaffoldFieldMeta> }): string[] {
  return Object.entries(modelMeta.fields)
    .filter(([, meta]) => meta.hidden)
    .map(([name]) => name)
}

/** 获取模型上的 softDelete 字段名（如果有） */
function getSoftDeleteField(modelMeta: { fields: Record<string, ScaffoldFieldMeta> }): string | null {
  for (const [name, meta] of Object.entries(modelMeta.fields)) {
    if (meta.softDelete) return name
  }
  return null
}

/** 根据 _deleted 参数确定软删除的 where 条件 */
function getDeletedFilter(
  softDeleteField: string | null,
  query: Record<string, unknown>,
): Record<string, unknown> | null {
  if (!softDeleteField) return null
  const deletedParam = query['_deleted'] as string | undefined
  if (deletedParam === 'true') return null    // 包含所有（不过滤）
  if (deletedParam === 'only') return { [softDeleteField]: { not: null } }  // 仅看已删除
  return { [softDeleteField]: null }          // 默认：排除已删除
}

/** 获取 Searchable 字段列表 */
function getSearchableFields(modelMeta: { fields: Record<string, ScaffoldFieldMeta> }): string[] {
  return Object.entries(modelMeta.fields)
    .filter(([, meta]) => meta.searchable)
    .map(([name]) => name)
}

/** 递归从响应数据中剥离 hidden 字段 */
function stripHiddenFields(data: unknown, hiddenFields: Set<string>): unknown {
  if (Array.isArray(data)) {
    return data.map(item => stripHiddenFields(item, hiddenFields))
  }
  if (data && typeof data === 'object') {
    const result: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (!hiddenFields.has(key)) {
        result[key] = value
      }
    }
    return result
  }
  return data
}

// ─── Zod Schema Builder ───

/**
 * Build a Zod validation schema from model metadata for create operations.
 * Skips fields that are hidden, readonly, relation, or auto-injected.
 */
function buildCreateSchema(
  modelMeta: { fields: Record<string, ScaffoldFieldMeta> },
  autoInjectFields: Set<string>,
): z.ZodObject<any> {
  const shape: Record<string, z.ZodTypeAny> = {}

  for (const [name, meta] of Object.entries(modelMeta.fields)) {
    // Skip fields that are auto-managed
    if (meta.hidden || meta.readonly || meta.relation || autoInjectFields.has(name)) continue

    const label = meta.label || name
    let field: z.ZodTypeAny

    if (meta.required) {
      // For required string fields: build with required_error, then chain type checks
      switch (meta.type) {
        case 'email':
          field = z.string({ required_error: `${label} 不能为空` })
            .min(1, { message: `${label} 不能为空` })
            .email(`${label} 格式不正确`)
          break
        case 'phone':
          // Phone is optional even in schema — we just validate format if provided
          field = z.string().regex(/^1\d{10}$/, `${label} 格式不正确`).optional().or(z.literal(''))
          break
        case 'number':
        case 'currency':
          field = z.number({ required_error: `${label} 不能为空`, invalid_type_error: `${label} 必须是数字` })
          break
        case 'longText':
          field = z.string({ required_error: `${label} 不能为空` })
            .min(1, { message: `${label} 不能为空` })
          break
        default:
          field = z.string({ required_error: `${label} 不能为空` })
            .min(1, { message: `${label} 不能为空` })
      }
    } else {
      // Optional fields
      switch (meta.type) {
        case 'email':
          field = z.string().email(`${label} 格式不正确`).optional().or(z.literal(''))
          break
        case 'phone':
          field = z.string().regex(/^1\d{10}$/, `${label} 格式不正确`).optional().or(z.literal(''))
          break
        case 'number':
        case 'currency':
          field = z.number({ invalid_type_error: `${label} 必须是数字` }).optional().nullable()
          break
        case 'longText':
          field = z.string().optional().or(z.literal(''))
          break
        default:
          field = z.string().optional().or(z.literal(''))
      }
    }

    shape[name] = field
  }

  return z.object(shape)
}

// ─── 查询参数解析 ───

const ALLOWED_OPERATORS = new Set(['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in', 'contains', 'startsWith', 'endsWith'])
const MAX_WHERE_DEPTH = 2

interface ParsedQuery {
  where: Record<string, unknown>
  orderBy: Record<string, string>[]
  skip: number
  take: number
  select: Record<string, boolean> | undefined
  include: Record<string, boolean> | undefined
}

function parseQueryParams(
  query: Record<string, unknown>,
  modelName: string,
  schemaMeta: ScaffoldSchemaMeta,
  config: ScaffoldConfig,
): ParsedQuery {
  const modelMeta = schemaMeta.models[modelName]
  if (!modelMeta) throw new Error(`Model "${modelName}" not found in schema`)

  const defaults = config.defaults ?? {}
  const pageSize = Math.min(
    parseInt(query['pageSize'] as string, 10) || defaults.pageSize || 20,
    defaults.maxPageSize || 100,
  )
  const page = Math.max(parseInt(query['page'] as string, 10) || 1, 1)

  const result: ParsedQuery = {
    where: {},
    orderBy: [],
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: undefined,
    include: undefined,
  }

  // ── where 参数 ──
  const whereParam = query['where'] as Record<string, unknown> | undefined
  if (whereParam && typeof whereParam === 'object') {
    result.where = parseWhereClause(whereParam as Record<string, unknown>, modelName, schemaMeta, 0)
  }

  // ── sort 参数 ──
  const sortParam = query['sort'] as string | undefined
  if (sortParam) {
    result.orderBy = sortParam.split(',').map(field => {
      const trimmed = field.trim()
      if (trimmed.startsWith('-')) {
        return { [trimmed.slice(1)]: 'desc' }
      }
      return { [trimmed]: 'asc' }
    })
  }

  // ── _q 全局搜索 ──
  const q = query['_q'] as string | undefined
  if (q && q.trim()) {
    const searchableFields = getSearchableFields(modelMeta)
    if (searchableFields.length > 0) {
      const searchOr = searchableFields.map(f => ({ [f]: { contains: q.trim() } }))
      if (Object.keys(result.where).length > 0) {
        result.where = { AND: [result.where, { OR: searchOr }] }
      } else {
        result.where = { OR: searchOr }
      }
    }
  }

  // ── select 参数 ──
  const selectParam = query['select'] as string | undefined
  if (selectParam) {
    const fields = selectParam.split(',').map(s => s.trim()).filter(Boolean)
    const hidden = new Set(getHiddenFields(modelMeta))
    const selectObj: Record<string, boolean> = {}
    for (const f of fields) {
      // Reject unknown fields and hidden fields
      if (!modelMeta.fields[f]) continue
      if (hidden.has(f)) continue
      selectObj[f] = true
    }
    if (Object.keys(selectObj).length > 0) result.select = selectObj
  }

  // ── include 参数（仅允许合法关系字段）──
  const includeParam = query['include'] as string | undefined
  if (includeParam) {
    const relations = includeParam.split(',').map(s => s.trim()).filter(Boolean)
    const includeObj: Record<string, boolean> = {}
    for (const r of relations) {
      const fieldMeta = modelMeta.fields[r]
      // 仅允许声明为 relation 的字段，且不暴露 hidden 关系
      if (!fieldMeta || !fieldMeta.relation) continue
      if (fieldMeta.hidden) continue
      includeObj[r] = true
    }
    if (Object.keys(includeObj).length > 0) result.include = includeObj
  }

  return result
}

function parseWhereClause(
  obj: Record<string, unknown>,
  modelName: string,
  schemaMeta: ScaffoldSchemaMeta,
  depth: number,
): Record<string, unknown> {
  if (depth >= MAX_WHERE_DEPTH) return {}

  const modelMeta = schemaMeta.models[modelName]
  const result: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(obj)) {
    // 字段白名单
    if (modelMeta && !modelMeta.fields[key] && key !== 'OR' && key !== 'AND') {
      // 尝试作为嵌套关系处理
      if (depth === 0 && value && typeof value === 'object') {
        result[key] = parseWhereClause(
          value as Record<string, unknown>,
          modelName,
          schemaMeta,
          depth + 1,
        )
      }
      continue
    }

    // hidden 字段不能出现在 where 中
    if (modelMeta?.fields[key]?.hidden) continue

    if (value && typeof value === 'object' && !Array.isArray(value)) {
      // 操作符对象
      const ops: Record<string, unknown> = {}
      for (const [op, opVal] of Object.entries(value as Record<string, unknown>)) {
        if (ALLOWED_OPERATORS.has(op)) {
          ops[op] = opVal
        }
      }
      if (Object.keys(ops).length > 0) {
        result[key] = ops
      }
    } else if (key === 'OR' || key === 'AND') {
      if (Array.isArray(value)) {
        result[key] = value.map(sub => parseWhereClause(
          sub as Record<string, unknown>,
          modelName,
          schemaMeta,
          depth + 1,
        ))
      }
    } else {
      // 等值匹配
      result[key] = value
    }
  }

  return result
}

// ─── 模型路由注册 ───

function registerModelRoutes(
  fastify: FastifyInstance,
  modelName: string,
  schemaMeta: ScaffoldSchemaMeta,
  config: ScaffoldConfig,
  resolvePermission: ReturnType<typeof createPermissionResolver>,
): void {
  const prefix = `/api/${kebabCase(modelName)}s`
  const modelMeta = schemaMeta.models[modelName]
  if (!modelMeta) return

  const hiddenFields = new Set(getHiddenFields(modelMeta))
  const softDeleteField = getSoftDeleteField(modelMeta)

  /** 获取 Prisma model delegate */
  function getDelegate() {
    return ((fastify as unknown as Record<string, unknown>).prisma as Record<string, unknown>)[uncapitalize(modelName)]
  }

  /** 获取认证上下文 */
  function getAuth(request: FastifyRequest): { userId: string; role: string } {
    return (request as unknown as Record<string, unknown>).auth as { userId: string; role: string } | undefined ?? { userId: '', role: 'anon' }
  }

  // ── GET /api/{model} — 列表 ──
  fastify.get(prefix, async (request, reply) => {
    const auth = getAuth(request)
    const perm = resolvePermission(modelName, 'read', auth)
    if (!perm) {
      throw new ForbiddenError(`No permission to read ${modelName}`)
    }

    const parsed = parseQueryParams(request.query as Record<string, unknown>, modelName, schemaMeta, config)
    const delegate = getDelegate()

    // 构建 where 条件
    const where: Record<string, unknown> = { ...parsed.where }
    if (perm !== true) {
      Object.assign(where, perm as object)
    }
    const deletedFilter_1 = getDeletedFilter(softDeleteField, request.query as Record<string, unknown>)
    if (deletedFilter_1) {
      Object.assign(where, deletedFilter_1)
    }

    const [data, total] = await Promise.all([
      (delegate as any).findMany({
        where,
        orderBy: parsed.orderBy.length > 0 ? parsed.orderBy : undefined,
        skip: parsed.skip,
        take: parsed.take,
        select: parsed.select,
        include: parsed.include,
      }),
      (delegate as any).count({ where }),
    ])

    const pageDefault = config.defaults?.pageSize || 20
    const page = Math.max(
      Math.floor(parsed.skip / parsed.take) + 1,
      1,
    )

    const cleaned = stripHiddenFields(data, hiddenFields)

    return {
      data: cleaned,
      meta: {
        page,
        pageSize: parsed.take,
        total,
        totalPages: Math.ceil(total / parsed.take) || 1,
      },
    }
  })

  // ── GET /api/{model}/:id — 详情 ──
  fastify.get(`${prefix}/:id`, async (request, reply) => {
    const { id } = request.params as { id: string }
    const auth = getAuth(request)
    const perm = resolvePermission(modelName, 'read', auth)
    if (!perm) {
      throw new ForbiddenError(`No permission to read ${modelName}`)
    }

    const delegate = getDelegate()

    const where: Record<string, unknown> = { id }
    if (perm !== true) {
      Object.assign(where, perm as object)
    }
    const deletedFilter_2 = getDeletedFilter(softDeleteField, request.query as Record<string, unknown>)
    if (deletedFilter_2) {
      Object.assign(where, deletedFilter_2)
    }

    const record = await (delegate as any).findFirst({ where })
    if (!record) {
      return reply.status(404).send({
        statusCode: 404,
        error: 'NotFound',
        message: `${modelName} not found`,
      })
    }

    return { data: stripHiddenFields(record, hiddenFields) }
  })

  // ── POST /api/{model} — 创建 ──
  fastify.post(prefix, async (request, reply) => {
    const auth = getAuth(request)
    const perm = resolvePermission(modelName, 'create', auth)
    if (!perm || (perm !== true)) {
      throw new ForbiddenError(`No permission to create ${modelName}`)
    }

    const body = request.body as Record<string, unknown>
    const delegate = getDelegate()

    const createData = { ...body }

    // 1. 移除用户端提交的 readonly / hidden 字段（防篡改，但保留 autoInject 目标字段）
    //    先清掉用户提交的受保护字段，后续 autoInject 再写回系统值
    const autoInjectFields = config.autoInject?.[modelName]
      ? new Set(Object.keys(config.autoInject![modelName]!))
      : new Set<string>()
    for (const [fieldName, fieldMeta] of Object.entries(modelMeta.fields)) {
      if ((fieldMeta.readonly || fieldMeta.hidden) && fieldName in body && !autoInjectFields.has(fieldName)) {
        delete createData[fieldName]
      }
    }

    // 2. autoInject — 系统注入始终覆盖用户提交
    if (autoInjectFields.size > 0) {
      for (const [field, placeholder] of Object.entries(config.autoInject![modelName]!)) {
        if (placeholder === '$auth.userId') {
          createData[field] = auth.userId
        } else if (placeholder === '$auth.role') {
          createData[field] = auth.role
        } else {
          createData[field] = placeholder
        }
      }
    }

    // 清理：去掉 null / 空字符串 / 关系对象，避免 Prisma 混淆
    for (const key of Object.keys(createData)) {
      const val = createData[key]
      if (val === null || val === '' || (typeof val === 'object' && !Array.isArray(val))) {
        delete createData[key]
      }
    }

    // 3. Zod 验证请求数据
    const createSchema = buildCreateSchema(modelMeta, autoInjectFields)
    const zodResult = createSchema.safeParse(createData)
    if (!zodResult.success) {
      const firstIssue = zodResult.error.issues[0]
      return reply.status(400).send({
        statusCode: 400,
        error: 'ValidationError',
        message: firstIssue?.message ?? '请求数据验证失败',
        ...(process.env.NODE_ENV === 'development' && {
          details: zodResult.error.issues.map(i => ({
            field: i.path.join('.'),
            message: i.message,
          })),
        }),
      })
    }
    // Use parsed (clean) data from Zod
    Object.assign(createData, zodResult.data)

    let record: any
    try {
      request.log.info({ createData }, 'Creating record')
      record = await (delegate as any).create({ data: createData })
    } catch (err: any) {
      request.log.error({ err, createData }, 'Prisma create failed')
      return reply.status(400).send({
        statusCode: 400,
        error: 'ValidationError',
        message: `Failed to create ${modelName}: ${err?.message ?? 'unknown error'}`,
      })
    }

    return reply.status(201).send({ data: stripHiddenFields(record, hiddenFields) })
  })

  // ── PATCH /api/{model}/:id — 更新 ──
  fastify.patch(`${prefix}/:id`, async (request, reply) => {
    const { id } = request.params as { id: string }
    const auth = getAuth(request)
    const delegate = getDelegate()

    // 先查
    const where: Record<string, unknown> = { id }
    const deletedFilter_patch = getDeletedFilter(softDeleteField, request.query as Record<string, unknown>)
    if (deletedFilter_patch) {
      Object.assign(where, deletedFilter_patch)
    }

    const existing = await (delegate as any).findFirst({ where })
    if (!existing) {
      return reply.status(404).send({
        statusCode: 404,
        error: 'NotFound',
        message: `${modelName} not found`,
      })
    }

    // 再判权限
    const perm = resolvePermission(modelName, 'update', auth)
    if (!perm) {
      throw new ForbiddenError(`No permission to update this ${modelName}`)
    }
    if (perm !== true) {
      const canUpdate = await (delegate as any).findFirst({
        where: { id, ...(perm as object) },
      })
      if (!canUpdate) {
        throw new ForbiddenError(`No permission to update this ${modelName}`)
      }
    }

    const body = request.body as Record<string, unknown>

    // 移除 readonly 和 hidden 字段（防篡改）
    for (const [fieldName, fieldMeta] of Object.entries(modelMeta.fields)) {
      if (fieldMeta.readonly || fieldMeta.hidden) {
        delete body[fieldName]
      }
    }

    const updated = await (delegate as any).update({
      where: { id },
      data: body,
    })

    return { data: stripHiddenFields(updated, hiddenFields) }
  })

  // ── DELETE /api/{model}/:id — 删除 ──
  fastify.delete(`${prefix}/:id`, async (request, reply) => {
    const { id } = request.params as { id: string }
    const auth = getAuth(request)
    const delegate = getDelegate()

    // 先查
    const where: Record<string, unknown> = { id }
    const deletedFilter_del = getDeletedFilter(softDeleteField, request.query as Record<string, unknown>)
    if (deletedFilter_del) {
      Object.assign(where, deletedFilter_del)
    }

    const existing = await (delegate as any).findFirst({ where })
    if (!existing) {
      return reply.status(404).send({
        statusCode: 404,
        error: 'NotFound',
        message: `${modelName} not found`,
      })
    }

    // 再判权限
    const perm = resolvePermission(modelName, 'delete', auth)
    if (!perm) {
      throw new ForbiddenError(`No permission to delete this ${modelName}`)
    }
    if (perm !== true) {
      const canDelete = await (delegate as any).findFirst({
        where: { id, ...(perm as object) },
      })
      if (!canDelete) {
        throw new ForbiddenError(`No permission to delete this ${modelName}`)
      }
    }

    if (softDeleteField) {
      await (delegate as any).update({
        where: { id },
        data: { [softDeleteField]: new Date().toISOString() },
      })
    } else {
      await (delegate as any).delete({ where: { id } })
    }

    return reply.status(204).send()
  })
}
