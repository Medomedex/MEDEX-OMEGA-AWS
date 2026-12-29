import { createHash, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import path from 'node:path'

export class AuthenticationError extends Error {}
export class ConcurrencyLimitError extends Error {}
export class EmergencyDisableError extends Error {}
export class DailyQuotaError extends Error {}

export function authorizeBearer(requestHeaders: Record<string, string | string[] | undefined>, token: string | undefined) {
  if (!token) throw new AuthenticationError('AI test access is not configured')
  const header = typeof requestHeaders.authorization === 'string' ? requestHeaders.authorization : ''
  if (!header.toLowerCase().startsWith('bearer ')) throw new AuthenticationError('Bearer authentication required')
  const presented = header.slice(7)
  const presentedHash = createHash('sha256').update(presented).digest()
  const expectedHash = createHash('sha256').update(token).digest()
  if (presented.length === 0 || !timingSafeEqual(presentedHash, expectedHash)) {
    throw new AuthenticationError('Invalid bearer token')
  }
}

export function isAiEnabled(env: NodeJS.ProcessEnv = process.env) {
  return env.MEDEX_AI_ENABLED !== 'false'
}

export class ConcurrencyLimiter {
  constructor(private readonly limit: number) {
    if (!Number.isInteger(limit) || limit < 1) throw new Error('Concurrency limit must be positive')
  }
  private current = 0
  async run<T>(operation: () => Promise<T>): Promise<T> {
    if (this.current >= this.limit) throw new ConcurrencyLimitError('Maximum concurrent AI requests reached')
    this.current++
    try { return await operation() } finally { this.current-- }
  }
}

export interface QuotaRecord {
  day: string
  requests: number
}

export class PersistentUsageQuota {
  private readonly filePath: string
  private readonly limits: Map<string, number>

  constructor(filePath: string, defaultPerDay: number) {
    this.filePath = filePath
    this.limits = new Map([['default', defaultPerDay]])
    mkdirSync(path.dirname(filePath), { recursive: true })
  }

  setLimit(key: string, limit: number) {
    if (!Number.isInteger(limit) || limit < 1) throw new Error('Quota limit must be positive')
    this.limits.set(key, limit)
  }

  consume(key: string, now = new Date()) {
    const day = now.toISOString().slice(0, 10)
    const store = this.readStore()
    const recordKey = `${day}:${key}`
    const record = store[recordKey]
    const requests = record?.requests ?? 0
    const limit = this.limits.get(key) ?? this.limits.get('default')!
    if (requests >= limit) throw new DailyQuotaError('Daily usage quota exceeded')
    store[recordKey] = { day, requests: requests + 1 }
    this.writeStore(store)
  }

  remaining(key: string, now = new Date()) {
    const day = now.toISOString().slice(0, 10)
    const store = this.readStore()
    const record = store[`${day}:${key}`]
    const requests = record?.requests ?? 0
    const limit = this.limits.get(key) ?? this.limits.get('default')!
    return Math.max(0, limit - requests)
  }

  private readStore(): Record<string, QuotaRecord> {
    if (!existsSync(this.filePath)) return {}
    let parsed: unknown
    try {
      parsed = JSON.parse(readFileSync(this.filePath, 'utf8'))
    } catch (error) {
      throw new Error('Usage quota ledger is unreadable; refusing AI requests', { cause: error })
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Usage quota ledger has an invalid structure; refusing AI requests')
    }
    for (const record of Object.values(parsed)) {
      if (!record || typeof record !== 'object' || Array.isArray(record)) {
        throw new Error('Usage quota ledger contains an invalid record; refusing AI requests')
      }
      const value = record as Record<string, unknown>
      if (typeof value.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.day) ||
        typeof value.requests !== 'number' || !Number.isSafeInteger(value.requests) || value.requests < 0) {
        throw new Error('Usage quota ledger contains an invalid record; refusing AI requests')
      }
    }
    return parsed as Record<string, QuotaRecord>
  }

  private writeStore(store: unknown) {
    const temporary = `${this.filePath}.tmp`
    writeFileSync(temporary, JSON.stringify(store), { encoding: 'utf8', mode: 0o600 })
    renameSync(temporary, this.filePath)
  }
}
