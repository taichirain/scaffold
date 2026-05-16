# Scaffold

> **轻量数据库脚手架** — 5 分钟从 Prisma Schema 到可运行的全栈管理后台。

Scaffold 读取 Prisma Schema 中的 `/// @scaffold.*` 注解，自动生成 RESTful CRUD API + Vue 3 管理界面。你只需定义数据模型，Scaffold 搞定增删改查、认证授权、搜索排序、软删除。

## 快速开始

```bash
# 1. 安装依赖
pnpm install

# 2. 初始化数据库（已有 demo schema）
cd apps/server && npx prisma migrate dev --name init && cd ../..

# 3. 编译核心包和服务端
pnpm build

# 4. 启动后端 (终端1)
pnpm start

# 5. 启动前端 (终端2)
pnpm dev:web
```

打开 `http://localhost:5173`，用 `admin@scaffold.dev` / `admin123` 登录。

## 目录结构

```
scaffold/
├── packages/
│   └── core/               # 核心包（编译到 JS）
│       ├── src/
│       │   ├── api-generator/    # CRUD 路由自动生成器
│       │   ├── schema-parser/    # @scaffold.* 注解解析器
│       │   ├── auth/             # JWT 认证 + bcrypt
│       │   ├── rbac/             # 行级权限解析
│       │   ├── config-loader/    # scaffold.config 加载
│       │   ├── errors/           # 统一错误处理
│       │   ├── cache/            # 缓存存储（memory）
│       │   └── types/            # 共享类型定义
│       └── build.cjs             # esbuild 编译脚本
├── apps/
│   ├── server/              # Fastify 后端
│   │   ├── src/index.ts     # 服务入口
│   │   ├── prisma/          # Prisma schema + migrations + seed
│   │   └── build.cjs        # esbuild 编译脚本
│   └── web/                 # Vue 3 管理后台
│       ├── src/
│       │   ├── components/  # SchemaForm, RelationPicker
│       │   ├── views/       # 页面组件
│       │   ├── services/api.ts
│       │   └── stores/      # Pinia stores
│       └── vite.config.ts
├── scaffold.config.example.ts   # 配置模板
├── Dockerfile                    # 生产容器镜像
└── docker-compose.yml            # PostgreSQL 生产部署
```

## 快速命令

| 命令 | 说明 |
|---|---|
| `pnpm build` | 编译 core + server |
| `pnpm start` | 启动后端 (http://localhost:3000) |
| `pnpm dev:web` | 启动前端开发服务器 (http://localhost:5173) |
| `pnpm db:migrate` | Prisma 数据库迁移 |
| `pnpm db:seed` | 填充种子数据 |
| `pnpm db:studio` | 打开 Prisma Studio 数据浏览器 |

## Schema 注解

在 Prisma Schema 的 `///` 注释中用 `@scaffold.*` 标注字段行为：

```prisma
model Customer {
  id      String   @id @default(uuid())

  /// @scaffold.label("客户名称")
  /// @scaffold.searchable
  name    String

  /// @scaffold.label("邮箱")
  /// @scaffold.type("email")
  email   String   @unique

  /// @scaffold.label("状态")
  /// @scaffold.type("singleSelect")
  /// @scaffold.ui({ options: [{ label: "正常", value: "active" }] })
  status  String   @default("active")

  /// @scaffold.label("预算")
  /// @scaffold.type("currency")
  /// @scaffold.ui({ symbol: "¥", precision: 2 })
  budget  Decimal?

  /// @scaffold.softDelete
  deletedAt DateTime?

  /// @scaffold.hidden
  createdById String
}
```

### 支持的注解

| 注解 | 作用 |
|---|---|
| `@scaffold.label("名称")` | 字段显示名称 |
| `@scaffold.type("email\|phone\|currency\|singleSelect\|longText\|image\|dateTime")` | 字段类型 |
| `@scaffold.ui({ ... })` | UI 配置（选项、符号等） |
| `@scaffold.hidden` | 不在 API 响应中返回 |
| `@scaffold.readonly` | 创建后不可修改 |
| `@scaffold.searchable` | 加入全局搜索 `_q` |
| `@scaffold.softDelete` | 删除时标记时间戳而非物理删除 |

## 查询 API

所有 CRUD 端点（除 auth 外）需要 Bearer token。

```
GET /api/customers?_q=关键词           # 全局搜索
GET /api/customers?sort=-budget        # 降序排序
GET /api/customers?where[status]=active # 条件筛选
GET /api/customers?_deleted=only       # 软删除记录
GET /api/customers?_fields=id,name     # 指定返回字段
```

## 技术栈

- **Monorepo**: pnpm workspace + Turbo
- **后端**: Node.js 20+ + Fastify 5 + Prisma + JWT
- **前端**: Vue 3 + Vite + Naive UI + Pinia + Axios
- **数据库**: SQLite（开发）/ PostgreSQL（生产）
- **编译**: esbuild（core + server）/ Vite（web）

## License

[MIT](LICENSE) © 2026 Walker · 🤖 DeepSeek
