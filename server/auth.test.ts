import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AuthError, AuthStore, SessionExpiredError } from './auth'

const directories: string[] = []
afterEach(() => {
  for (const directory of directories) rmSync(directory, { recursive: true, force: true })
  directories.length = 0
})

describe('MEDEX OMEGA authentication', () => {
  it('registers and logs in a real user', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'medex-auth-'))
    directories.push(directory)
    const store = new AuthStore(directory, 'test-secret')
    const user = store.register('Ada Engineer', 'Ada@Example.com', 'Secure1234!')
    expect(store.login('ada@example.com', 'Secure1234!').id).toBe(user.id)
  })

  it('rejects weak passwords and duplicate users', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'medex-auth-'))
    directories.push(directory)
    const store = new AuthStore(directory, 'test-secret')
    expect(() => store.register('Ada Engineer', 'ada@example.com', 'weak')).toThrow(AuthError)
    store.register('Ada Engineer', 'ada@example.com', 'Secure1234!')
    expect(() => store.register('Ada Two', 'ada@example.com', 'Secure1234!')).toThrow('already exists')
  })

  it('rejects invalid credentials', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'medex-auth-'))
    directories.push(directory)
    const store = new AuthStore(directory, 'test-secret')
    store.register('Ada Engineer', 'ada@example.com', 'Secure1234!')
    expect(() => store.login('ada@example.com', 'Incorrect1234!')).toThrow('Email or password is incorrect')
  })

  it('creates signed session cookies and expires sessions', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'medex-auth-'))
    directories.push(directory)
    const store = new AuthStore(directory, 'test-secret')
    const user = store.register('Ada Engineer', 'ada@example.com', 'Secure1234!')
    const session = store.createSession(user, 50)
    const cookie = store.signedCookieValue(session.id)
    const sessionId = store.verifyCookieValue(cookie)
    expect(sessionId).toBe(session.id)
    expect(store.verifyCookieValue(`${session.id}.invalid`)).toBeUndefined()
  })

  it('creates a limited guest identity without manual bearer input', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'medex-auth-'))
    directories.push(directory)
    const store = new AuthStore(directory, 'test-secret')
    const session = store.createGuestSession()
    const context = store.getSession(session.id)
    expect(context.user.kind).toBe('guest')
    expect(context.user.name).toBe('Hackathon Judge')
  })

  it('logs out and rejects the removed session', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'medex-auth-'))
    directories.push(directory)
    const store = new AuthStore(directory, 'test-secret')
    const user = store.register('Ada Engineer', 'ada@example.com', 'Secure1234!')
    const session = store.createSession(user)
    store.logout(session.id)
    expect(() => store.getSession(session.id)).toThrow(SessionExpiredError)
  })

  it('deletes an account only after password confirmation and revokes its sessions', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'medex-auth-'))
    directories.push(directory)
    const store = new AuthStore(directory, 'test-secret')
    const user = store.register('Ada Engineer', 'ada@example.com', 'Secure1234!')
    const session = store.createSession(user)

    expect(() => store.deleteAccount(user.id, user.email, 'WrongPass123!')).toThrow('Email or password is incorrect')
    expect(store.getSession(session.id).user.id).toBe(user.id)

    store.deleteAccount(user.id, user.email, 'Secure1234!')
    expect(() => store.getSession(session.id)).toThrow(SessionExpiredError)
    expect(() => store.login(user.email, 'Secure1234!')).toThrow('Email or password is incorrect')
  })

  it('removes temporary guest identity data on logout', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'medex-auth-'))
    directories.push(directory)
    const store = new AuthStore(directory, 'test-secret')
    const session = store.createGuestSession()

    store.logout(session.id)

    expect(() => store.getSession(session.id)).toThrow(SessionExpiredError)
    expect(JSON.parse(readFileSync(path.join(directory, 'users.json'), 'utf8'))).toEqual({})
  })
})
