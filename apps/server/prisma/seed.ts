/**
 * Scaffold — 数据库初始化种子脚本
 *
 * 创建初始管理员用户和示例数据。
 * 使用方式：npx tsx prisma/seed.ts
 */

import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
  console.log('🌱 Seeding database...')

  // ─── 管理员用户 ───
  const adminPassword = await bcrypt.hash('admin123', 12)
  const admin = await prisma.user.upsert({
    where: { email: 'admin@scaffold.dev' },
    update: {},
    create: {
      email: 'admin@scaffold.dev',
      name: 'Admin',
      password: adminPassword,
      role: 'admin',
    },
  })
  console.log(`  ✅ Admin user: admin@scaffold.dev / admin123 (id: ${admin.id})`)

  // ─── 普通用户 ───
  const userPassword = await bcrypt.hash('user123', 12)
  const user = await prisma.user.upsert({
    where: { email: 'user@scaffold.dev' },
    update: {},
    create: {
      email: 'user@scaffold.dev',
      name: 'Demo User',
      password: userPassword,
      role: 'user',
    },
  })
  console.log(`  ✅ User: user@scaffold.dev / user123 (id: ${user.id})`)

  // ─── 示例客户 ───
  const customer1 = await prisma.customer.upsert({
    where: { email: 'alice@example.com' },
    update: {},
    create: {
      name: 'Alice Tech',
      email: 'alice@example.com',
      phone: '13800138001',
      status: 'active',
      budget: 50000,
      notes: '大客户，季度签约',
      createdById: admin.id,
    },
  })
  console.log(`  ✅ Customer: ${customer1.name}`)

  const customer2 = await prisma.customer.upsert({
    where: { email: 'bob@example.com' },
    update: {},
    create: {
      name: 'Bob Studio',
      email: 'bob@example.com',
      phone: '13800138002',
      status: 'active',
      budget: 15000,
      createdById: user.id,
    },
  })
  console.log(`  ✅ Customer: ${customer2.name}`)

  const customer3 = await prisma.customer.upsert({
    where: { email: 'charlie@example.com' },
    update: {},
    create: {
      name: 'Charlie Inc.',
      email: 'charlie@example.com',
      status: 'archived',
      createdById: admin.id,
    },
  })
  console.log(`  ✅ Customer: ${customer3.name}`)

  // ─── 示例订单 ───
  await prisma.order.create({
    data: {
      amount: 12000,
      status: 'paid',
      customerId: customer1.id,
    },
  })
  await prisma.order.create({
    data: {
      amount: 3500,
      status: 'pending',
      customerId: customer1.id,
    },
  })
  await prisma.order.create({
    data: {
      amount: 8000,
      status: 'shipped',
      customerId: customer2.id,
    },
  })
  console.log('  ✅ Orders (3)')

  console.log('')
  console.log('🎉 Seed complete!')
  console.log('')
  console.log('  管理员: admin@scaffold.dev / admin123')
  console.log('  普通用户: user@scaffold.dev / user123')
}

main()
  .catch((e) => {
    console.error('Seed failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
