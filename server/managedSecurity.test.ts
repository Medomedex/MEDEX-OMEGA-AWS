import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  ManagedAiDisabledError,
  ManagedAiSecurity,
  ManagedConcurrencyError,
  ManagedControlUnavailableError,
  ManagedQuotaError,
  type AtomicReservation,
  type AtomicReservationInput,
  type ManagedSecurityPolicy,
  type ManagedSecurityRepository,
  type ManagedUsage,
} from './managedSecurity'

class MockAtomicRepository implements ManagedSecurityRepository {
  enabled = true
  failControlRead = false
  reserveCalls = 0
  readonly reservations = new Map<string, AtomicReservationInput>()
  readonly requests = new Map<string, number>()
  readonly ipRequests = new Map<string, number>()
  readonly usedTokens = new Map<string, number>()
  readonly reservedTokens = new Map<string, number>()
  readonly active = new Map<string, number>()

  async isAiEnabled() {
    if (this.failControlRead) throw new Error('control table unavailable')
    return this.enabled
  }

  async reserveAtomic(input: AtomicReservationInput): Promise<AtomicReservation> {
    this.reserveCalls++
    if (!this.enabled || input.requireAiEnabled !== true) throw new ManagedAiDisabledError()
    const userKey = `${input.day}:${input.accountKey}`
    const globalKey = `${input.day}:global`
    const ipKey = input.guestIpKey ? `${input.day}:${input.guestIpKey}` : undefined
    const userLimit = input.accountKey.startsWith('guest:')
      ? input.policy.guestRequestsPerDay
      : input.policy.userRequestsPerDay
    if ((this.requests.get(userKey) ?? 0) >= userLimit) throw new ManagedQuotaError('account request quota')
    if ((this.requests.get(globalKey) ?? 0) >= input.policy.globalRequestsPerDay) throw new ManagedQuotaError('global request quota')
    if (ipKey && (this.ipRequests.get(ipKey) ?? 0) >= input.policy.guestRequestsPerIpPerDay) {
      throw new ManagedQuotaError('guest address quota')
    }

    const reserve = input.inputTokenReservation + input.outputTokenReservation
    if ((this.usedTokens.get(globalKey) ?? 0) + (this.reservedTokens.get(globalKey) ?? 0) + reserve > input.policy.globalTokensPerDay) {
      throw new ManagedQuotaError('global token quota')
    }
    for (const [id, expiresAt] of this.active) {
      if (expiresAt <= Date.now()) this.active.delete(id)
    }
    if (this.active.size >= input.policy.concurrentRequests) throw new ManagedConcurrencyError()

    this.requests.set(userKey, (this.requests.get(userKey) ?? 0) + 1)
    this.requests.set(globalKey, (this.requests.get(globalKey) ?? 0) + 1)
    if (ipKey) this.ipRequests.set(ipKey, (this.ipRequests.get(ipKey) ?? 0) + 1)
    this.reservedTokens.set(globalKey, (this.reservedTokens.get(globalKey) ?? 0) + reserve)
    this.active.set(input.reservationId, input.leaseExpiresAt)
    this.reservations.set(input.reservationId, input)
    return { id: input.reservationId, accountKey: input.accountKey, day: input.day, reservedTokens: reserve }
  }

  async settleAtomic(input: { reservation: AtomicReservation; actualTokens: number; day: string }) {
    const reservation = this.reservations.get(input.reservation.id)
    if (!reservation || reservation.day !== input.day) throw new Error('reservation missing')
    const globalKey = `${reservation.day}:global`
    this.reservedTokens.set(globalKey, (this.reservedTokens.get(globalKey) ?? 0) - input.reservation.reservedTokens)
    this.usedTokens.set(globalKey, (this.usedTokens.get(globalKey) ?? 0) + input.actualTokens)
    const accountKey = `${reservation.day}:${reservation.accountKey}`
    this.usedTokens.set(accountKey, (this.usedTokens.get(accountKey) ?? 0) + input.actualTokens)
    this.reservations.delete(input.reservation.id)
    this.active.delete(input.reservation.id)
  }

  async getUsage(accountKey: string, day: string): Promise<ManagedUsage> {
    const key = `${day}:${accountKey}`
    return {
      requests: this.requests.get(key) ?? 0,
      tokens: this.usedTokens.get(key) ?? 0,
      resetAt: new Date(`${day}T00:00:00.000Z`).toISOString(),
    }
  }
}

const policy: ManagedSecurityPolicy = {
  userRequestsPerDay: 1,
  guestRequestsPerDay: 2,
  guestRequestsPerIpPerDay: 1,
  globalRequestsPerDay: 3,
  globalTokensPerDay: 500,
  maxInputTokens: 60,
  maxOutputTokens: 40,
  concurrentRequests: 2,
}
const guestIpHashKey = 'test-only-guest-ip-hmac-key-32-bytes'

describe('mocked managed security boundary', () => {
  it('reserves the maximum token budget atomically and HMACs guest addresses', async () => {
    const repository = new MockAtomicRepository()
    const service = new ManagedAiSecurity(repository, guestIpHashKey, policy, () => new Date('2026-12-26T23:59:00Z'))
    const identity = { id: 'guest-1', kind: 'guest' as const, guestIp: '203.0.113.8' }

    const reservation = await service.reserve(identity, 'request-1', 42)

    expect(reservation.reservedTokens).toBe(100)
    const stored = repository.reservations.get('request-1')!
    expect(stored.accountKey).toBe('guest:guest-1')
    expect(stored.guestIpKey).toBe(`ip:${createHmac('sha256', guestIpHashKey).update('203.0.113.8').digest('hex')}`)
    expect(stored.guestIpKey).not.toContain('203.0.113.8')
    expect(stored.requireAiEnabled).toBe(true)
    expect(stored.leaseExpiresAt).toBe(Date.parse('2026-12-26T23:59:30Z'))
  })

  it('enforces user, global and per-address guest request limits under concurrent calls', async () => {
    const repository = new MockAtomicRepository()
    const userService = new ManagedAiSecurity(repository, guestIpHashKey, policy)
    const user = { id: 'user-1', kind: 'user' as const }

    const attempts = await Promise.allSettled([
      userService.reserve(user, 'u1', 20),
      userService.reserve(user, 'u2', 20),
    ])
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1)
    expect(attempts.filter((attempt) => attempt.status === 'rejected' && attempt.reason instanceof ManagedQuotaError)).toHaveLength(1)

    const guestService = new ManagedAiSecurity(repository, guestIpHashKey, policy)
    await guestService.reserve({ id: 'guest-a', kind: 'guest', guestIp: '198.51.100.4' }, 'g1', 20)
    await expect(guestService.reserve(
      { id: 'guest-b', kind: 'guest', guestIp: '198.51.100.4' }, 'g2', 20,
    )).rejects.toBeInstanceOf(ManagedQuotaError)
  })

  it('tracks reservations across service instances and charges the reserved ceiling when token usage is unavailable', async () => {
    const repository = new MockAtomicRepository()
    const fixedNow = () => new Date('2026-12-26T23:59:00Z')
    const first = new ManagedAiSecurity(repository, guestIpHashKey, policy, fixedNow)
    const reservation = await first.reserve({ id: 'user-1', kind: 'user' }, 'req-1', 15)
    const restarted = new ManagedAiSecurity(repository, guestIpHashKey, policy, () => new Date('2026-12-27T00:01:00Z'))

    await restarted.settle(reservation)

    expect(await repository.getUsage('user:user-1', '2026-12-26')).toMatchObject({ requests: 1, tokens: 100 })
    expect(repository.reservations.has('req-1')).toBe(false)
  })

  it('fails closed when emergency-control state cannot be read or is disabled', async () => {
    const repository = new MockAtomicRepository()
    const service = new ManagedAiSecurity(repository, guestIpHashKey, policy)
    repository.failControlRead = true
    await expect(service.reserve({ id: 'user-1', kind: 'user' }, 'req-1', 1))
      .rejects.toBeInstanceOf(ManagedControlUnavailableError)
    expect(repository.reserveCalls).toBe(0)

    repository.failControlRead = false
    repository.enabled = false
    await expect(service.reserve({ id: 'user-1', kind: 'user' }, 'req-2', 1))
      .rejects.toBeInstanceOf(ManagedAiDisabledError)
    expect(repository.reserveCalls).toBe(0)
  })

  it('rejects concurrent reservations above the configured limit', async () => {
    const repository = new MockAtomicRepository()
    const constrainedPolicy = { ...policy, userRequestsPerDay: 10, globalRequestsPerDay: 10, globalTokensPerDay: 1000 }
    const service = new ManagedAiSecurity(repository, guestIpHashKey, constrainedPolicy)

    await service.reserve({ id: 'user-1', kind: 'user' }, 'req-1', 10)
    await service.reserve({ id: 'user-2', kind: 'user' }, 'req-2', 10)
    await expect(service.reserve({ id: 'user-3', kind: 'user' }, 'req-3', 10))
      .rejects.toBeInstanceOf(ManagedConcurrencyError)
  })
})
