FROM node:20-alpine

RUN npm install -g pnpm@9.15.0 && \
    npm config set registry https://registry.npmmirror.com && \
    pnpm config set registry https://registry.npmmirror.com

WORKDIR /app

# 依赖描述文件（利用缓存）
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/

RUN pnpm install --frozen-lockfile

# ── 编译 core ──
COPY packages/core/build.cjs packages/core/
COPY packages/core/src packages/core/src
RUN pnpm --filter @scaffold/core exec node build.cjs

# ── 编译 server ──
COPY apps/server/build.cjs apps/server/
COPY apps/server/src apps/server/src
COPY apps/server/prisma apps/server/prisma

RUN rm -rf apps/server/prisma/migrations && \
    sed -i 's/provider = "sqlite"/provider = "postgresql"/' apps/server/prisma/schema.prisma && \
    cd apps/server && npx prisma generate

RUN pnpm --filter @scaffold/server exec node build.cjs

# ── 编译 web（生产构建）──
COPY apps/web/index.html apps/web/
COPY apps/web/vite.config.ts apps/web/
COPY apps/web/src apps/web/src
RUN pnpm --filter @scaffold/web exec vite build

# ── 启动脚本 ──
COPY docker-entrypoint.sh /app/
RUN chmod +x /app/docker-entrypoint.sh

# ── 配置文件 ──
COPY scaffold.config.js ./

EXPOSE 3006

ENTRYPOINT ["/app/docker-entrypoint.sh"]
