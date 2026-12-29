import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { CognitoIdentityProviderClient, SignUpCommand, ConfirmSignUpCommand, InitiateAuthCommand, DeleteUserCommand } from '@aws-sdk/client-cognito-identity-provider'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, DeleteCommand, UpdateCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb'
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime'
import { CognitoJwtVerifier } from 'aws-jwt-verify'
import { processAiRequest, validateAiRequest, InvalidRequestError, type Provider } from './aiGateway'

import { LIMITS, ManagedHttpError, guestBucket, reservationKeys, countUpdate, inputWithinBudget } from './managedPolicy'

const region = 'eu-north-1'
const modelId = 'openai.gpt-oss-20b-1:0'
const sessionSeconds = 3600
const leaseMs = 300000
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const day = (now = new Date()) => now.toISOString().slice(0, 10)
const ttl = (days: number) => Math.floor(Date.now() / 1000) + days * 86400
const reset = () => { const d = new Date(); d.setUTCHours(24, 0, 0, 0); return d.toISOString() }
function eq(a: string, b: string) { return /^[a-f0-9]{64}$/.test(a) && /^[a-f0-9]{64}$/.test(b) && timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex')) }
function str(value: unknown, min: number, max: number) {
  if (typeof value !== 'string' || value.length < min || value.length > max) throw new ManagedHttpError(400, 'Invalid account details')
  return value
}
function emailOf(value: unknown) {
  const email = str(value, 3, 254).trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ManagedHttpError(400, 'Enter a valid email address')
  return email
}
type User = { id: string; kind: 'user' | 'guest'; name: string; email?: string }
type Session = { pk: string; proof: string; until: number; user: User }
type Lease = { pk: string; owner: string; account: string; global: string }
type Reply = (response: ServerResponse, status: number, body: unknown) => void
const cookieName = 'medex_session'
function readCookie(request: IncomingMessage) {
  const raw = request.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1)
  const match = raw?.match(/^(user|guest)\.([a-zA-Z0-9-]{16,80})\.([a-f0-9]{64})$/)
  return match ? { kind: match[1] as User['kind'], id: match[2], proof: sha(match[3]) } : undefined
}
function cookie(response: ServerResponse, value = '', age = 0) {
  response.setHeader('Set-Cookie', `${cookieName}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${age}`)
}

class ManagedBackend {
  private readonly table: string
  private readonly pool: string
  private readonly clientId: string
  private readonly clientSecret: string
  private readonly hashKey: string
  private readonly ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region, maxAttempts: 2 }), { marshallOptions: { removeUndefinedValues: true } })
  private readonly cognito = new CognitoIdentityProviderClient({ region, maxAttempts: 1 })
  private readonly bedrock = new BedrockRuntimeClient({ region, maxAttempts: 1 })
  private readonly accessVerifier
  private readonly idVerifier
  constructor() {
    this.table = process.env.MEDEX_SECURITY_TABLE ?? ''
    this.pool = process.env.MEDEX_COGNITO_POOL_ID ?? ''
    this.clientId = process.env.MEDEX_COGNITO_CLIENT_ID ?? ''
    this.clientSecret = process.env.MEDEX_COGNITO_CLIENT_SECRET ?? ''
    this.hashKey = process.env.MEDEX_GUEST_HASH_KEY ?? ''
    if (!/^[A-Za-z0-9_.-]{3,255}$/.test(this.table) || !/^eu-north-1_[A-Za-z0-9]+$/.test(this.pool) || !/^[a-z0-9]{10,128}$/.test(this.clientId) || this.clientSecret.length < 20 || this.hashKey.length < 32) throw new Error('Managed configuration incomplete')
    this.accessVerifier = CognitoJwtVerifier.create({ userPoolId: this.pool, tokenUse: 'access', clientId: this.clientId })
    this.idVerifier = CognitoJwtVerifier.create({ userPoolId: this.pool, tokenUse: 'id', clientId: this.clientId })
  }
  private async get(pk: string) { return (await this.ddb.send(new GetCommand({ TableName: this.table, Key: { pk }, ConsistentRead: true }))).Item }
  private hash(email: string) { return createHmac('sha256', this.clientSecret).update(email + this.clientId).digest('base64') }
  private sessionKey(kind: string, id: string) { return `session#${kind}#${sha(id)}` }
  private bucket(req: IncomingMessage) { return guestBucket(req, this.hashKey, process.env.MEDEX_VERIFIED_EDGE_IP_HEADER) }
  async enabled() { return (await this.get('control#ai'))?.enabled === true && process.env.MEDEX_AI_ENABLED === 'true' && process.env.MEDEX_AI_PROVIDER === 'bedrock' }
  async status() { const control = await this.get('control#ai'); return { ready: typeof control?.enabled === 'boolean', enabled: control?.enabled === true && process.env.MEDEX_AI_ENABLED === 'true' && process.env.MEDEX_AI_PROVIDER === 'bedrock' } }
  private async guardAuth(action: string) {
    // Shared hard daily authentication budgets, independent of user-supplied headers.
    const cap = action === 'register' ? 10 : action === 'confirm' ? 50 : 200
    await this.ddb.send(new TransactWriteCommand({ TransactItems: [countUpdate(this.table, `auth#${day()}#${action}`, cap, 0, 0, ttl(2))] }))
  }
  async signUp(body: Record<string, unknown>) {
    if (process.env.MEDEX_REGISTRATION_ENABLED !== 'true') throw new ManagedHttpError(503, 'Registration is not enabled yet')
    const email = emailOf(body.email), name = str(body.name, 2, 60).trim(), password = str(body.password, 12, 128)
    if (name.length < 2) throw new ManagedHttpError(400, 'Enter a display name')
    await this.guardAuth('register')
    await this.cognito.send(new SignUpCommand({ ClientId: this.clientId, SecretHash: this.hash(email), Username: email, Password: password, UserAttributes: [{ Name: 'email', Value: email }, { Name: 'name', Value: name }] }))
  }
  async confirm(body: Record<string, unknown>) {
    const email = emailOf(body.email), code = str(body.code, 6, 8)
    if (!/^\d+$/.test(code)) throw new ManagedHttpError(400, 'Invalid confirmation code')
    await this.guardAuth('confirm')
    await this.cognito.send(new ConfirmSignUpCommand({ ClientId: this.clientId, SecretHash: this.hash(email), Username: email, ConfirmationCode: code }))
  }
  async authenticate(body: Record<string, unknown>) {
    const email = emailOf(body.email), password = str(body.password, 1, 128)
    await this.guardAuth('login')
    const result = await this.cognito.send(new InitiateAuthCommand({ ClientId: this.clientId, AuthFlow: 'USER_PASSWORD_AUTH', AuthParameters: { USERNAME: email, PASSWORD: password, SECRET_HASH: this.hash(email) } }))
    const auth = result.AuthenticationResult
    if (!auth?.AccessToken || !auth.IdToken || result.ChallengeName) throw new ManagedHttpError(401, 'Complete account verification before signing in')
    const [access, id] = await Promise.all([this.accessVerifier.verify(auth.AccessToken), this.idVerifier.verify(auth.IdToken)])
    if (access.sub !== id.sub || id.email_verified !== true || typeof id.email !== 'string') throw new ManagedHttpError(401, 'Account verification required')
    const user: User = { id: id.sub, kind: 'user', name: typeof id.name === 'string' ? id.name : id.email, email: id.email }
    return { user, accessToken: auth.AccessToken, until: Math.min(access.exp, id.exp, Math.floor(Date.now() / 1000) + sessionSeconds) * 1000 }
  }
  async newSession(user: User, response: ServerResponse, until = Date.now() + sessionSeconds * 1000) {
    const token = randomBytes(32).toString('hex'), pk = this.sessionKey(user.kind, user.id)
    // One session per registered account. Atomic replacement revokes the previous cookie.
    await this.ddb.send(new PutCommand({ TableName: this.table, Item: { pk, proof: sha(token), until, expiresAt: Math.ceil(until / 1000), user }, ConditionExpression: 'attribute_not_exists(deleting) OR deleting = :no', ExpressionAttributeValues: { ':no': false } }))
    cookie(response, `${user.kind}.${user.id}.${token}`, Math.max(0, Math.floor((until - Date.now()) / 1000)))
  }
  async newGuest(response: ServerResponse) {
    await this.guardAuth('guest')
    // Guest identity recreation cannot reset the shared/verified-IP quota.
    const user: User = { id: randomUUID(), kind: 'guest', name: 'Hackathon Judge' }
    await this.newSession(user, response)
    return user
  }
  async session(request: IncomingMessage): Promise<Session> {
    const presented = readCookie(request)
    if (!presented) throw new ManagedHttpError(401, 'Sign in to continue')
    const pk = this.sessionKey(presented.kind, presented.id), row = await this.get(pk)
    if (!row || row.deleting || typeof row.proof !== 'string' || !eq(row.proof, presented.proof) || typeof row.until !== 'number' || row.until <= Date.now() || row.user?.id !== presented.id || row.user?.kind !== presented.kind) throw new ManagedHttpError(401, 'Session expired; sign in again')
    return { pk, proof: row.proof, until: row.until, user: row.user }
  }
  async logout(request: IncomingMessage, response: ServerResponse) {
    const p = readCookie(request)
    if (p) {
      try { await this.ddb.send(new DeleteCommand({ TableName: this.table, Key: { pk: this.sessionKey(p.kind, p.id) }, ConditionExpression: 'proof = :proof AND attribute_not_exists(deleting)', ExpressionAttributeValues: { ':proof': p.proof } })) }
      catch (e) { if ((e as Error).name !== 'ConditionalCheckFailedException') throw e }
    }
    cookie(response)
  }
  async removeAccount(s: Session, body: Record<string, unknown>, response: ServerResponse) {
    if (s.user.kind !== 'user' || body.confirmation !== 'DELETE') throw new ManagedHttpError(403, 'Registered account and DELETE confirmation required')
    const auth = await this.authenticate(body)
    if (auth.user.id !== s.user.id) throw new ManagedHttpError(403, 'Account confirmation failed')
    // Block all new sessions before deleting the Cognito identity. If the AWS call
    // is ambiguous, keep the tombstone and require operator reconciliation.
    await this.ddb.send(new UpdateCommand({ TableName: this.table, Key: { pk: s.pk }, UpdateExpression: 'SET deleting = :yes REMOVE #u, proof, #until, expiresAt', ConditionExpression: 'proof = :proof AND #until > :now', ExpressionAttributeNames: { '#u': 'user', '#until': 'until' }, ExpressionAttributeValues: { ':yes': true, ':proof': s.proof, ':now': Date.now() } }))
    cookie(response)
    await this.cognito.send(new DeleteUserCommand({ AccessToken: auth.accessToken }))
    // Keep an irreversible pseudonymous tombstone for 24h to reject in-flight logins.
    await this.ddb.send(new UpdateCommand({ TableName: this.table, Key: { pk: s.pk }, UpdateExpression: 'SET expiresAt = :ttl', ConditionExpression: 'deleting = :yes', ExpressionAttributeValues: { ':ttl': ttl(1), ':yes': true } }))
  }
  async usage(s: Session, req: IncomingMessage) {
    const keys = reservationKeys(s.user.kind, s.user.id, this.bucket(req))
    const [account, global] = await Promise.all([this.get(keys.account), this.get(keys.global)])
    const remaining = Math.max(0, Math.min(keys.limit - (account?.requests ?? 0), LIMITS.global - (global?.requests ?? 0)))
    return { authenticated: true, kind: s.user.kind, dailyLimit: keys.limit, remaining, period: 'UTC day', resetAt: reset() }
  }
  async reserve(s: Session, req: IncomingMessage): Promise<Lease> {
    const keys = reservationKeys(s.user.kind, s.user.id, this.bucket(req)), now = Date.now(), owner = randomBytes(16).toString('hex'), cost = LIMITS.input + LIMITS.output
    for (let slot = 0; slot < LIMITS.leases; slot++) {
      const pk = `lease#${slot}`
      const items: NonNullable<TransactWriteCommandInput['TransactItems']> = [
        { ConditionCheck: { TableName: this.table, Key: { pk: 'control#ai' }, ConditionExpression: 'enabled = :yes', ExpressionAttributeValues: { ':yes': true } } },
        { ConditionCheck: { TableName: this.table, Key: { pk: s.pk }, ConditionExpression: 'proof = :proof AND #until > :now AND attribute_not_exists(deleting)', ExpressionAttributeNames: { '#until': 'until' }, ExpressionAttributeValues: { ':proof': s.proof, ':now': now } } },
        countUpdate(this.table, keys.account, keys.limit, keys.limit * cost, cost, ttl(3)),
        countUpdate(this.table, keys.global, LIMITS.global, LIMITS.tokens, cost, ttl(3)),
        { Put: { TableName: this.table, Item: { pk, owner, leaseUntil: now + leaseMs, expiresAt: ttl(1) }, ConditionExpression: 'attribute_not_exists(pk) OR leaseUntil <= :now', ExpressionAttributeValues: { ':now': now } } },
      ]
      try {
        await this.ddb.send(new TransactWriteCommand({ ClientRequestToken: `${owner}-${slot}`, TransactItems: items }))
        return { pk, owner, account: keys.account, global: keys.global }
      } catch (e) {
        if ((e as Error).name !== 'TransactionCanceledException') throw e
      }
    }
    throw new ManagedHttpError(429, 'Daily quota, concurrency limit or emergency control reached')
  }
  async settle(lease: Lease, usage: { inputTokens?: number; outputTokens?: number }) {
    const i = usage.inputTokens, o = usage.outputTokens
    if (typeof i !== 'number' || typeof o !== 'number' || !Number.isSafeInteger(i) || !Number.isSafeInteger(o) || i < 0 || o < 0 || i > LIMITS.input || o > LIMITS.output) {
      // Unexpected provider accounting: disable managed inference until reviewed.
      await this.ddb.send(new UpdateCommand({ TableName: this.table, Key: { pk: 'control#ai' }, UpdateExpression: 'SET enabled = :no', ExpressionAttributeValues: { ':no': false } }))
      throw new Error('Provider usage outside reserved budget')
    }
    // Reservations are never refunded. Record measured usage and release only
    // after a definite successful response, atomically, guarded by lease owner.
    await this.ddb.send(new TransactWriteCommand({ TransactItems: [
      { Delete: { TableName: this.table, Key: { pk: lease.pk }, ConditionExpression: '#owner = :owner', ExpressionAttributeNames: { '#owner': 'owner' }, ExpressionAttributeValues: { ':owner': lease.owner } } },
      ...[lease.account, lease.global].map(pk => ({ Update: { TableName: this.table, Key: { pk }, UpdateExpression: 'ADD actualInput :i, actualOutput :o', ConditionExpression: 'attribute_exists(pk)', ExpressionAttributeValues: { ':i': i, ':o': o } } })),
    ] }))
  }
  async ai(req: IncomingMessage, body: unknown) {
    const validated = validateAiRequest(body)
    if (validated.mode !== 'online') return processAiRequest(validated, { timeoutMs: 15000, security: { enabled: true } })
    if (!await this.enabled()) throw new ManagedHttpError(503, 'Live AI is currently disabled')
    const s = await this.session(req)
    let gateError: unknown
    const provider: Provider = { name: 'amazon-bedrock', generate: async (prompt, system, signal) => {
      const messages = [{ role: 'user' as const, content: [{ text: prompt }] }], systemBlocks = [{ text: system }]
      try {
        // GPT-OSS 20B has no CountTokens API. Use a conservative UTF-8 byte budget
        // with a template allowance, then audit reported usage. This is not exact pre-counting.
        if (/<\|[^\r\n]{0,80}\|>/.test(prompt) || !inputWithinBudget(prompt, system)) throw new ManagedHttpError(400, 'Input too large for the conservative AI budget; shorten the message or history')
        if (signal.aborted) throw new ManagedHttpError(503, 'Request timed out before reservation')
        const lease = await this.reserve(s, req)
        if (signal.aborted || !await this.enabled()) throw new ManagedHttpError(503, 'Live AI disabled or timed out before inference')
        const result = await this.bedrock.send(new ConverseCommand({ modelId, messages, system: systemBlocks, inferenceConfig: { maxTokens: LIMITS.output, temperature: 0 } }), { abortSignal: signal })
        if (!result.usage) throw new Error('Provider usage absent')
        await this.settle(lease, result.usage)
        return { text: result.output?.message?.content?.map(c => c.text ?? '').join('') ?? '', usage: result.usage }
      } catch (e) { gateError = e; throw e }
    } }
    const result = await processAiRequest(validated, { provider, timeoutMs: 20000, security: { enabled: true, authenticated: true } })
    // Existing gateway labels provider errors as offline fallback. Do not mask
    // security denial or missing accounting as successful live generation.
    if (gateError) throw gateError
    return result
  }
}

let instance: ManagedBackend | undefined
export async function managedRequest(request: IncomingMessage, response: ServerResponse, send: Reply, read: (req: IncomingMessage) => Promise<unknown>) {
  const route = request.url?.split('?')[0]
  if (!route?.startsWith('/api/')) return false
  try {
    if (request.method === 'POST') {
      const origin = request.headers.origin
      const deployId = process.env.AMPLIFY_DEPLOYMENT_ID
      const origins = ['https://preview-jtqv--medex-omega.amplify.app']
      if (deployId && /^[a-z0-9-]+$/.test(deployId)) origins.push(`https://${deployId}--medex-omega.amplify.app`)
      if (['cross-site', 'same-site'].includes(String(request.headers['sec-fetch-site'])) || (origin && !origins.includes(origin))) throw new ManagedHttpError(403, 'Cross-origin request rejected')
    }
    if (route === '/api/ai' && request.method === 'POST') {
      const body = await read(request), validated = validateAiRequest(body)
      if (validated.mode !== 'online') { send(response, 200, await processAiRequest(validated, { timeoutMs: 15000, security: { enabled: true } })); return true }
      if (process.env.MEDEX_AI_ENABLED !== 'true') throw new ManagedHttpError(503, 'Live AI is currently disabled')
      instance ??= new ManagedBackend()
      send(response, 200, await instance.ai(request, validated)); return true
    }
    instance ??= new ManagedBackend()
    const b = instance
    if (route === '/api/health' && request.method === 'GET') {
      const status = await b.status()
      send(response, status.ready ? 200 : 503, { status: status.ready ? 'ok' : 'unavailable', managedSecurity: status.ready, aiMode: status.enabled ? 'bedrock-ready' : 'offline', aiEnabled: status.enabled, providerConfigured: true }); return true
    }
    if (route === '/api/auth/me' && request.method === 'GET') {
      try { const s = await b.session(request); send(response, 200, { authenticated: true, user: s.user }) }
      catch (e) { if (e instanceof ManagedHttpError && e.status === 401) send(response, 200, { authenticated: false, user: null }); else throw e }
      return true
    }
    if (route === '/api/usage' && request.method === 'GET') { send(response, 200, await b.usage(await b.session(request), request)); return true }
    if (request.method !== 'POST') { send(response, 404, { error: 'API route not found' }); return true }
    if (route === '/api/auth/guest') { send(response, 200, { user: await b.newGuest(response) }); return true }
    if (route === '/api/auth/logout') { await b.logout(request, response); send(response, 200, { ok: true }); return true }
    const body = await read(request)
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ManagedHttpError(400, 'Invalid request')
    const data = body as Record<string, unknown>
    if (route === '/api/auth/register') { await b.signUp(data); send(response, 202, { confirmationRequired: true }); return true }
    if (route === '/api/auth/confirm') { await b.confirm(data); send(response, 200, { confirmed: true }); return true }
    if (route === '/api/auth/login') { const auth = await b.authenticate(data); await b.newSession(auth.user, response, auth.until); send(response, 200, { user: auth.user }); return true }
    if (route === '/api/auth/delete') { await b.removeAccount(await b.session(request), data, response); send(response, 200, { ok: true }); return true }
    send(response, 404, { error: 'API route not found' })
  } catch (e) {
    if (e instanceof ManagedHttpError) send(response, e.status, { error: e.message })
    else if (e instanceof InvalidRequestError) send(response, 400, { error: e.message })
    else if (['NotAuthorizedException', 'UserNotConfirmedException', 'UserNotFoundException', 'CodeMismatchException', 'ExpiredCodeException', 'InvalidPasswordException', 'UsernameExistsException', 'InvalidParameterException'].includes((e as Error).name)) send(response, 400, { error: 'Account request could not be completed; check your details and confirmation code' })
    else if (['TransactionCanceledException', 'TooManyRequestsException', 'LimitExceededException', 'ProvisionedThroughputExceededException'].includes((e as Error).name)) send(response, 429, { error: 'Request limit reached; try later' })
    else { console.error('Managed AWS request failed', e instanceof Error ? e.name : 'UnknownError'); send(response, 503, { error: 'Managed security unavailable; offline tools remain available' }) }
  }
  return true
}
