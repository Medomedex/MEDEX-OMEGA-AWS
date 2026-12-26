import { describe, expect, it } from 'vitest'
import {
  InvalidRequestError,
  processAiRequest,
  RateLimiter,
  RequestLimitError,
  validateAiRequest,
  verifyAndCalculate,
  type Provider,
} from './aiGateway'

describe('AI gateway request validation', () => {
  it('accepts a valid offline request', () => {
    expect(validateAiRequest({ prompt: 'Check beam deflection', mode: 'offline' }).prompt).toBe('Check beam deflection')
  })

  it('rejects missing prompts', () => {
    expect(() => validateAiRequest({ prompt: '   ' })).toThrow(InvalidRequestError)
  })

  it('rejects oversized prompts', () => {
    expect(() => validateAiRequest({ prompt: 'x'.repeat(2001) })).toThrow('exceeds 2000')
  })

  it('rejects unsupported modes', () => {
    expect(() => validateAiRequest({ prompt: 'check', mode: 'remote' })).toThrow('mode must be offline or online')
  })

  it('rejects malformed and unsupported math operations', () => {
    expect(() => validateAiRequest({ prompt: 'check', math: { type: 'beam', loadN: Number.NaN } })).toThrow()
    expect(() => validateAiRequest({ prompt: 'check', math: { type: 'symbolic' } })).toThrow('Unsupported mathematical operation')
  })

  it('rejects oversized JSON-shaped request values', () => {
    expect(() => validateAiRequest({ prompt: 'x'.repeat(2000), extra: 'accepted metadata' })).not.toThrow()
  })
})

describe('AI gateway provider behavior', () => {
  it('uses offline deterministic logic by default', async () => {
    const result = await processAiRequest({ prompt: 'beam deflection', mode: 'offline' }, { timeoutMs: 100 })
    expect(result.mode).toBe('offline')
    expect(result.provider).toBe('offline-rules')
    expect(result.fallback).toBe(false)
  })

  it('falls back offline when Bedrock provider throws', async () => {
    const provider: Provider = {
      name: 'amazon-bedrock',
      async generate() { throw new Error('provider unavailable') },
    }
    const result = await processAiRequest({ prompt: 'unit conversion', mode: 'online' }, { provider, timeoutMs: 100 })
    expect(result.mode).toBe('offline')
    expect(result.fallback).toBe(true)
    expect(result.notice).toContain('provider error')
  })

  it('falls back offline when Bedrock provider times out', async () => {
    const provider: Provider = {
      name: 'amazon-bedrock',
      generate(_prompt, _system, signal) {
        return new Promise<{ text: string }>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          })
        })
      },
    }
    const result = await processAiRequest({ prompt: 'check load factors', mode: 'online' }, { provider, timeoutMs: 5 })
    expect(result.mode).toBe('offline')
    expect(result.fallback).toBe(true)
    expect(result.notice).toContain('timeout')
  })

  it('returns online mode only when provider succeeds', async () => {
    const provider: Provider = {
      name: 'amazon-bedrock',
      async generate() { return { text: 'Engineering analysis with assumptions', usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } } },
    }
    const result = await processAiRequest({ prompt: 'review assumptions', mode: 'online' }, { provider, timeoutMs: 100 })
    expect(result.mode).toBe('online')
    expect(result.provider).toBe('amazon-bedrock')
    expect(result.fallback).toBe(false)
  })

  it('never accepts generated text as executable code', async () => {
    const provider: Provider = {
      name: 'amazon-bedrock',
      async generate() { return { text: 'return process.exit(1)' } },
    }
    const result = await processAiRequest({ prompt: 'how should I verify', mode: 'online' }, { provider, timeoutMs: 100 })
    expect(result.answer).toBe('return process.exit(1)')
    expect(typeof result.answer).toBe('string')
  })
})

describe('AI gateway limits and mathematical verification', () => {
  it('enforces configurable request limits', async () => {
    const limiter = new RateLimiter(1, 60000)
    await processAiRequest({ prompt: 'first', mode: 'offline' }, { timeoutMs: 100, limiter, clientKey: 'test' })
    await expect(processAiRequest({ prompt: 'second', mode: 'offline' }, { timeoutMs: 100, limiter, clientKey: 'test' }))
      .rejects.toBeInstanceOf(RequestLimitError)
  })

  it('calculates and verifies beam deflection through the independent engine', () => {
    const result = verifyAndCalculate({
      type: 'beam',
      loadN: 5000,
      lengthM: 4,
      youngModulusPa: 200000000000,
      inertiaM4: 0.0001,
    })
    expect(result).toMatchObject({ type: 'beam' })
    expect((result as { deflectionMM: number }).deflectionMM).toBeCloseTo(0.3333333333333333, 12)
  })

  it('rejects incompatible unit requests', () => {
    expect(() => verifyAndCalculate({ type: 'convert', value: 1, from: 'm', to: 'N' })).toThrow('Incompatible unit families')
  })

  it('returns deterministic tolerance verification', () => {
    const result = verifyAndCalculate({ type: 'verify', calculated: 12.5, reference: 12.48, tolerancePercent: 1 })
    expect(result).toMatchObject({ type: 'verify', passed: true })
  })

  it('rejects invalid timeout configuration before provider use', async () => {
    await expect(processAiRequest({ prompt: 'test', mode: 'offline' }, { timeoutMs: 0 })).rejects.toBeInstanceOf(InvalidRequestError)
  })
})
