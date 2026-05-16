import fp from 'fastify-plugin'
import { Prisma } from '@prisma/client'
import { ZodError } from 'zod'
import type { FastifyInstance, FastifyError } from 'fastify'

// Prisma known error codes → HTTP status
const PRISMA_ERROR_MAP: Record<string, { status: number; message: string }> = {
  P2002: { status: 409, message: 'Record already exists (unique constraint violation)' },
  P2025: { status: 404, message: 'Record not found' },
  P2003: { status: 400, message: 'Foreign key constraint failed' },
  P2014: { status: 400, message: 'Required relation missing' },
}

/**
 * Fastify global error handler plugin.
 * Maps Prisma, Zod, and HTTP errors to a standard JSON response format.
 */
export default fp(async (fastify: FastifyInstance) => {
  fastify.setErrorHandler((error: FastifyError | Error, _request, reply) => {
    // Prisma known errors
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

    // Zod validation errors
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

    // Fastify HTTP errors (from @fastify/sensible or http-errors)
    if ('statusCode' in error && typeof error.statusCode === 'number' && error.statusCode >= 400) {
      return reply.status(error.statusCode).send({
        statusCode: error.statusCode,
        error: error.name,
        message: error.message,
      })
    }

    // Unknown errors: don't expose internals
    _request.log.error(error)
    return reply.status(500).send({
      statusCode: 500,
      error: 'InternalServerError',
      message: 'An unexpected error occurred',
    })
  })
}, {
  name: 'error-handler',
})
