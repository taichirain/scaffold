export interface SessionData {
  userId: string
  role: string
  [key: string]: unknown
}

export interface SessionStore {
  get(sessionId: string): Promise<SessionData | null>
  set(sessionId: string, data: SessionData, ttlSeconds: number): Promise<void>
  destroy(sessionId: string): Promise<void>
}
