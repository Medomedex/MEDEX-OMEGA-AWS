import { createHash, pbkdf2Sync, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import path from 'node:path'

export interface AuthUser {
  id: string
  name: string
  email: string
  passwordHash: string
  passwordSalt: string
  kind: 'user' | 'guest'
  createdAt: string
}

export interface AuthSession {
  id: string
  userId: string
  expiresAt: number
  kind: 'user' | 'guest'
}

export class AuthError extends Error {}
export class SessionExpiredError extends AuthError {}

export class AuthStore {
  private readonly dataPath: string
  private readonly sessionPath: string
  private readonly secret: string

  constructor(directory: string, secret: string) {
    this.dataPath = path.join(directory, 'users.json')
    this.sessionPath = path.join(directory, 'sessions.json')
    this.secret = secret
    mkdirSync(directory, { recursive: true })
  }

  private readJson(filePath: string): unknown {
    if (!existsSync(filePath)) return {}
    try { return JSON.parse(readFileSync(filePath, 'utf8')) }
    catch { return {} }
  }

  private writeJson(filePath: string, value: unknown) {
    const temporary = `${filePath}.tmp`
    writeFileSync(temporary, JSON.stringify(value), { encoding: 'utf8', mode: 0o600 })
    renameSync(temporary, filePath)
  }

  private users(): Record<string, AuthUser> {
    return this.readJson(this.dataPath) as Record<string, AuthUser>
  }

  private sessions(): Record<string, AuthSession> {
    return this.readJson(this.sessionPath) as Record<string, AuthSession>
  }

  private hashPassword(password: string, salt: string) {
    return pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex')
  }

  register(name: string, email: string, password: string): AuthUser {
    const normalizedName = name.trim()
    const normalizedEmail = email.trim().toLowerCase()
    if (normalizedName.length < 2 || normalizedName.length > 60) throw new AuthError('Name must be between 2 and 60 characters')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new AuthError('Enter a valid email address')
    if (password.length < 10 || password.length > 128) throw new AuthError('Password must be 10 to 128 characters')
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      throw new AuthError('Password must include uppercase, lowercase and numeric characters')
    }
    const users = this.users()
    if (Object.values(users).some((user) => user.email === normalizedEmail)) {
      throw new AuthError('An account already exists for this email')
    }
    const id = randomBytes(16).toString('hex')
    const passwordSalt = randomBytes(16).toString('hex')
    const user: AuthUser = {
      id,
      name: normalizedName,
      email: normalizedEmail,
      passwordHash: this.hashPassword(password, passwordSalt),
      passwordSalt,
      kind: 'user',
      createdAt: new Date().toISOString(),
    }
    users[id] = user
    this.writeJson(this.dataPath, users)
    return user
  }

  login(email: string, password: string): AuthUser {
    const normalizedEmail = email.trim().toLowerCase()
    const user = Object.values(this.users()).find((candidate) => candidate.email === normalizedEmail)
    if (!user) throw new AuthError('Email or password is incorrect')
    const computed = this.hashPassword(password, user.passwordSalt)
    const actual = Buffer.from(user.passwordHash, 'hex')
    const candidate = Buffer.from(computed, 'hex')
    if (actual.length !== candidate.length || !timingSafeEqual(actual, candidate)) {
      throw new AuthError('Email or password is incorrect')
    }
    return user
  }

  createSession(user: AuthUser, lifetimeMs = 7 * 24 * 60 * 60 * 1000): AuthSession {
    const id = randomBytes(32).toString('hex')
    const session: AuthSession = { id, userId: user.id, expiresAt: Date.now() + lifetimeMs, kind: user.kind }
    const sessions = this.sessions()
    sessions[id] = session
    this.writeJson(this.sessionPath, sessions)
    return session
  }

  createGuestSession(name = 'Hackathon Judge'): AuthSession {
    const id = randomBytes(16).toString('hex')
    const guest: AuthUser = {
      id: `guest-${id}`,
      name,
      email: 'guest@local.invalid',
      passwordHash: '',
      passwordSalt: '',
      kind: 'guest',
      createdAt: new Date().toISOString(),
    }
    const users = this.users()
    users[guest.id] = guest
    this.writeJson(this.dataPath, users)
    return this.createSession(guest)
  }

  getSession(sessionId: string | undefined): { session: AuthSession; user: AuthUser } {
    if (!sessionId) throw new SessionExpiredError('Sign in to continue')
    const sessions = this.sessions()
    const session = sessions[sessionId]
    if (!session) throw new SessionExpiredError('Your session has ended. Please sign in again.')
    if (session.expiresAt <= Date.now()) {
      delete sessions[sessionId]
      this.writeJson(this.sessionPath, sessions)
      throw new SessionExpiredError('Your session has expired. Please sign in again.')
    }
    const user = this.users()[session.userId]
    if (!user) throw new SessionExpiredError('This account is no longer available')
    return { session, user }
  }

  logout(sessionId: string | undefined) {
    if (!sessionId) return
    const sessions = this.sessions()
    const session = sessions[sessionId]
    delete sessions[sessionId]
    if (session?.kind === 'guest') {
      for (const [id, candidate] of Object.entries(sessions)) {
        if (candidate.userId === session.userId) delete sessions[id]
      }
      const users = this.users()
      delete users[session.userId]
      this.writeJson(this.dataPath, users)
    }
    this.writeJson(this.sessionPath, sessions)
  }

  deleteAccount(userId: string, email: string, password: string) {
    const user = this.login(email, password)
    if (user.kind !== 'user' || user.id !== userId) {
      throw new AuthError('Account confirmation failed')
    }
    const users = this.users()
    const sessions = this.sessions()
    delete users[userId]
    for (const [id, session] of Object.entries(sessions)) {
      if (session.userId === userId) delete sessions[id]
    }
    this.writeJson(this.dataPath, users)
    this.writeJson(this.sessionPath, sessions)
  }

  rotateSession(sessionId: string): AuthSession {
    const current = this.getSession(sessionId)
    this.logout(sessionId)
    return this.createSession(current.user)
  }

  signedCookieValue(sessionId: string): string {
    const signature = createHash('sha256').update(`${this.secret}:${sessionId}`).digest('hex')
    return `${sessionId}.${signature}`
  }

  verifyCookieValue(value: string): string | undefined {
    const separator = value.lastIndexOf('.')
    if (separator < 1) return undefined
    const sessionId = value.slice(0, separator)
    const signature = value.slice(separator + 1)
    const expected = createHash('sha256').update(`${this.secret}:${sessionId}`).digest('hex')
    const actualBuffer = Buffer.from(signature)
    const expectedBuffer = Buffer.from(expected)
    if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) return undefined
    return sessionId
  }
}
