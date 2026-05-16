import type { CacheStore } from './types.js'

interface CacheEntry {
  value: string
  expiresAt: number
}

export class MemoryCacheStore implements CacheStore {
  private readonly store = new Map<string, CacheEntry>()
  private cleanupInterval: ReturnType<typeof setInterval>

  constructor(private readonly cleanupMs: number = 60_000) {
    this.cleanupInterval = setInterval(() => this.cleanup(), cleanupMs)
    this.cleanupInterval.unref()
  }

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key)
    if (!entry) return null
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key)
      return null
    }
    return entry.value
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : Infinity
    this.store.set(key, { value, expiresAt })
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key)
  }

  private cleanup(): void {
    const now = Date.now()
    for (const [key, entry] of this.store) {
      if (now > entry.expiresAt) {
        this.store.delete(key)
      }
    }
  }

  /** For testing / graceful shutdown */
  dispose(): void {
    clearInterval(this.cleanupInterval)
    this.store.clear()
  }
}
