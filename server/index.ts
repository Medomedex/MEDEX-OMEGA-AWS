import http, { type IncomingMessage, type ServerResponse } from 'node:http'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import {
  InvalidRequestError,
  processAiRequest,
  RateLimiter,
  RequestLimitError,
  validateAiRequest,
} from './aiGateway'
import { createBedrockProviderFromEnv } from './bedrockProvider'
import {
  AuthenticationError,
  authorizeBearer,
  ConcurrencyLimiter,
  ConcurrencyLimitError,
  DailyQuotaError,
  isAiEnabled,
  PersistentUsageQuota,
} from './security'
import { AuthError, AuthStore, SessionExpiredError } from './auth'
import { managedMode } from './managedPolicy'
import { managedRequest } from './awsManaged'

const limiter = new RateLimiter(
  Number(process.env.MEDEX_AI_RATE_LIMIT ?? 20),
  Number(process.env.MEDEX_AI_RATE_WINDOW_MS ?? 60000),
)
const timeoutMs = Number(process.env.MEDEX_AI_TIMEOUT_MS ?? 15000)
const provider = createBedrockProviderFromEnv()
const concurrencyLimiter = new ConcurrencyLimiter(Number(process.env.MEDEX_AI_CONCURRENT_LIMIT ?? 2))
const dailyQuota = new PersistentUsageQuota(
  process.env.MEDEX_AI_QUOTA_LEDGER ?? path.resolve(process.cwd(), '.medex-ai-usage.json'),
  Number(process.env.MEDEX_AI_DAILY_QUOTA ?? 10),
)
dailyQuota.setLimit('guest', 3)
dailyQuota.setLimit('user', 10)
const authStore = new AuthStore(
  process.env.MEDEX_AUTH_DATA_DIR ?? '/tmp/.medex-auth',
  process.env.MEDEX_AUTH_SECRET ?? 'local-development-only-secret-change-before-deploy',
)

const cookieName = 'medex_session'

function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {}
  for (const part of (header ?? '').split(';')) {
    const separator = part.indexOf('=')
    if (separator < 0) continue
    cookies[part.slice(0, separator).trim()] = decodeURIComponent(part.slice(separator + 1).trim())
  }
  return cookies
}

function getAuthContext(request: IncomingMessage) {
  const cookies = parseCookies(request.headers.cookie)
  const signed = cookies[cookieName]
  const sessionId = signed ? authStore.verifyCookieValue(signed) : undefined
  if (!sessionId) throw new SessionExpiredError('Sign in to continue')
  return authStore.getSession(sessionId)
}

function setSessionCookie(response: ServerResponse, sessionId: string) {
  const signed = authStore.signedCookieValue(sessionId)
  const secure = process.env.AMPLIFY_DEPLOYMENT_ID ? 'Secure; ' : ''
  response.setHeader('Set-Cookie', `${cookieName}=${encodeURIComponent(signed)}; HttpOnly; ${secure}SameSite=Strict; Path=/; Max-Age=${7 * 24 * 60 * 60}`)
}

function clearSessionCookie(response: ServerResponse) {
  const secure = process.env.AMPLIFY_DEPLOYMENT_ID ? 'Secure; ' : ''
  response.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; ${secure}SameSite=Strict; Path=/; Max-Age=0`)
}

function nextUtcReset(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString()
}

const securityHeaders = {
  'Content-Security-Policy': "default-src 'self'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

function sendJson(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { ...securityHeaders, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(body))
}

async function readJson(request: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += Buffer.byteLength(chunk)
    if (size > 16_384) throw new InvalidRequestError('Request body exceeds 16384 bytes')
    chunks.push(Buffer.from(chunk))
  }
  if (!chunks.length) throw new InvalidRequestError('Request body is required')
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { throw new InvalidRequestError('Request body must be valid JSON') }
}

export async function handleRequest(request: IncomingMessage, response: ServerResponse) {
  if (managedMode() && await managedRequest(request, response, sendJson, readJson)) return
  if (request.url === '/api/health' && request.method === 'GET') {
    sendJson(response, 200, {
      status: 'ok',
      aiMode: provider && isAiEnabled() ? 'bedrock-ready' : 'offline',
      providerConfigured: Boolean(provider),
      aiEnabled: isAiEnabled(),
    })
    return
  }

  if (request.url === '/api/auth/me' && request.method === 'GET') {
    try {
      const context = getAuthContext(request)
      sendJson(response, 200, { authenticated: true, user: { id: context.user.id, name: context.user.name, email: context.user.kind === 'guest' ? undefined : context.user.email, kind: context.user.kind } })
    } catch (error) {
      sendJson(response, 200, { authenticated: false, user: null })
    }
    return
  }

  if (request.url === '/api/auth/register' && request.method === 'POST') {
    try {
      const body = await readJson(request)
      const name = typeof body.name === 'string' ? body.name : ''
      const email = typeof body.email === 'string' ? body.email : ''
      const password = typeof body.password === 'string' ? body.password : ''
      const user = authStore.register(name, email, password)
      const session = authStore.createSession(user)
      setSessionCookie(response, session.id)
      sendJson(response, 201, { user: { id: user.id, name: user.name, email: user.email, kind: 'user' } })
    } catch (error) {
      if (error instanceof AuthError) sendJson(response, 400, { error: error.message })
      else {
        console.error('Registration failed', error instanceof Error ? `${error.name}: ${error.message}` : 'UnknownError')
        sendJson(response, 500, { error: 'Unable to create account' })
      }
    }
    return
  }

  if (request.url === '/api/auth/login' && request.method === 'POST') {
    try {
      const body = await readJson(request)
      const email = typeof body.email === 'string' ? body.email : ''
      const password = typeof body.password === 'string' ? body.password : ''
      const user = authStore.login(email, password)
      const session = authStore.createSession(user)
      setSessionCookie(response, session.id)
      sendJson(response, 200, { user: { id: user.id, name: user.name, email: user.email, kind: 'user' } })
    } catch (error) {
      if (error instanceof AuthError) sendJson(response, 401, { error: error.message })
      else sendJson(response, 500, { error: 'Unable to sign in' })
    }
    return
  }

  if (request.url === '/api/auth/guest' && request.method === 'POST') {
    try {
      const session = authStore.createGuestSession('Hackathon Judge')
      setSessionCookie(response, session.id)
      sendJson(response, 200, { user: { id: session.userId, name: 'Hackathon Judge', kind: 'guest' } })
    } catch {
      sendJson(response, 500, { error: 'Unable to create guest access' })
    }
    return
  }

  if (request.url === '/api/auth/logout' && request.method === 'POST') {
    const cookies = parseCookies(request.headers.cookie)
    const signed = cookies[cookieName]
    const sessionId = signed ? authStore.verifyCookieValue(signed) : undefined
    authStore.logout(sessionId)
    clearSessionCookie(response)
    sendJson(response, 200, { ok: true })
    return
  }

  if (request.url === '/api/auth/delete' && request.method === 'POST') {
    try {
      const context = getAuthContext(request)
      if (context.user.kind !== 'user') {
        sendJson(response, 403, { error: 'Only registered accounts can be deleted here' })
        return
      }
      const body = await readJson(request)
      const email = typeof body.email === 'string' ? body.email : ''
      const password = typeof body.password === 'string' ? body.password : ''
      if (body.confirmation !== 'DELETE') {
        sendJson(response, 400, { error: 'Type DELETE to confirm account removal' })
        return
      }
      authStore.deleteAccount(context.user.id, email, password)
      clearSessionCookie(response)
      sendJson(response, 200, { ok: true })
    } catch (error) {
      if (error instanceof SessionExpiredError) sendJson(response, 401, { error: 'Sign in again before deleting your account' })
      else if (error instanceof AuthError) sendJson(response, 403, { error: error.message })
      else if (error instanceof InvalidRequestError) sendJson(response, 400, { error: error.message })
      else {
        console.error('Account deletion failed', error instanceof Error ? `${error.name}: ${error.message}` : 'UnknownError')
        sendJson(response, 500, { error: 'Unable to delete account; contact support before retrying' })
      }
    }
    return
  }

  if (request.url === '/api/usage' && request.method === 'GET') {
    try {
      const context = getAuthContext(request)
      const limit = context.user.kind === 'guest' ? 3 : 10
      dailyQuota.setLimit(context.user.id, limit)
      sendJson(response, 200, { authenticated: true, kind: context.user.kind, dailyLimit: limit, remaining: dailyQuota.remaining(context.user.id), period: 'UTC day', resetAt: nextUtcReset() })
    } catch {
      sendJson(response, 200, { authenticated: false, kind: null, dailyLimit: 0, remaining: 0, period: 'UTC day', resetAt: nextUtcReset() })
    }
    return
  }

  if (request.url === '/api/ai' && request.method === 'POST') {
    try {
      const body = await readJson(request)
      const validated = validateAiRequest(body)
      const wantsOnline = validated.mode === 'online'
      let quotaKey = (request.headers['x-forwarded-for']?.toString().split(',')[0].trim()) ||
        request.socket.remoteAddress || 'unknown'
      if (wantsOnline) {
        if (!isAiEnabled()) throw new AuthenticationError('AI provider is emergency-disabled')
        try {
          const context = getAuthContext(request)
          quotaKey = context.user.id
          dailyQuota.setLimit(quotaKey, context.user.kind === 'guest' ? 3 : 10)
        } catch (sessionError) {
          const bearerHeader = request.headers.authorization?.toString()
          const bearer = bearerHeader?.startsWith('Bearer ') ? bearerHeader.slice(7).trim() : ''
          if (!bearer || !process.env.MEDEX_AI_TEST_TOKEN) throw new AuthenticationError('Please sign in before using live AI')
          authorizeBearer(request.headers, process.env.MEDEX_AI_TEST_TOKEN)
          quotaKey = createHash('sha256').update(bearer).digest('hex').slice(0, 32)
          dailyQuota.setLimit(quotaKey, 10)
        }
      }
      const clientKey = (request.headers['x-forwarded-for']?.toString().split(',')[0].trim()) ||
        request.socket.remoteAddress || 'unknown'
      const result = wantsOnline
        ? await concurrencyLimiter.run(() => processAiRequest(validated, {
            provider,
            timeoutMs,
            limiter,
            clientKey,
            security: { enabled: isAiEnabled(), authenticated: true, quotaKey },
            onOnlineRequest: (key) => dailyQuota.consume(key),
          }))
        : await processAiRequest(validated, {
            provider: undefined,
            timeoutMs,
            limiter,
            clientKey,
            security: { enabled: isAiEnabled(), authenticated: true, quotaKey },
          })
      sendJson(response, 200, result)
    } catch (error) {
      if (error instanceof InvalidRequestError) sendJson(response, 400, { error: error.message })
      else if (error instanceof AuthenticationError) sendJson(response, 401, { error: error.message })
      else if (error instanceof RequestLimitError) sendJson(response, 429, { error: error.message })
      else if (error instanceof DailyQuotaError) sendJson(response, 429, { error: error.message })
      else if (error instanceof ConcurrencyLimitError) sendJson(response, 429, { error: error.message })
      else {
        console.error('AI gateway request failed', error instanceof Error ? error.name : 'UnknownError')
        sendJson(response, 500, { error: 'AI request failed; retry or use offline mode' })
      }
    }
    return
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { ...securityHeaders, Allow: 'GET, HEAD, POST' })
    response.end()
    return
  }

  const dist = path.resolve(process.cwd(), 'dist')
  const requested = request.url?.split('?')[0] === '/' ? '/index.html' : request.url!.split('?')[0]
  const filePath = path.resolve(dist, `.${requested}`)
  if (!filePath.startsWith(dist + path.sep)) {
    response.writeHead(403, securityHeaders)
    response.end()
    return
  }
  try {
    const content = await readFile(filePath)
    const type = filePath.endsWith('.js') ? 'text/javascript' : filePath.endsWith('.css') ? 'text/css' : 'text/html'
    response.writeHead(200, { ...securityHeaders, 'Content-Type': type })
    response.end(request.method === 'HEAD' ? undefined : content)
  } catch {
    response.writeHead(404, { ...securityHeaders, 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Not found')
  }
}

const host = process.env.HOST ?? '127.0.0.1'
const port = Number(process.env.PORT ?? 8787)
const server = http.createServer(handleRequest)
server.listen(port, host, () => {
  console.log(`MEDEX OMEGA server listening on http://${host}:${port}`)
})
