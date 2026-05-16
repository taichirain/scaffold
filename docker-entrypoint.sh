#!/bin/sh
set -e

# 等待 PostgreSQL 就绪
echo "⏳ Waiting for PostgreSQL..."
until node -e "require('net').connect({host:'db',port:5432},()=>process.exit(0))" 2>/dev/null; do
  sleep 2
done
echo "✅ PostgreSQL ready"

# 数据库迁移 + 种子数据
cd apps/server
echo "📦 Running database migration..."
npx prisma migrate dev --name init 2>/dev/null || echo "⚠️  migrate skipped (may already exist)"

echo "🌱 Seeding data..."
npx tsx prisma/seed.ts 2>/dev/null || echo "⚠️  seed skipped"

cd /app
echo "🚀 Starting server..."
exec node apps/server/dist/index.js
