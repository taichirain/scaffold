import type { SessionStore, SessionData } from './types.js'

interface SessionEntry {
  data: SessionData
  expiresAt: number
}

/**
 * MVP implementation: in-memory Map with TTL expiry.
 * ⚠️ Only suitable for single-process development.
 * In production (multi-process / multi-instance), switch to RedisSessionStore.
 */
export class MemorySessionStore implements SessionStore {
  private readonly store = new Map<string, SessionEntry>()

  constructor() {
    if (process.env.NODE_ENV === 'production') {
      console.warn('[MemorySessionStore] WARNING: Using in-memory session store in production. ' +
        'Multi-process deployments will lose sessions. Switch to RedisSessionStore.')
    }
  }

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

  /** For graceful shutdown */
  clear(): void {
    this.store.clear()
  }
}
