import fp from 'fastify-plugin'
import { PrismaClient } from '@prisma/client'
import type { FastifyInstance } from 'fastify'

/**
 * Fastify plugin: registers PrismaClient as a singleton on the instance.
 * Registers an `onClose` hook to properly disconnect, preventing connection leaks.
 */
export default fp(async (fastify: FastifyInstance) => {
  const prisma = new PrismaClient({
    log: process.env.NODE_ENV === 'development'
      ? ['query', 'warn', 'error']
      : ['warn', 'error'],
  })

  await prisma.$connect()

  // Decorate fastify with prisma client
  fastify.decorate('prisma', prisma)

  // Graceful shutdown
  fastify.addHook('onClose', async () => {
    await prisma.$disconnect()
  })
}, {
  name: 'prisma-plugin',
})
