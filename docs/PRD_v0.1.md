# Scaffold —— 轻量数据库脚手架

> **定位**：Airtable 的易用性 + Supabase 的开放性 + Prisma 的类型安全。  
> **目标用户**：独立开发者、小团队、需要快速搭后台的非技术创始人。  
> **核心承诺**：5 分钟从 Schema 到可运行的全栈后台。

---

## 1. 项目定位与边界

### 1.1 一句话描述
Scaffold 是一个基于 **Prisma Schema** 的轻量数据库脚手架。用户通过可视化界面（或直接编辑 Schema 文件）定义数据模型，系统自动生成：
- 类型安全的 REST API
- 带权限控制的管理后台（Vue 3）
- TypeScript 类型定义
- 数据库迁移脚本

### 1.2 不做的事（MVP 内）
- 不替代 Prisma：`schema.prisma` 必须保持 **100% Prisma 原生可解析**；Scaffold 只读取文档注释中的元数据，不引入自定义字段 attribute。
- 不做复杂 BI/图表：那是 QueryLens 的范围。
- 不做实时协作：v1.0 不考虑多人同时编辑同一条记录（CRDT/OT）。
- 不做原生移动端：管理后台为桌面优化，移动端仅保证可用。
- 不做多租户（Tenant Isolation）：v1.0 只支持单实例多用户，不隔离数据库。

---

## 2. 核心设计哲学

| 原则 | 说明 |
|------|------|
| **Schema 定义数据，Config 定义行为** | 数据模型在 `schema.prisma` 中定义；权限、认证等安全关键逻辑集中在 `scaffold.config.ts` 中管理。字段级的轻量 UI 标记（label、type、hidden）写在 Schema 文档注释里，保持 Prisma 原生兼容。 |
| **本地优先** | 默认 SQLite，零配置启动；PostgreSQL 通过环境变量一键切换。 |
| **渐进式暴露复杂度** | 新手用 UI 点选，进阶用户直接写 Schema 文件，专家手写 SQL 迁移。 |
| **安全逻辑集中可见** | 权限规则写在 `scaffold.config.ts` 中，PR review 时一眼可审，不散落在几十个模型的注释里。 |

---

## 3. 技术架构

### 3.1 技术栈

| 层级 | 选型 | 理由 |
|------|------|------|
| Monorepo | pnpm workspace | 磁盘省、依赖共享、内部包引用无版本烦恼 |
| 后端运行时 | Node.js 20+ + TypeScript | 开发效率优先，生态成熟 |
| Web 框架 | Fastify | 比 Express 快，插件体系完善，内存友好 |
| ORM/迁移 | Prisma | Schema 即代码，类型生成一流，SQLite/PostgreSQL 双支持 |
| 数据库 | SQLite（默认）/ PostgreSQL | MVP 零配置；生产切换只需改 `DATABASE_URL` |
| 缓存/会话 | 接口抽象 + 内存实现（MVP） | 定义 `CacheStore` / `SessionStore` 接口，MVP 用内存实现，后期无缝切 Redis |
| 前端框架 | Vue 3 + Vite + TailwindCSS | 编译快，老机器友好 |
| UI 组件库 | Naive UI | 组件齐全（表格内置虚拟滚动、DatePicker、Toast），设计精致，中文文档优先，Tree shaking 自动 |
| 表单校验 | VeeValidate + Zod | 校验逻辑与 UI 组件解耦；Zod schema 与后端共享定义，实现前后端同构校验 |
| API 风格 | REST + OpenAPI 3.0 | 简单直接，LLM 辅助生成代码时理解成本低 |
| 认证 | JWT (userId-only) + bcrypt | JWT 仅存 `sub`（userId），角色运行时从 DB/缓存读取，角色变更即时生效 |

### 3.2 部署形态

```bash
# 形态 A：本地开发（默认）
npx scaffold-cli@latest init my-project
cd my-project && pnpm dev
# → SQLite 文件 + Node 后端 + Vite 前端，一键启动

# 形态 B：服务器部署（Docker）
docker compose up
# → PostgreSQL + Node 后端 + Nginx 静态前端
```

### 3.3 Prisma + Fastify 集成规范

Prisma Client 的生命周期必须正确管理，避免连接泄露和内存问题。

#### Prisma Client 单例注册

```typescript
// packages/core/src/prisma/plugin.ts
import fp from 'fastify-plugin'
import { PrismaClient } from '@prisma/client'

export default fp(async (fastify) => {
  const prisma = new PrismaClient({
    log: process.env.NODE_ENV === 'development'
      ? ['query', 'warn', 'error']
      : ['warn', 'error'],
  })

  await prisma.$connect()
  fastify.decorate('prisma', prisma)

  // 服务关闭时断开连接，防止泄露
  fastify.addHook('onClose', async () => {
    await prisma.$disconnect()
  })
})
```

#### SQLite 专用优化

```typescript
// packages/core/src/prisma/client.ts
import { PrismaClient } from '@prisma/client'

export function createPrismaClient(databaseUrl: string) {
  const isSQLite = databaseUrl.startsWith('file:')

  return new PrismaClient({
    log: isSQLite ? ['warn', 'error'] : ['query', 'warn', 'error'],
    datasources: { db: { url: databaseUrl } },
  })
}

// SQLite 启动时执行 PRAGMA 优化
export async function configureSQLite(prisma: PrismaClient) {
  await prisma.$executeRawUnsafe('PRAGMA journal_mode = WAL')
  await prisma.$executeRawUnsafe('PRAGMA busy_timeout = 5000')
  await prisma.$executeRawUnsafe('PRAGMA synchronous = NORMAL')
  await prisma.$executeRawUnsafe('PRAGMA cache_size = -20000')  // 20MB 缓存
}
```

#### 权限查询中间件

```typescript
// packages/core/src/prisma/middleware.ts
import { Prisma } from '@prisma/client'

interface AuthContext {
  userId: string
  role: string
}

// ScaffoldPrismaClient: 包装 PrismaClient，为列表查询自动注入权限 where 条件
//
// ⚠️ 安全边界说明：
// 本中间件只拦截"列表/聚合类"查询（findMany / findFirst / count / aggregate / groupBy），
// 并自动合并权限过滤条件。以下操作不在此处处理，必须由路由层手工判权：
//   - findUnique → 路由层先按主键取记录，再用 read 规则二次判权
//   - create / update / delete → 路由层分别处理 create 权限和"先查后判"的写操作
// 如果将来有内部代码直接调用 findUnique 而不走路由层判权，将绕过行级权限。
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
          const normalizedAuth = auth ?? { userId: '', role: 'anon' }

          // 映射 Prisma 操作到 Scaffold action；只对列表/聚合查询自动注入
          const actionMap: Record<string, string> = {
            findMany: 'read', findFirst: 'read',
            count: 'read', aggregate: 'read', groupBy: 'read',
          }

          const action = actionMap[operation]
          if (!action) return query(args)

          const permWhere = getPermissionWhere(model, action, normalizedAuth)
          if (!permWhere || permWhere === false) {
            // deny-all: 拒绝未授权操作
            throw new ForbiddenError(`No permission for ${action} on ${model}`)
          }

          // true = 无条件允许；对象 = 合并到 where 条件
          // 注意：无论 args 中是否已有 where，都必须注入权限条件
          if (permWhere !== true) {
            args.where = args.where ? { AND: [args.where, permWhere] } : permWhere
          }

          return query(args)
        }
      }
    }
  })
}
```

#### 缓存/会话接口抽象

```typescript
// packages/core/src/cache/types.ts
export interface CacheStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string, ttlSeconds?: number): Promise<void>
  delete(key: string): Promise<void>
}

// packages/core/src/session/types.ts
export interface SessionStore {
  get(sessionId: string): Promise<SessionData | null>
  set(sessionId: string, data: SessionData, ttlSeconds: number): Promise<void>
  destroy(sessionId: string): Promise<void>
}

// packages/core/src/session/memory.ts
export class MemorySessionStore implements SessionStore {
  private store = new Map<string, { data: SessionData; expiresAt: number }>()

  // MVP 实现：内存 Map + TTL 过期清理
  // ⚠️ 仅适用于单进程开发环境。生产环境多进程/多实例务必切换为 RedisSessionStore。
  //    构造函数中检测 NODE_ENV === 'production' 时发出 warn 日志。
  async get(sessionId: string): Promise<SessionData | null> {
    const entry = this.store.get(sessionId)
    if (!entry) return null
    if (Date.now() > entry.expiresAt) {
      this.store.delete(sessionId)
      return null
    }
    return entry.data
  }

  async set(sessionId: string, data: SessionData, ttlSeconds: number): Promise<void> {
    this.store.set(sessionId, {
      data,
      expiresAt: Date.now() + ttlSeconds * 1000,
    })
  }

  async destroy(sessionId: string): Promise<void> {
    this.store.delete(sessionId)
  }
}

// 后期 Redis 实现只需：
// export class RedisSessionStore implements SessionStore { ... }
```

### 3.4 统一错误映射层

后端需要将不同来源的错误统一映射为 HTTP 响应：

```typescript
// packages/core/src/errors/handler.ts

// Prisma 错误 → HTTP 状态码
const PRISMA_ERROR_MAP: Record<string, { status: number; message: string }> = {
  P2002: { status: 409, message: 'Record already exists (unique constraint violation)' },
  P2025: { status: 404, message: 'Record not found' },
  P2003: { status: 400, message: 'Foreign key constraint failed' },
  P2014: { status: 400, message: 'Required relation missing' },
}

// Fastify 全局错误处理插件
export default fp(async (fastify) => {
  fastify.setErrorHandler((error, request, reply) => {
    // Prisma 已知错误
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const mapped = PRISMA_ERROR_MAP[error.code]
      if (mapped) {
        return reply.status(mapped.status).send({
          statusCode: mapped.status,
          error: error.code,
          message: mapped.message,
          ...(process.env.NODE_ENV === 'development' && { meta: error.meta }),
        })
      }
    }

    // Zod 校验错误
    if (error instanceof ZodError) {
      return reply.status(400).send({
        statusCode: 400,
        error: 'ValidationError',
        message: 'Request validation failed',
        details: error.issues.map(i => ({
          field: i.path.join('.'),
          message: i.message,
        })),
      })
    }

    // HTTP 错误（fastify-http-errors）
    if ('statusCode' in error && error.statusCode >= 400) {
      return reply.status(error.statusCode).send({
        statusCode: error.statusCode,
        error: error.name,
        message: error.message,
      })
    }

    // 未知错误：不暴露内部细节
    request.log.error(error)
    return reply.status(500).send({
      statusCode: 500,
      error: 'InternalServerError',
      message: 'An unexpected error occurred',
    })
  })
})
```

---

## 4. Schema DSL 规范（核心）

Scaffold 采用**混合配置模式**：

- **`schema.prisma`**：定义数据模型 + 字段级 UI/渲染标记（仅文档注释，轻量、就近、IDE 友好）
- **`scaffold.config.ts`**：定义权限、认证、全局行为（TypeScript 文件，类型安全、集中管理、PR 可审）

### 4.1 注释标记总览（字段级轻量标记）

注释仅承载**不影响安全的字段级配置**，且必须写在 Prisma 可接受的文档注释中。格式如下：

```prisma
/// @scaffold.label("客户")
/// @scaffold.ui({ width: 240 })
model Customer {
  /// @scaffold.label("客户名称")
  /// @scaffold.searchable
  /// @scaffold.ui({ width: 240 })
  name String
}
```

约束：

- `@scaffold.*` 只能出现在 `///` 文档注释中，不能写成 Prisma 字段 attribute。
- `schema.prisma` 单独交给 Prisma CLI 时也必须可通过解析。
- 注释解析失败只影响 UI/生成行为，不得影响认证、权限和数据安全。

| 标记 | 作用域 | 示例 | 说明 |
|------|--------|------|------|
| `@scaffold.label` | 字段/模型 | `"客户名称"` | 前端显示名，缺省用 camelCase 转标题 |
| `@scaffold.type` | 字段 | `"email"` | 覆盖 Prisma 底层类型，指定业务渲染类型 |
| `@scaffold.ui` | 字段 | `{ width: 200, sortable: true }` | 前端表格/表单渲染参数 |
| `@scaffold.softDelete` | 字段 | 无参数 | 标记该字段为软删除标志（通常配 `DateTime?`） |
| `@scaffold.hidden` | 字段 | 无参数 | 列表、详情、表单默认不渲染；API 响应中**绝不返回该字段**（硬拦截，即使显式 `?select=` 也忽略） |
| `@scaffold.readonly` | 字段 | 无参数 | 前端表单只读，创建/更新时忽略 |
| `@scaffold.default` | 字段 | `"now"` / `"uuid"` / `"autoIncrement"` | 覆盖前端默认值提示 |
| `@scaffold.searchable` | 字段 | 无参数 | 允许全局搜索命中该字段 |
| `@scaffold.validate` | 字段 | `{ min: 1, max: 100, email: true }` | 后端校验规则（前端同步） |

> **不写在注释里的**：`@scaffold.permission`（已迁移至 `scaffold.config.ts`，见 §5）

### 4.2 scaffold.config.ts 规范（系统级配置）

系统级配置集中在 `scaffold.config.ts` 中，TypeScript 类型定义提供完整的自动补全和编译时校验。

```typescript
// scaffold.config.ts
import { defineConfig } from '@scaffold/core'

export default defineConfig({
  // ─── 认证配置 ───
  auth: {
    roles: ['anon', 'user', 'admin'],
    jwt: {
      secret: env('JWT_SECRET'),
      accessTokenExpiresIn: '15m',
      // v0.1 仅签发 access token；refresh token 机制留到 v0.2+
      refreshTokenExpiresIn: '7d',
    },
    // 自定义 User 模型中的角色字段名
    userRoleField: 'role',
    // 角色缓存 TTL（秒），MVP 阶段用内存缓存，生产切 Redis 后仍然有效
    roleCacheTTL: 300,
  },

  // ─── 权限规则 ───
  // 安全关键逻辑集中在此，PR review 时一眼可审
  permissions: {
    Customer: {
      user: {
        read:   { createdById: '$auth.userId' },
        update: { createdById: '$auth.userId' },
        delete: { createdById: '$auth.userId' },
        create: true,  // 允许创建，createdById 自动注入当前用户
      },
      admin: '*',
    },
    Order: {
      user: {
        read:   { customer: { createdById: '$auth.userId' } },
        create: true,
      },
      admin: '*',
    },
    // 未定义权限的模型，默认 deny-all
  },

  // ─── 创建时自动注入字段 ───
  // 解决 create 操作的权限问题：创建时自动填入当前用户 ID
  autoInject: {
    Customer: { createdById: '$auth.userId' },
    Order:    {},  // Order 通过关系自动关联
  },

  // ─── 全局默认值 ───
  defaults: {
    pageSize: 20,
    maxPageSize: 100,
    searchLimit: 50,
  },
})
```

#### scaffold.config.ts 类型定义

```typescript
// @scaffold/core 导出的类型
interface ScaffoldConfig {
  auth: AuthConfig
  permissions: PermissionMap
  autoInject?: AutoInjectMap
  defaults?: GlobalDefaults
}

interface AuthConfig {
  roles: string[]
  jwt: {
    secret: string
    accessTokenExpiresIn: string
    refreshTokenExpiresIn: string
  }
  userRoleField: string
  roleCacheTTL: number  // 角色缓存 TTL（秒），默认 300
}

// v0.1 中权限条件只允许对象形式，避免引入自定义字符串 DSL
type PermissionCondition = Record<string, unknown> | boolean

interface ModelPermissions {
  [role: string]: {
    [action in 'create' | 'read' | 'update' | 'delete']?: PermissionCondition
  } | '*'  // '*' = 该角色拥有所有操作权限
}

interface PermissionMap {
  [modelName: string]: ModelPermissions
}
```

### 4.3 完整 Schema 示例

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "sqlite"
  url      = env("DATABASE_URL")
}

model Customer {
  /// @scaffold.label("客户")
  id          String    @id @default(uuid())
  /// @scaffold.label("客户名称")
  /// @scaffold.searchable
  /// @scaffold.ui({ width: 240 })
  name        String
  /// @scaffold.label("邮箱")
  /// @scaffold.type("email")
  email       String    @unique
  /// @scaffold.label("电话")
  /// @scaffold.type("phone")
  /// @scaffold.hidden
  phone       String?
  /// @scaffold.label("状态")
  /// @scaffold.type("singleSelect")
  /// @scaffold.ui({ options: [{ label: "正常", value: "active" }, { label: "归档", value: "archived" }] })
  status      String    @default("active")
  /// @scaffold.label("预算")
  /// @scaffold.type("currency")
  /// @scaffold.ui({ symbol: "¥", precision: 2 })
  budget      Decimal?
  /// @scaffold.label("头像")
  /// @scaffold.type("image")
  avatar      String?
  /// @scaffold.label("备注")
  /// @scaffold.type("longText")
  notes       String?
  /// @scaffold.softDelete
  deletedAt   DateTime?
  /// @scaffold.readonly
  createdAt   DateTime  @default(now())
  /// @scaffold.readonly
  updatedAt   DateTime  @updatedAt
  /// @scaffold.hidden
  /// @scaffold.readonly
  createdById String
  createdBy   User      @relation(fields: [createdById], references: [id])
  orders      Order[]   @relation("CustomerOrders")

  @@index([email])
  @@map("customers")
}

model Order {
  /// @scaffold.label("订单")
  id         String   @id @default(uuid())
  /// @scaffold.label("金额")
  /// @scaffold.type("currency")
  /// @scaffold.ui({ symbol: "¥" })
  amount     Decimal
  /// @scaffold.label("订单状态")
  /// @scaffold.type("singleSelect")
  /// @scaffold.ui({ options: ["pending", "paid", "shipped", "cancelled"] })
  status     String   @default("pending")
  /// @scaffold.label("客户")
  customerId String
  customer   Customer @relation("CustomerOrders", fields: [customerId], references: [id])
  /// @scaffold.readonly
  createdAt  DateTime @default(now())
}

model User {
  id       String      @id @default(uuid())
  email    String      @unique
  name     String?
  role     String      @default("user") // user | admin
  /// @scaffold.hidden
  password String      // 永远不暴露给前端
  customers Customer[]
}
```

### 4.4 字段类型映射表

Scaffold 的 `@scaffold.type` 是**业务渲染类型**，前端据此决定组件，后端据此决定校验规则。

| Scaffold 类型 | 底层 Prisma 类型 | 前端组件 | 后端校验 | 备注 |
|---------------|------------------|----------|----------|------|
| `text` | String | Input | `z.string().max(255)` | 默认 fallback |
| `longText` | String | Textarea | `z.string()` | 多行文本 |
| `email` | String | Input + 邮箱图标 | `z.string().email()` | 自动加唯一索引建议 |
| `phone` | String | Input | `z.string().regex()` | 宽松校验，支持国际号 |
| `url` | String | Input + 外链图标 | `z.string().url()` | |
| `number` | Int / BigInt | Number Input | `z.number().int()` | |
| `decimal` / `currency` | Decimal / Float | Number Input + 格式化 | `z.number()` | `currency` 带货币符号 |
| `percent` | Decimal | Number Input + % | `z.number().min(0).max(100)` | |
| `date` | DateTime | DatePicker | `z.date()` | 仅日期 |
| `dateTime` | DateTime | DateTimePicker | `z.date()` | 日期+时间 |
| `checkbox` | Boolean | Switch | `z.boolean()` | |
| `singleSelect` | String / Enum | Select / Radio | `z.enum()` | `@scaffold.ui({ options: [...] })` 必配。options 支持两种格式：① 字符串数组（label 自动取 value 的 `StartCase` 形式）；② `[{label, value, color?}]` 对象数组 |
| `multiSelect` | `Json` / `String` | MultiSelect / Tags | `z.array(z.string())` | v0.1 不依赖原生数组类型 |
| `image` | String | ImageUploader | `z.string()` | 存 URL，本地/云存储 |
| `file` | String | FileUploader | `z.string()` | 存 URL |
| `link` | 关系字段 | RelationPicker | 外键校验 | 自动识别 `@relation` |
| `json` | Json | JsonEditor | `z.record(z.any())` | 高级用户专用 |

### 4.5 关系（Relation）的交互定义

用户在前端新建字段时选类型"关联"，只需指定：
1. **目标模型**（如 `Order`）
2. **关系类型**：`one-to-many` / `many-to-one` / `one-to-one`
3. **是否显示反向字段**（Scaffold 自动在目标模型生成反向关系）

Scaffold 自动处理底层 Prisma 语法，用户无需手写 `fields` / `references`。

---

## 5. 权限模型

### 5.1 角色系统

内置极简角色，不引入 RBAC 库。角色列表在 `scaffold.config.ts` 的 `auth.roles` 中定义：
- `anon`：未登录；默认不允许访问业务模型，只有显式 public route 可放行
- `user`：普通登录用户
- `admin`：管理员（通配符 `'*'`）

角色存在 `User.role` 字段。**JWT payload 仅携带 `sub`（userId），不携带 `role`**。角色在每次请求时从数据库/缓存读取（见 §5.6），确保角色变更即时生效。

### 5.2 行级权限（Row-Level Security）

权限规则写在 `scaffold.config.ts` 的 `permissions` 字段中。v0.1 不引入自定义字符串 DSL，而是直接使用可映射到 Prisma `where` 的对象结构。

```typescript
// scaffold.config.ts
permissions: {
  Customer: {
    user: {
      read:   { createdById: '$auth.userId' },
      update: { createdById: '$auth.userId' },
      delete: { createdById: '$auth.userId' },
      create: true,
    },
    admin: '*',
  },
  Order: {
    user: {
      read: { customer: { createdById: '$auth.userId' } },
      create: true,
    },
    admin: '*',
  },
}
```

**实现机制**：
- 后端封装 `ScaffoldPrismaClient`，只对列表查询和关联查询自动注入权限过滤。
- `action` 支持：`create`, `read`, `update`, `delete`。
- 权限条件中的 `'$auth.xxx'` 是占位符，运行时替换为当前认证上下文。
- 支持跨关系过滤：`{ customer: { createdById: '$auth.userId' } }` 表示"用户只能看自己客户下的订单"。
- 权限值为 `true` 表示无条件允许，`'*'` 表示该角色拥有所有操作权限。
- 未定义权限的模型默认 **deny-all**（需显式授权）。

**操作策略**：

- `findMany` / `count` / `aggregate`：自动合并权限 `where`。
- `findUnique` / `GET /:id`：先按主键取记录，再按 read 规则做二次判权；未通过时统一返回 404（避免泄露记录存在信息）。
- `update` / `delete` / `PATCH /:id`：先按主键取记录并判权，再执行写操作；不能只依赖 `where AND` 注入。
- 未认证请求不进入“默认放行”路径；若没有 public route 配置，按 `anon` 或 deny-all 处理。

### 5.3 Create 操作的权限与自动注入

create 操作的 `where` 条件没有意义（记录尚不存在），因此 create 权限使用布尔值：
- `create: true` —— 允许创建
- `create: false` / 未定义 —— 禁止创建

为防止用户在 POST body 中伪造 `createdById` 等所有者字段，通过 `autoInject` 配置在创建时自动注入：

```typescript
autoInject: {
  Customer: { createdById: 'auth.userId' },
}
```

后端在处理 create 请求时：
1. 检查 create 权限
2. 从 `autoInject` 读取需要自动填充的字段
3. 用当前用户信息覆盖请求体中的对应字段（用户提交的值被丢弃）

### 5.4 字段级控制

- `@scaffold.hidden`：前端列表/详情页/表单不渲染，API 响应中**绝不返回该字段**（硬拦截，即使显式 `?select=` 也忽略）。适用于 `password`、`createdById` 等敏感/内部字段。
- `@scaffold.readonly`：前端表单禁用编辑，创建/更新接口忽略该字段（防篡改 `createdAt`）。

> **MVP 不做**：字段级脱敏（如手机号 `138****8888`）、动态列权限（不同角色看到不同列）。

### 5.5 权限配置的校验

`scaffold.config.ts` 在项目启动时自动校验：
- 引用的模型名是否存在于 Schema 中（防止拼写错误）
- 引用的字段名是否存在于对应模型中
- 角色名是否在 `auth.roles` 中注册
- 权限条件对象是否能映射到合法 Prisma `where`

校验失败时，服务拒绝启动并输出明确的错误信息。

### 5.6 角色解析机制（JWT userId-only）

JWT 仅包含 `sub`（userId），角色在请求生命周期内解析：

```typescript
// packages/core/src/auth/role-resolver.ts

interface RoleResolverOptions {
  /** 角色缓存 TTL，单位秒。默认 300（5 分钟） */
  cacheTTL?: number
}

export function createRoleResolver(
  prisma: PrismaClient,
  cacheStore: CacheStore,
  options: RoleResolverOptions = {},
) {
  const { cacheTTL = 300 } = options

  return async function resolveRole(userId: string): Promise<string | null> {
    // 1. 先查缓存
    const cacheKey = `role:${userId}`
    const cached = await cacheStore.get(cacheKey)
    if (cached) return cached

    // 2. 缓存未命中，查数据库
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    })
    if (!user) return null

    // 3. 写入缓存
    await cacheStore.set(cacheKey, user.role, cacheTTL)
    return user.role
  }
}
```

**认证中间件流程**：

```
请求进入 → 验证 JWT 签名 → 提取 userId → resolveRole(userId) → 挂载到 request.auth
                                              ↓
                                    缓存命中 → 直接返回
                                    缓存未命中 → 查 DB → 写缓存 → 返回
```

**角色变更时的缓存失效**：

```typescript
// packages/core/src/auth/invalidate-role.ts
// 在用户角色变更的写操作后调用
export async function invalidateRoleCache(cacheStore: CacheStore, userId: string) {
  await cacheStore.delete(`role:${userId}`)
}
```

**MVP 阶段（内存缓存）**：角色解析 = 内存 Map 查询，延迟 < 1ms。
**生产阶段（Redis 缓存）**：角色解析 = Redis GET，延迟 < 5ms，缓存 TTL 5 分钟。

---

## 6. 后端自动生成规范

### 6.1 REST API 路由

每张模型自动生成标准 CRUD，路由前缀 `/api/{modelKebab}`：

| 方法 | 路由 | 说明 | 权限检查 |
|------|------|------|----------|
| GET | `/api/customers` | 列表 + 分页 + 筛选 + 排序 | read |
| GET | `/api/customers/:id` | 单条详情 | read |
| POST | `/api/customers` | 创建 | create |
| PATCH | `/api/customers/:id` | 部分更新 | update |
| DELETE | `/api/customers/:id` | 软删除（若存在 `@scaffold.softDelete`） | delete |

### 6.2 查询参数白名单与防护

为防止恶意查询注入，所有查询参数必须通过白名单校验：

```
GET /api/customers?
  page=1&pageSize=20
  &sort=-createdAt,name          // 排序：- 倒序
  &where[status]=active          // 等值筛选
  &where[createdAt][gte]=2024-01-01  // 范围筛选
  &search=张三                    // 全局搜索（仅 @scaffold.searchable 字段）
  &select=id,name,email           // 字段裁剪（控制 hidden 字段暴露）
  &include=orders                 // 关联预加载
```

**防护规则**：

| 规则 | 说明 |
|------|------|
| `where` 字段白名单 | 只允许模型中存在且未标记 `@scaffold.hidden` 的字段出现在 `where` 条件中 |
| `where` 操作符白名单 | 仅允许 `eq`、`ne`、`gt`、`gte`、`lt`、`lte`、`in`、`contains`、`startsWith`、`endsWith` |
| `where` 最大嵌套深度 | 2 层（如 `customer.createdById`），防止构造深度关联查询 |
| `include` 白名单 | 只允许 Schema 中定义的直接关联字段 |
| `pageSize` 上限 | 由 `defaults.maxPageSize` 控制，默认 100 |
| `select` + `@scaffold.hidden` | hidden 字段在 API 响应中硬拦截，`?select=` 参数中包含 hidden 字段时忽略该字段（不报错，静默剔除） |

补充约束：

- v0.1 的 `GET /:id`、`PATCH /:id`、`DELETE /:id` 先走主键查询，再做权限判定，不复用列表查询参数解析器。
- `include` 返回的关联数据同样要递归经过模型级权限和 hidden 字段过滤。

### 6.3 响应格式

```json
{
  "data": [...],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "total": 156,
    "totalPages": 8
  }
}
```

### 6.4 错误格式

统一使用 Fastify 的 `http-errors`：
```json
{
  "statusCode": 403,
  "error": "Forbidden",
  "message": "You do not have permission to update this record."
}
```

---

## 7. 前端自动生成规范

### 7.1 列表页（List View）

- **表格**：基于 Naive UI `<n-data-table>`，内置虚拟滚动（`max-height` + `virtual-scroll`，> 500 行自动启用）。
- **列**：按 `@scaffold.ui({ width })` 渲染宽度；支持拖拽调整列宽（Naive UI `resizable`）。
- **筛选栏**：自动根据字段类型生成筛选器：
  - `text/email/phone` → 模糊搜索输入框（`<n-input>`）
  - `singleSelect/multiSelect` → 下拉多选（`<n-select>`）
  - `date/dateTime` → 日期范围选择器（`<n-date-picker>`）
  - `number/currency` → 数字范围
- **操作列**：根据权限动态显示"编辑"/"删除"按钮（`<n-button>`）。
- **批量操作**：不纳入 v0.1 P0。

### 7.2 表单页（Create / Edit）

- **布局**：单栏为默认；复杂的关联预览和操作日志放到后续版本。
- **字段顺序**：默认按 Schema 字段声明顺序，后期支持 `@scaffold.ui({ order: 1 })`。
- **关联字段**：`link` 类型渲染为 RelationPicker：
  - 输入即搜索目标表（debounce 300ms）
  - 支持快捷创建（弹窗新建关联记录，不跳转页面）
- **校验**：前端用 VeeValidate + Zod。Zod schema 从 Prisma 字段类型 + `@scaffold.validate` 注释自动推导，VeeValidate 负责响应式错误状态和提交拦截；后端 Fastify 用同一套 Zod schema 做二次校验（前后端同构校验）。

### 7.3 详情页（Detail View）

- 只读展示，关联数据以子表格/卡片形式嵌入（如 Customer 详情页底部显示 Orders 列表）。
- v0.1 不提供带鉴权的分享链接。

---

## 8. Monorepo 目录结构

```
scaffold/                          ← Git 根目录
├── package.json                   ← pnpm workspace 根
├── pnpm-workspace.yaml
├── turbo.json                     ← 构建流水线（可选）
├── packages/
│   ├── core/                      ← 核心共享包（原 ForgeKit，不独立发布）
│   │   ├── src/
│   │   │   ├── auth/              ← JWT 签发/校验、密码哈希、角色解析（role-resolver）
│   │   │   ├── rbac/              ← 权限解析、where 条件注入
│   │   │   ├── prisma/            ← Prisma Client 单例插件、SQLite 优化、查询中间件
│   │   │   ├── schema-parser/     ← 解析 @scaffold 注释标记（字段级）
│   │   │   ├── config-loader/     ← 加载 & 校验 scaffold.config.ts
│   │   │   ├── cache/             ← CacheStore 接口 + MemoryCacheStore 实现
│   │   │   ├── session/           ← SessionStore 接口 + MemorySessionStore 实现
│   │   │   ├── errors/            ← 统一错误映射层（Prisma/Zod/HTTP → 标准响应）
│   │   │   ├── api-generator/     ← 根据 Schema + Config 生成 Fastify 路由
│   │   │   └── types/             ← 共享 TS 类型（含 ScaffoldConfig 类型定义）
│   │   └── package.json
│   ├── ui/                        ← 共享前端组件包（基于 Naive UI + VeeValidate + Zod）
│   │   ├── src/
│   │   │   ├── components/        ← FormBuilder, RelationPicker, FilterBar（封装 Naive UI）
│   │   │   ├── composables/       ← useScaffold, usePermission, useZodForm
│   │   │   └── styles/            ← Tailwind 预设 + Naive UI 主题覆盖
│   │   └── package.json
│   └── config/                    ← 共享 ESLint / TS 配置
├── apps/
│   ├── server/                    ← Fastify 后端
│   │   ├── src/
│   │   │   ├── plugins/           ← Prisma、Auth、Swagger 注册
│   │   │   ├── routes/            ← 自动生成的路由挂载点
│   │   │   └── index.ts           ← 入口
│   │   ├── prisma/
│   │   │   └── schema.prisma      ← 用户自定义 Schema（数据模型真相源）
│   │   ├── scaffold.config.ts     ← 权限、认证、全局行为配置（行为真相源）
│   │   └── package.json
│   └── web/                       ← Vue 3 管理后台
│       ├── src/
│       │   ├── views/             ← 自动生成的页面（列表/表单/详情）
│       │   ├── router/            ← 自动生成的路由配置
│       │   └── main.ts
│       └── package.json
├── scaffold.config.example.ts     ← 配置模板（随 CLI init 复制到用户项目）
├── docker-compose.yml             ← PostgreSQL 生产模板
└── README.md
```

**依赖关系**：`apps/server` 和 `apps/web` 都依赖 `packages/core` 和 `packages/ui`；`packages/ui` 依赖 `packages/core` 的类型定义（`types/` 目录）和 Zod schema 生成器，并基于 Naive UI + VeeValidate 封装表单/表格组件。

---

## 9. MVP 功能边界（v0.1.0）

### 9.1 必须实现（P0）

- [ ] **Schema 解析引擎**：读取 `/// @scaffold.xxx` 注释，输出 JSON 元数据（仅字段级标记）。
- [ ] **Config 加载器**：加载 `scaffold.config.ts`，启动时校验权限配置的合法性。
- [ ] **Prisma 迁移集成**：`scaffold migrate` 命令 = `prisma migrate dev` 的封装。
- [ ] **Prisma + Fastify 集成**：单例注册插件 + SQLite PRAGMA 优化 + ScaffoldPrismaClient 权限中间件。
- [ ] **自动 REST API**：每张模型生成 CRUD + 分页/筛选/排序/搜索 + 查询参数白名单防护。
- [ ] **统一错误映射层**：Prisma/Zod/HTTP 错误统一映射为标准 JSON 响应。
- [ ] **JWT 认证（userId-only）**：JWT 仅签发 `sub`（userId），运行时从 DB/缓存解析角色。
- [ ] **角色解析 + 缓存**：`role-resolver` 模块，支持内存缓存（MVP），接口兼容 Redis（后期）。
- [ ] **行级权限**：列表查询自动注入 `where`，单条读写先查后判。
- [ ] **Create 自动注入**：根据 `autoInject` 配置，创建时自动填充所有者字段。
- [ ] **缓存/会话接口抽象**：`CacheStore` / `SessionStore` 接口 + 内存实现。
- [ ] **前端列表页**：表格 + 分页 + 筛选栏 + 排序。
- [ ] **前端表单页**：创建/编辑 + 字段类型渲染 + 基础校验。
- [ ] **关联选择器**：`link` 字段的基础搜索与选择。
- [ ] **软删除**：`@scaffold.softDelete` 字段存在时，DELETE 变 UPDATE `deletedAt`。
- [ ] **TypeScript 类型导出**：`scaffold generate types` 输出前端可用类型。
- [ ] **CLI 初始化**：`npx scaffold-cli@latest init <project-name>` 拉模板、装依赖、初始化 SQLite、生成 scaffold.config.example.ts。

### 9.2 延后到 P1/P2

- [ ] 批量删除 / 批量更新
- [ ] 关联快捷创建（弹窗内联创建）
- [ ] 字段级 `@scaffold.validate`
- [ ] PostgreSQL 正式支持与双库 CI
- [ ] 带鉴权的记录分享链接
- [ ] 操作日志侧栏 / 复杂详情页嵌套

### 9.3 明确不做（防止膨胀）

- [ ] 计算字段（formula / lookup / rollup）
- [ ] 多租户隔离
- [ ] WebSocket 实时推送
- [ ] 字段级脱敏（部分隐藏）
- [ ] 复杂工作流/审批流
- [ ] 原生移动端 App / PWA 离线
- [ ] 多数据库源（同时连 MySQL + PostgreSQL）
- [ ] GraphQL（仅 REST）

---

## 10. 版本路线图

| 版本 | 目标 | 关键特性 |
|------|------|----------|
| **v0.1.0** | MVP 验证 | Schema 注释解析、Config 加载、自动 CRUD、基础行级权限、Vue 后台、SQLite、CLI 初始化 |
| **v0.2.0** | 体验打磨 | 批量操作、数据导入导出（CSV/JSON）、字段级 `@scaffold.validate`、关联快捷创建 |
| **v0.3.0** | 生产就绪 | PostgreSQL 正式支持、双库 CI、Docker 模板优化、环境变量配置面板、操作日志审计 |
| **v0.4.0** | 生态扩展 | 插件系统（自定义字段类型）、Webhook（Schema 变更通知）、API Token（供外部系统调用） |
| **v0.5.0** | 智能化 | AI 辅助生成 Schema（自然语言描述 → Prisma Schema）、AI 辅助生成前端页面布局 |

---

## 11. 命名与代码规范

### 11.1 命名
- 项目代号：**Scaffold**
- CLI 包：`scaffold-cli`
- 运行时包：`@scaffold/core`
- UI 包：`@scaffold/ui`
- 数据库表名：默认复数小写（Prisma `@@map`），如 `customers`
- API 路由：kebab-case，如 `/api/customer-orders`

### 11.2 代码风格
- 后端：ESLint + Prettier，单引号，无分号，2 空格缩进。
- 前端：Vue 3 Composition API + `<script setup>`，异步用 `async/await`。
- 类型：全项目 strict TypeScript，禁止 `any`（用 `unknown` + 类型守卫）。

---

## 12. 风险与对策

| 风险 | 影响 | 对策 |
|------|------|------|
| Prisma Schema 注释解析不稳定 | 中 | 只解析 `/// @scaffold.*` 文档注释，不修改 Prisma AST。字段级语法保持简单；注释解析失败不影响权限和认证。 |
| 权限配置写错（模型名/字段名拼写错误） | 高 | `config-loader` 在启动时校验配置：检查模型名、字段名是否存在于 Schema 中，角色名是否注册。校验失败拒绝启动。 |
| 权限规则实现复杂度被低估 | 高 | v0.1 不做字符串 DSL，只支持可映射到 Prisma `where` 的对象结构；单条写操作采用“先查后判”。 |
| 与 Prisma 版本升级冲突 | 低 | core 包锁定 Prisma 版本，升级时统一处理。 |
| 前端自动生成过于僵化 | 中 | 提供 `scaffold.config.ts` 允许用户覆盖默认组件映射；保留手写页面入口。 |
| 软删除 + 唯一约束冲突 | 中 | 软删除记录的唯一字段（如 email）允许重复，查询时通过 Prisma Client Extension 在所有查询中自动注入 `WHERE deletedAt IS NULL`。详见附录 A。 |
| 跨数据库（SQLite/PG）兼容性 | 高 | v0.1 只承诺 SQLite 为主目标。Schema 示例避免依赖原生数组等双库差异特性；PostgreSQL 在 v0.3 再进入正式支持。详见附录 B。 |
| API 无内置限流 | 中 | v0.1 MVP 暂不内置限流；生产部署建议前置 Nginx `limit_req_zone` 或 Cloudflare WAF。 |
| SQLite Decimal 排序（TEXT 字典序） | 中 | Prisma 在 SQLite 上对 Decimal 的排序行为需验证；若存在字典序问题，前端做二次排序或 v0.3 切 PostgreSQL 后自然解决。 |
| scaffold.config.ts 跨版本迁移 | 低 | v0.1 配置结构简约稳定；后续版本在 `defineConfig` 中加入 `version` 字段 + migrate 命令。 |

---

## 附录 A：软删除 + 唯一约束策略

### 问题

`Customer.email` 有 `@unique` 约束。用户 A 软删除后，新用户能否注册相同 email？

### 解决策略：部分唯一索引

**PostgreSQL**（生产环境）使用条件唯一索引：

```sql
CREATE UNIQUE INDEX customers_email_active
  ON customers (email)
  WHERE deleted_at IS NULL;
```

**SQLite**（开发环境）不使用条件唯一索引，降级为应用层校验：
- 创建/更新前查询是否存在未删除的同 email 记录
- 性能可接受（开发环境数据量小）

### 实现方式

- `scaffold migrate` 命令检测 `@scaffold.softDelete` + `@unique` 组合
- PostgreSQL 自动生成条件索引
- SQLite 生成应用层校验代码（插入 Prisma Client Extension 的 `create` / `update` hook）

---

## 附录 B：跨数据库兼容性清单

MVP 阶段识别的 SQLite/PostgreSQL 差异点：

| 特性 | SQLite | PostgreSQL | 处理策略 |
|------|--------|------------|----------|
| `Decimal` 类型 | 存为 TEXT | 原生 NUMERIC | Prisma 统一序列化，前端用 string 传输 |
| 原生数组（如 `String[]`） | 不支持 | 原生支持 | v0.1 Schema 不依赖该能力；若需多选，统一用 `Json` / 序列化字段表达 |
| `Json` 字段 | 存为 TEXT | 原生 JSONB | 查询操作语法不同，需抽象层 |
| 大小写敏感 | 取决于编译配置 | 默认敏感 | 配置 SQLite `PRAGMA case_sensitive_like = ON` |
| 并发写入 | 单写锁，`SQLITE_BUSY` | 行级锁 | SQLite 设置 `PRAGMA busy_timeout = 5000` |
| 条件索引 | 不支持 | 支持 | 降级为应用层校验（见附录 A） |

**CI 策略**：v0.1 先确保 SQLite 主链路通过；PostgreSQL 双库测试矩阵放入 v0.3。
