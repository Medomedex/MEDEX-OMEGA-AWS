import { createHash, createHmac } from 'node:crypto'
import { isIP } from 'node:net'
import type { IncomingMessage } from 'node:http'
export const LIMITS = Object.freeze({ guest: 3, user: 10, global: 100, input: 4096, output: 512, tokens: 460800, leases: 2 })
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const day = (now = new Date()) => now.toISOString().slice(0, 10)
export class ManagedHttpError extends Error { readonly status: number; constructor(status: number, message: string) { super(message); this.status = status } }
// In an unverified reverse-proxy topology, never trust X-Forwarded-For from a client.
// A shared guest bucket is deliberately stricter than a per-IP quota. A verified
// edge header may be enabled only after origin-bypass and spoofing tests.
export function guestBucket(req: Pick<IncomingMessage, 'headers'>, secret: string, trustedHeader?: string) {
  const value = trustedHeader && req.headers[trustedHeader.toLowerCase()]
  const ip = typeof value === 'string' && isIP(value.trim()) ? value.trim().toLowerCase() : 'shared-unverified-edge'
  return createHmac('sha256', secret).update(ip).digest('hex')
}
export function reservationKeys(kind: 'user' | 'guest', id: string, guestKey: string, date = day()) {
  return { account: `quota#${date}#${kind}#${kind === 'guest' ? guestKey : sha(id)}`, global: `quota#${date}#global`, limit: LIMITS[kind] }
}
export function countUpdate(table: string, pk: string, maxRequests: number, maxTokens: number, tokens: number, expiresAt: number) {
  return { Update: { TableName: table, Key: { pk },
    UpdateExpression: 'SET #ttl = :ttl ADD #n :one, #t :tokens',
    ConditionExpression: '(attribute_not_exists(#n) OR #n < :max) AND (attribute_not_exists(#t) OR #t <= :remaining)',
    ExpressionAttributeNames: { '#ttl': 'expiresAt', '#n': 'requests', '#t': 'reservedTokens' },
    ExpressionAttributeValues: { ':ttl': expiresAt, ':one': 1, ':tokens': tokens, ':max': maxRequests, ':remaining': maxTokens - tokens },
  } }
}
export function managedMode(env = process.env) {
  return env.MEDEX_MANAGED_SECURITY === 'true' || Boolean(env.AMPLIFY_DEPLOYMENT_ID) || env.NODE_ENV === 'production'
}

export function inputWithinBudget(prompt: string, system: string) {
  const serialized = JSON.stringify({messages:[{role:'user',content:[{text:prompt}]}],system:[{text:system}]})
  // Deliberately reserve 1024 tokens for provider-side chat formatting.
  // This is a conservative byte-based bound, not an exact provider token count.
  return Buffer.byteLength(serialized, 'utf8') + 1024 <= LIMITS.input
}
