# Scaffold 用户指南

> **5 分钟从 Prisma Schema 到可运行的全栈管理后台。**
> 定义数据模型 → 添加注解 → 启动 → 可用。

---

## 目录

1. [概述](#1-概述)
2. [快速开始](#2-快速开始)
3. [数据库建模](#3-数据库建模)
4. [配置参考](#4-配置参考)
5. [API 参考](#5-api-参考)
6. [前端指南](#6-前端指南)
7. [认证与授权](#7-认证与授权)
8. [查询参数使用指南](#8-查询参数使用指南)
9. [部署指南](#9-部署指南)
10. [开发指南](#10-开发指南)
11. [常见问题](#11-常见问题)

---

## 1. 概述

Scaffold 是一个基于 **Prisma Schema** 的轻量数据库脚手架。核心思路是：

1. 你在 `schema.prisma` 中定义数据模型，用 `/// @scaffold.*` 注解字段行为
2. Scaffold 自动生成 RESTful CRUD API（分页、筛选、排序、搜索、软删除、行级权限）
3. 前端自动渲染字段类型感知的表单（SchemaForm）和列表页

### 核心理念

- **约定大于配置** — schema 注解是唯一的建模语言
- **渐进式增强** — 从简单 CRUD 开始，逐步加权限、验证、UI 定制
- **不锁定** — 可以随时退出手写代码，Scaffold 生成的只是标准 Fastify + Vue 3

### 适用场景

- 内部管理后台（客户管理、订单管理、内容管理）
- MVP 快速验证（5 分钟从 Schema 到可用后台）
- 中小团队基础设施（替代 Airtable / Retool 的私有部署方案）

---

## 2. 快速开始

### 2.1 环境要求

- Node.js >= 20.0.0
- pnpm >= 9.0.0（`corepack enable && corepack prepare pnpm@9.15.0 --activate`）

### 2.2 安装与启动

```bash
# 1. 进入项目目录
cd scaffold

# 2. 安装依赖
pnpm install

# 3. 初始化数据库
cd apps/server
npx prisma migrate dev --name init
npx tsx prisma/seed.ts
cd ../..

# 4. 编译后端
pnpm build

# 5. 启动后端（终端 1）
pnpm start
# 输出: 🚀 Scaffold server at http://localhost:3000

# 6. 启动前端开发服务器（终端 2）
pnpm dev:web
# 输出: Local: http://localhost:5173
```

### 2.3 登录

打开 `http://localhost:5173`，用预置种子账号登录：

| 邮箱 | 密码 | 角色 |
|---|---|---|
| `admin@scaffold.dev` | `admin123` | admin（全部权限） |
| `user@scaffold.dev` | `user123` | user（只能操作自己的数据） |

### 2.4 验证 API

```bash
# 登录
curl -s -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@scaffold.dev","password":"admin123"}'

# 保存 token
TOKEN="<上一步返回的token>"

# 列出客户
curl -s -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/customers

# 创建客户
curl -s -X POST http://localhost:3000/api/customers \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"name":"新客户","email":"new@test.com"}'
```

---

## 3. 数据库建模

### 3.1 基础模型

Scaffold 读取 `apps/server/prisma/schema.prisma` 中的模型定义。每个模型自动生成 CRUD 路由。

```prisma
/// @scaffold.label("订单")
model Order {
  id         String   @id @default(uuid())
  amount     Decimal
  status     String   @default("pending")
  customerId String
  customer   Customer @relation(fields: [customerId], references: [id])
  createdAt  DateTime @default(now())

  @@map("orders")
}
```

### 3.2 注解参考

注解写在字段上一行的 `///` 注释中。

#### `@scaffold.label("显示名称")`

设置字段在前端显示的标签。

```prisma
/// @scaffold.label("邮箱")
email String @unique
```

#### `@scaffold.type("类型")`

指定字段在前端表单中渲染的控件类型。

| 类型 | 前端控件 | 说明 |
|---|---|---|
| （无，默认） | NInput | 普通文本输入框 |
| `email` | NInput (type=email) | 邮箱格式校验 |
| `phone` | NInput | 手机号格式校验 `/^1\d{10}$/` |
| `singleSelect` | NSelect | 下拉选择框，需配合 `@scaffold.ui({ options })` |
| `currency` | NInputNumber | 数字输入框，带货币符号前缀 |
| `longText` | NInput textarea | 多行文本输入 |
| `image` | NUpload | 图片上传卡片 |
| `dateTime` | NDatePicker | 日期时间选择器 |

#### `@scaffold.ui({...})`

字段的 UI 配置，JSON 对象格式。

```prisma
/// @scaffold.type("singleSelect")
/// @scaffold.ui({ options: [
///   { label: "正常", value: "active" },
///   { label: "归档", value: "archived" }
/// ]})
status String @default("active")
```

`singleSelect` 的 `options` 支持两种格式：

```prisma
// 完整格式
/// @scaffold.ui({ options: [{ label: "正常", value: "active" }] })

// 简写格式（label = value）
/// @scaffold.ui({ options: ["pending", "paid", "shipped"] })
```

`currency` 的 `ui` 配置：

```prisma
/// @scaffold.type("currency")
/// @scaffold.ui({ symbol: "¥", precision: 2 })
budget Decimal?
```

#### `@scaffold.hidden`

标记字段不在 API 响应中返回。适用于密码、内部 ID 等。

```prisma
/// @scaffold.hidden
password String
```

#### `@scaffold.readonly`

标记字段在创建后不可修改。编辑表单中自动禁用该字段。

```prisma
/// @scaffold.readonly
createdAt DateTime @default(now())
```

#### `@scaffold.searchable`

标记字段参与全局搜索（`_q` 参数）。搜索使用 SQL `contains`（LIKE）。

```prisma
/// @scaffold.searchable
name String
```

#### `@scaffold.softDelete`

标记该字段为软删除字段。删除操作转为 `UPDATE { field: now() }`，列表查询默认过滤掉非空值。可以通过 `_deleted=true` / `_deleted=only` 参数查看或定位已删除记录。

```prisma
/// @scaffold.softDelete
deletedAt DateTime?
```

#### `@scaffold.default("值")`

设置表单的默认值（未在指南中实现，预留）。

### 3.3 外键与 RelationPicker

以 `Id` 结尾的字段（如 `customerId`）被自动识别为外键。前端表单中会渲染 **RelationPicker** 组件，支持远程搜索。

```prisma
model Order {
  customerId String
  customer   Customer @relation(fields: [customerId], references: [id])
}
```

RelationPicker 会自动：
1. 推断关联模型名称（`customerId` → `Customer`）
2. 查找关联模型的 searchable 字段作为显示标签
3. 输入时通过 `_q` 参数实时远程搜索
4. 编辑时自动加载选中项的显示名

### 3.4 模型级注解

`@scaffold.label` 也可以用在 model 定义上：

```prisma
/// @scaffold.label("用户")
model User {
  ...
}
```

---

## 4. 配置参考

Scaffold 的配置在 `apps/server/src/index.ts` 中的 `defineConfig` 调用里。

### 4.1 认证配置

```typescript
auth: {
  roles: ['anon', 'user', 'admin'],           // 角色层级
  jwt: {
    secret: process.env.JWT_SECRET ?? 'dev-secret',
    accessTokenExpiresIn: '15m',              // token 有效期
    refreshTokenExpiresIn: '7d',              // 刷新 token 有效期（预留）
  },
  userRoleField: 'role',                       // User 模型中的角色字段名
  roleCacheTTL: 300,                           // 角色缓存秒数
}
```

### 4.2 权限配置

```typescript
permissions: {
  Customer: {
    user: {
      read: { createdById: '$auth.userId' },   // 只能读自己的
      update: { createdById: '$auth.userId' }, // 只能改自己的
      delete: { createdById: '$auth.userId' }, // 只能删自己的
      create: true,                             // 可以创建
    },
    admin: '*',                                  // admin 可以操作所有
  },
}
```

权限值可以是：
- `true` — 允许所有
- `'*'` — 允许所有（admin 角色常用）
- `{ field: '$auth.userId' }` — 动态条件，`$auth.userId` 被替换为当前用户 ID
- `{ relation: { nestedField: '$auth.userId' } }` — 关联关系权限（如 Order → Customer → createdById）

### 4.3 AutoInject

```typescript
autoInject: {
  Customer: { createdById: '$auth.userId' },   // 创建时自动注入
}
```

支持占位符：
- `$auth.userId` — 当前用户 ID
- `$auth.role` — 当前用户角色

### 4.4 默认值

```typescript
defaults: {
  pageSize: 20,             // 默认每页条数
  maxPageSize: 100,         // 前端最大限制
  searchLimit: 50,          // 搜索最大返回数（预留）
}
```

---

## 5. API 参考

所有 API 返回统一 JSON 格式：`{ data: ..., meta?: ... }`，错误返回 `{ statusCode, error, message }`。

### 5.1 认证

#### POST `/api/auth/login`

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@scaffold.dev","password":"admin123"}'
```

响应：
```json
{
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIs...",
    "userId": "uuid",
    "role": "admin",
    "name": "Admin",
    "email": "admin@scaffold.dev"
  }
}
```

#### POST `/api/auth/register`

```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"user@test.com","password":"pass123","name":"测试用户"}'
```

#### GET `/api/auth/me`

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/auth/me
```

### 5.2 CRUD（需 Bearer token）

#### GET `/api/{model}` — 列表

```bash
curl -H "Authorization: Bearer $TOKEN" "http://localhost:3000/api/customers?page=1&pageSize=20"
```

响应：
```json
{
  "data": [ ... ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "total": 42,
    "totalPages": 3
  }
}
```

#### GET `/api/{model}/:id` — 详情

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/customers/uuid
```

#### POST `/api/{model}` — 创建

```bash
curl -X POST http://localhost:3000/api/customers \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"name":"张三","email":"zhang@test.com","status":"active"}'
```

#### PATCH `/api/{model}/:id` — 更新

```bash
curl -X PATCH http://localhost:3000/api/customers/uuid \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"name":"新名字","status":"archived"}'
```

#### DELETE `/api/{model}/:id` — 删除

```bash
curl -X DELETE -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/customers/uuid
```

有 `@scaffold.softDelete` 的模型返回 204，实际执行 `UPDATE SET deletedAt = now()`。

### 5.3 Schema Metadata

#### GET `/api/__schema`

返回所有模型的字段元数据（公开，无需 token）。

```bash
curl http://localhost:3000/api/__schema
```

### 5.4 健康检查

#### GET `/health`

```bash
curl http://localhost:3000/health
# {"status":"ok"}
```

---

## 6. 前端指南

### 6.1 路由

| 路径 | 组件 | 说明 |
|---|---|---|
| `/login` | LoginView | 登录页 |
| `/customers` | CustomerList | 客户列表（搜索、筛选、排序、软删除切换） |
| `/customers/new` | CustomerForm (SchemaForm) | 新建客户 |
| `/customers/:id` | CustomerDetail | 客户详情 + 关联订单 |
| `/customers/:id/edit` | CustomerForm (SchemaForm) | 编辑客户 |
| `/orders` | OrderList | 订单列表（状态筛选、排序） |
| `/orders/new` | OrderForm (SchemaForm) | 新建订单 |
| `/orders/:id/edit` | OrderForm (SchemaForm) | 编辑订单 |

### 6.2 SchemaForm 组件

`SchemaForm` 是一个通用表单组件，接收 `model` 名称后自动：

1. 调用 `/api/__schema` 获取字段元数据
2. 根据 `@scaffold.type()` 渲染对应的 Naive UI 控件
3. 从 `@scaffold.ui({ options })` 填充选择框选项
4. 从 `@scaffold.label()` 获取字段标签
5. 自动跳过 `hidden` 和 `softDelete` 字段
6. 编辑模式自动禁用 `readonly` 字段
7. 外键字段（以 `Id` 结尾）自动渲染为 RelationPicker

用法：

```vue
<SchemaForm
  model="Customer"
  :mode="isEdit ? 'edit' : 'create'"
  :initial-data="editData"
  save-label="保存"
  @submit="handleSave"
  @cancel="goBack"
/>
```

### 6.3 RelationPicker 组件

远程搜索选择器，用于外键关联选择：

- 输入时通过 `_q` 参数远程搜索
- 加载时自动获取可选列表
- 编辑时自动加载选中项的显示名称

### 6.4 增删改查的 API 通信

所有 API 调用通过 `apps/web/src/services/api.ts` 封装的 axios 实例：

- 自动注入 `Bearer` token
- 401 响应时自动跳转到登录页
- 统一的错误处理

---

## 7. 认证与授权

### 7.1 认证流程

1. 用户登录 → 后端返回 JWT token
2. 前端将 token 存入 `localStorage`
3. 每次请求通过 `Authorization: Bearer <token>` 验证
4. 路由守卫检查 token，未登录跳转到 `/login`

### 7.2 行级权限

权限在 `defineConfig` 的 `permissions` 中配置：

```typescript
permissions: {
  Customer: {
    user: { read: { createdById: '$auth.userId' }, ... }
    admin: '*',
  },
}
```

- `createdById: '$auth.userId'` — 运行时替换为当前用户 ID
- `'*'` — 允许所有操作

权限在以下时机执行：
- **列表查询** — 权限条件合并到 Prisma `where` 子句中
- **详情查询** — 用权限条件查询，不匹配返回 404
- **创建** — 检查 create 权限
- **更新** — 先查记录，再检查更新权限（查两次）
- **删除** — 同更新模式

### 7.3 角色层级

角色按数组顺序递增：`['anon', 'user', 'admin']`

- `anon` — 未认证用户（只能访问公开端点）
- `user` — 普通用户（默认注册角色）
- `admin` — 管理员（全部权限）

---

## 8. 查询参数使用指南

### 8.1 分页

| 参数 | 默认 | 说明 |
|---|---|---|
| `page` | 1 | 页码 |
| `pageSize` | 20 | 每页条数（最大 100） |

### 8.2 排序

```bash
# 升序（默认）
GET /api/customers?sort=name

# 降序（前缀 -）
GET /api/customers?sort=-createdAt

# 多字段排序
GET /api/customers?sort=-status,name
```

### 8.3 条件筛选

使用 `where` 参数传递筛选条件：

```bash
# 等值匹配
GET /api/customers?where[status]=active

# 比较操作符
GET /api/customers?where[budget][gte]=10000
GET /api/customers?where[createdAt][lte]=2024-01-01

# 文本搜索
GET /api/customers?where[name][contains]=张

# 多条件
GET /api/customers?where[status]=active&where[budget][gte]=5000
```

支持的比较操作符：

| 操作符 | 说明 |
|---|---|
| `eq` | 等于 |
| `ne` | 不等于 |
| `gt` | 大于 |
| `gte` | 大于等于 |
| `lt` | 小于 |
| `lte` | 小于等于 |
| `in` | 在列表中 |
| `contains` | 包含（LIKE） |
| `startsWith` | 以...开头 |
| `endsWith` | 以...结尾 |

### 8.4 全局搜索

```bash
# 跨所有 @scaffold.searchable 字段搜索
GET /api/customers?_q=张
```

### 8.5 字段选择

```bash
# 只返回指定字段
GET /api/customers?select=id,name,email

# 包含关联数据
GET /api/customers?include=orders
```

### 8.6 软删除

```bash
# 默认：排除已删除
GET /api/customers

# 包含已删除
GET /api/customers?_deleted=true

# 仅看已删除
GET /api/customers?_deleted=only
```

### 8.7 组合示例

```bash
GET /api/customers?page=1&pageSize=10&_q=张&sort=-budget&where[status]=active&select=id,name,email
```

---

## 9. 部署指南

### 9.1 使用 Docker Compose（推荐）

```bash
# 构建并启动
docker compose build
docker compose up -d

# 查看日志
docker compose logs -f

# 停止
docker compose down
```

服务部署在 `http://localhost:3000`，数据库使用 PostgreSQL 16。

### 9.2 环境变量

| 变量 | 说明 | 默认值 |
|---|---|---|
| `DATABASE_URL` | 数据库连接串 | SQLite: `file:./dev.db` |
| `JWT_SECRET` | JWT 签名密钥 | `dev-secret-change-in-production` |
| `CORS_ORIGIN` | 允许的前端域名 | `http://localhost:5173` |
| `PORT` | 服务端口 | `3000` |
| `HOST` | 监听地址 | `0.0.0.0` |

### 9.3 生产数据库

开发使用 SQLite，生产推荐 PostgreSQL：

```bash
# apps/server/.env
DATABASE_URL=postgresql://user:password@host:5432/scaffold
```

切换数据库后需要重新生成 Prisma Client 并迁移：

```bash
cd apps/server
# 修改 prisma/schema.prisma 中的 datasource 为 postgresql
npx prisma generate
npx prisma migrate dev --name init
```

---

## 10. 开发指南

### 10.1 项目架构

```
# 编译流程
packages/core/src/*.ts
  └── esbuild (packages/core/build.cjs)
      └── packages/core/dist/*.js
          └── import in apps/server via @scaffold/core/*

apps/server/src/index.ts
  └── esbuild (apps/server/build.cjs)
      └── apps/server/dist/index.js
          └── node dist/index.js

apps/web/src/*.vue + *.ts
  └── Vite (hot reload)
      └── http://localhost:5173
```

### 10.2 添加新模型

1. 在 `schema.prisma` 中添加模型定义和 `@scaffold.*` 注解
2. 执行 `cd apps/server && npx prisma migrate dev --name add_model && cd ../..`
3. 在 `defineConfig` 中添加权限和 autoInject
4. 重启后端

如果模型没有特殊权限，自动生成的 CRUD 接口即可用。

### 10.3 添加新页面

1. 在 `apps/web/src/views/` 下创建 Vue 组件
2. 在 `apps/web/src/main.ts` 中添加路由
3. 如果使用 SchemaForm，只需指定 `model` 名称

### 10.4 编译与运行

```bash
# 完整编译
pnpm build

# 只编译 core
pnpm build:core

# 只编译 server
pnpm build:server

# 开发模式（tsx watch）
cd apps/server && pnpm dev
```

---

## 11. 常见问题

### 启动报错 "Cannot find module @scaffold/core"

执行 `pnpm build` 先编译 core 包。

### 前端请求 401

token 过期，重新登录。JWT token 默认有效期 15 分钟。

### 数据库迁移失败

删除 `apps/server/prisma/dev.db` 和 `apps/server/prisma/migrations/` 后重新迁移：

```bash
rm -rf apps/server/prisma/dev.db apps/server/prisma/migrations/
cd apps/server && npx prisma migrate dev --name init
```

### 如何通过外键查询关联数据

```bash
# 按客户 ID 查订单
GET /api/orders?where[customerId]=uuid

# 获取客户的同时包含订单
GET /api/customers/uuid?include=orders
```

### 如何增加新角色

1. 在 `auth.roles` 数组中添加角色名
2. 在 `permissions` 中为新角色配置权限规则

### Node.js 版本要求

需要 Node.js 20+。使用 `nvm` 管理版本：

```bash
nvm install 20
nvm use 20
```

---

> 更多信息请查看项目 [README](../README.md) 和 [PRD](./PRD_v0.1.md)。
