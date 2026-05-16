import Fastify from 'fastify'
import cors from '@fastify/cors'
import fastifyStatic from '@fastify/static'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import 'dotenv/config'

import prismaPlugin from '@scaffold/core/prisma/plugin.js'
import errorHandlerPlugin from '@scaffold/core/errors/handler.js'
import { createAuthPlugin } from '@scaffold/core/auth/index.js'
import { MemoryCacheStore } from '@scaffold/core/cache/memory.js'
import { parseSchemaAnnotations } from '@scaffold/core/schema-parser/index.js'
import { loadConfig } from '@scaffold/core/config-loader/index.js'
import { registerAutoRoutes } from '@scaffold/core/api-generator/index.js'

const PORT = parseInt(process.env.PORT ?? '3000', 10)
const HOST = process.env.HOST ?? '0.0.0.0'
const __dirname = path.dirname(fileURLToPath(import.meta.url))

async function main() {
  const fastify = Fastify({ logger: true })

  await fastify.register(cors, {
    origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
    credentials: true,
  })

  await fastify.register(prismaPlugin)
  await fastify.register(errorHandlerPlugin)

  const cacheStore = new MemoryCacheStore()

  // ── 加载 scaffold.config  ──
  // 从服务器 package 位置向上两级 → 项目根目录
  const serverRoot = path.resolve(__dirname, '..')
  const configPaths = [
    path.resolve(serverRoot, '../../scaffold.config.js'),
    path.resolve(serverRoot, '../../scaffold.config.ts'),
  ]
  const existingConfigPath = configPaths.find(p => fs.existsSync(p))
  if (!existingConfigPath) {
    console.error(`❌ scaffold.config.js / .ts not found`)
    console.error(`   looked at:\n     ${configPaths.join('\n     ')}`)
    console.error('   Copy scaffold.config.example.ts to scaffold.config.ts and customize it.')
    process.exit(1)
  }
  console.log(`📄 Loading config from ${existingConfigPath}`)
  const scaffoldConfig = await loadConfig(existingConfigPath)

  await fastify.register(createAuthPlugin(scaffoldConfig.auth, fastify.prisma, cacheStore))

  // Auth Middleware — 仅保护 /api/ 路径
  fastify.addHook('preHandler', async (request, reply) => {
    if (!request.url.startsWith('/api/')) return
    const publicPrefixes = ['/api/auth/', '/api/__schema']
    for (const p of publicPrefixes) { if (request.url.startsWith(p)) return }
    const authHeader = request.headers.authorization
    if (!authHeader?.startsWith('Bearer ')) {
      return reply.status(401).send({ statusCode: 401, error: 'Unauthorized', message: 'Missing or invalid authorization header' })
    }
    const payload = await fastify.auth.verifyToken(authHeader.slice(7))
    if (!payload) {
      return reply.status(401).send({ statusCode: 401, error: 'Unauthorized', message: 'Invalid or expired token' })
    }
    request.auth = payload
  })

  // Schema → Auto Routes
  const schemaPath = path.join(__dirname, '../prisma/schema.prisma')
  const schemaContent = fs.readFileSync(schemaPath, 'utf-8')
  const schemaMeta = parseSchemaAnnotations(schemaContent)

  const systemModels = new Set(['User'])
  const filteredMeta = { models: Object.fromEntries(Object.entries(schemaMeta.models).filter(([n]) => !systemModels.has(n))) }

  registerAutoRoutes(fastify, filteredMeta, scaffoldConfig)

  // Auth Routes
  fastify.post('/api/auth/login', async (request, reply) => {
    const { email, password } = request.body as Record<string, string>
    if (!email || !password) return reply.status(400).send({ statusCode: 400, error: 'ValidationError', message: 'Email and password are required' })
    const user = await (fastify.prisma as any).user.findUnique({ where: { email } })
    if (!user || !(await fastify.auth.verifyPassword(password, user.password))) {
      return reply.status(401).send({ statusCode: 401, error: 'Unauthorized', message: 'Invalid email or password' })
    }
    const token = fastify.auth.signToken(user.id)
    const role = await fastify.auth.resolveRole(user.id)
    return { data: { token, userId: user.id, role, name: user.name, email: user.email } }
  })

  fastify.post('/api/auth/register', async (request, reply) => {
    const { email, password, name } = request.body as Record<string, string>
    if (!email || !password) return reply.status(400).send({ statusCode: 400, error: 'ValidationError', message: 'Email and password are required' })
    if (password.length < 6) return reply.status(400).send({ statusCode: 400, error: 'ValidationError', message: 'Password must be at least 6 characters' })
    if (await (fastify.prisma as any).user.findUnique({ where: { email } })) {
      return reply.status(409).send({ statusCode: 409, error: 'Conflict', message: 'A user with this email already exists' })
    }
    const hashed = await fastify.auth.hashPassword(password)
    const user = await (fastify.prisma as any).user.create({ data: { email, name: name ?? email.split('@')[0], password: hashed, role: 'user' } })
    const token = fastify.auth.signToken(user.id)
    return reply.status(201).send({ data: { token, userId: user.id, role: user.role, name: user.name, email: user.email } })
  })

  fastify.get('/api/auth/me', async (request, reply) => {
    if (!request.auth) return reply.status(401).send({ statusCode: 401, error: 'Unauthorized', message: 'Not authenticated' })
    const user = await (fastify.prisma as any).user.findUnique({
      where: { id: request.auth.userId }, select: { id: true, email: true, name: true, role: true },
    })
    return { data: user }
  })

  fastify.get('/health', async () => ({ status: 'ok' }))

  // ── Schema Metadata API ──
  fastify.get('/api/__schema', async () => {
    return { models: filteredMeta.models }
  })

  // ── 托管前端静态文件（SPA）──
  const webDist = path.join(__dirname, '../../web/dist')
  if (fs.existsSync(webDist)) {
    await fastify.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      wildcard: false,
    })

    // SPA fallback: 非 API / 非静态资源 → index.html
    fastify.setNotFoundHandler((request, reply) => {
      if (!request.url.startsWith('/api/')) {
        return reply.sendFile('index.html', webDist)
      }
      reply.status(404).send({
        statusCode: 404,
        error: 'Not Found',
        message: `Route ${request.method}:${request.url} not found`,
      })
    })
  }

  await fastify.listen({ port: PORT, host: HOST })
  console.log(`🚀 Scaffold server at http://localhost:${PORT}`)
}

main().catch(e => { console.error('FATAL:', e); process.exit(1) })
