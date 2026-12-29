import { createHmac } from 'node:crypto'

export type ManagedAccountKind = 'user' | 'guest'

export interface ManagedAiIdentity {
  id: string
  kind: ManagedAccountKind
  guestIp?: string
}

export interface ManagedSecurityPolicy {
  userRequestsPerDay: number
  guestRequestsPerDay: number
  guestRequestsPerIpPerDay: number
  globalRequestsPerDay: number
  globalTokensPerDay: number
  maxInputTokens: number
  maxOutputTokens: number
  concurrentRequests: number
}

export interface AtomicReservationInput {
  reservationId: string
  accountKey: string
  guestIpKey?: string
  day: string
  inputTokenReservation: number
  outputTokenReservation: number
  leaseExpiresAt: number
  policy: ManagedSecurityPolicy
  requireAiEnabled: true
}

export interface AtomicReservation {
  id: string
  accountKey: string
  day: string
  reservedTokens: number
}

export interface ManagedUsage {
  requests: number
  tokens: number
  resetAt: string
}

export interface ManagedSecurityRepository {
  reserveAtomic(input: AtomicReservationInput): Promise<AtomicReservation>
  settleAtomic(input: { reservation: AtomicReservation; actualTokens: number; day: string }): Promise<void>
  getUsage(accountKey: string, day: string): Promise<ManagedUsage>
  isAiEnabled(): Promise<boolean>
}

export class ManagedQuotaError extends Error {}
export class ManagedConcurrencyError extends Error {}
export class ManagedAiDisabledError extends Error {}
export class ManagedControlUnavailableError extends Error {}

const defaultPolicy: ManagedSecurityPolicy = {
  userRequestsPerDay: 10,
  guestRequestsPerDay: 3,
  guestRequestsPerIpPerDay: 3,
  globalRequestsPerDay: 1000,
  globalTokensPerDay: 5_000_000,
  maxInputTokens: 4096,
  maxOutputTokens: 512,
  concurrentRequests: 2,
}

export class ManagedAiSecurity {
  constructor(
    private readonly repository: ManagedSecurityRepository,
    private readonly guestIpHashKey: string,
    private readonly policy: ManagedSecurityPolicy = defaultPolicy,
    private readonly now: () => Date = () => new Date(),
  ) {
    if (guestIpHashKey.length < 32) throw new Error('Guest IP hash key must contain at least 32 characters')
    for (const [key, value] of Object.entries(policy)) {
      if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${key} must be a positive integer`)
    }
  }

  async reserve(identity: ManagedAiIdentity, requestId: string, estimatedInputTokens: number) {
    if (!identity.id || !requestId || !Number.isSafeInteger(estimatedInputTokens) ||
      estimatedInputTokens < 1 || estimatedInputTokens > this.policy.maxInputTokens) {
      throw new Error('Invalid managed AI reservation')
    }
    if (identity.kind === 'guest' && !identity.guestIp) throw new Error('Guest requests require a trusted client address')

    let enabled: boolean
    try {
      enabled = await this.repository.isAiEnabled()
    } catch (error) {
      throw new ManagedControlUnavailableError('AI control state is unavailable; online inference is disabled', { cause: error })
    }
    if (!enabled) throw new ManagedAiDisabledError('AI provider is emergency-disabled')

    const now = this.now()
    const input: AtomicReservationInput = {
      reservationId: requestId,
      accountKey: `${identity.kind}:${identity.id}`,
      guestIpKey: identity.kind === 'guest'
        ? `ip:${createHmac('sha256', this.guestIpHashKey).update(identity.guestIp!).digest('hex')}`
        : undefined,
      day: now.toISOString().slice(0, 10),
      inputTokenReservation: this.policy.maxInputTokens,
      outputTokenReservation: this.policy.maxOutputTokens,
      leaseExpiresAt: now.getTime() + 30_000,
      policy: this.policy,
      requireAiEnabled: true,
    }
    try {
      return await this.repository.reserveAtomic(input)
    } catch (error) {
      if (error instanceof ManagedQuotaError || error instanceof ManagedConcurrencyError ||
        error instanceof ManagedAiDisabledError || error instanceof ManagedControlUnavailableError) throw error
      throw new ManagedControlUnavailableError('Atomic AI quota reservation failed; online inference is disabled', { cause: error })
    }
  }

  async settle(reservation: AtomicReservation, actualInputTokens?: number, actualOutputTokens?: number) {
    const actualTokens = actualInputTokens === undefined || actualOutputTokens === undefined
      ? reservation.reservedTokens
      : actualInputTokens + actualOutputTokens
    if (!Number.isSafeInteger(actualTokens) || actualTokens < 0 || actualTokens > reservation.reservedTokens) {
      throw new Error('Provider token usage exceeds the reserved budget')
    }
    try {
      await this.repository.settleAtomic({
        reservation,
        actualTokens,
        day: reservation.day,
      })
    } catch (error) {
      throw new ManagedControlUnavailableError('Unable to reconcile AI usage; further online inference is disabled', { cause: error })
    }
  }

  async usage(identity: ManagedAiIdentity) {
    const now = this.now()
    const day = now.toISOString().slice(0, 10)
    try {
      const usage = await this.repository.getUsage(`${identity.kind}:${identity.id}`, day)
      const resetAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString()
      return { ...usage, resetAt }
    } catch (error) {
      throw new ManagedControlUnavailableError('Persistent usage state is unavailable', { cause: error })
    }
  }
}
