# Contributing to Scaffold

Thanks for your interest!

## Development Setup

```bash
# Prerequisites: Node.js 20+, pnpm, SQLite (dev)
git clone https://github.com/taichirain/scaffold.git
cd scaffold
pnpm install

# Initialize database
cd apps/server && npx prisma migrate dev --name init && cd ../..

# Build and run
pnpm build
pnpm start          # Backend: http://localhost:3000
pnpm dev:web        # Frontend: http://localhost:5173
```

## Project Structure

- `packages/core/` — Core logic: API generator, schema parser, auth, RBAC
- `apps/server/` — Fastify backend + Prisma schema
- `apps/web/` — Vue 3 admin panel

## Code Conventions

- **TypeScript** throughout
- **pnpm** for package management
- **esbuild** for server compilation
- **Vue 3** Composition API + `<script setup>` for frontend
- Prisma annotations (`/// @scaffold.*`) define field behavior

## Pull Request Process

1. Fork and create a feature branch
2. Run `pnpm build` to ensure it compiles
3. Run `cd apps/server && npx prisma db push` to update dev DB
4. Submit a PR with description

## Credits

🧑‍💻 **Walker** · 🤖 **DeepSeek**
