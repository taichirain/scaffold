# Scaffold — Lightweight Database Scaffolding

> 5 minutes from Prisma Schema to a fully functional admin panel.

Scaffold reads `/// @scaffold.*` annotations from your Prisma Schema and auto-generates:
- RESTful CRUD API (Fastify)
- Vue 3 admin interface
- JWT authentication + RBAC
- Search, sort, filter, soft delete

All you do is define your data model. Scaffold handles the rest.

## Quick Start

```bash
# 1. Install dependencies
pnpm install

# 2. Init database (demo schema included)
cd apps/server && npx prisma migrate dev --name init && cd ../..

# 3. Build
pnpm build

# 4. Start backend (terminal 1)
pnpm start

# 5. Start frontend (terminal 2)
pnpm dev:web
```

Open `http://localhost:5173`, login with `admin@scaffold.dev` / `admin123`.

## Tech Stack

- **Monorepo**: pnpm workspace + Turbo
- **Backend**: Node.js 20+ + Fastify 5 + Prisma + JWT
- **Frontend**: Vue 3 + Vite + Naive UI + Pinia + Axios
- **Database**: SQLite (dev) / PostgreSQL (production)
- **Build**: esbuild (core + server) / Vite (web)

## Query API

All CRUD endpoints (except auth) require a Bearer token.

```
GET /api/customers?_q=keyword            # Full-text search
GET /api/customers?sort=-budget          # Descending sort
GET /api/customers?where[status]=active  # Filter
GET /api/customers?_deleted=only         # Soft-deleted records only
GET /api/customers?_fields=id,name       # Select fields
```

## License

[MIT](LICENSE) © 2026 Walker · 🤖 DeepSeek
