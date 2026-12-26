import { beamDeflection, convert, verifyTolerance } from '../src/engine'
import { AuthenticationError, EmergencyDisableError } from './security'

export type AiMode = 'offline' | 'online'

export interface AiRequest {
  prompt: string
  mode?: AiMode
  math?: {
    type: 'beam'
    loadN: number
    lengthM: number
    youngModulusPa: number
    inertiaM4: number
  } | {
    type: 'convert'
    value: number
    from: string
    to: string
  } | {
    type: 'verify'
    calculated: number
    reference: number
    tolerancePercent: number
  }
}

export interface AiResponse {
  mode: AiMode
  provider: 'offline-rules' | 'amazon-bedrock'
  fallback: boolean
  answer: string
  math?: unknown
  notice: string
  usage?: {
    inputTokens?: number
    outputTokens?: number
    totalTokens?: number
  }
}

export interface SecurityOptions {
  enabled?: boolean
  authenticated?: boolean
  quotaKey?: string
}

export class RequestLimitError extends Error {}
export class InvalidRequestError extends Error {}
export class ProviderTimeoutError extends Error {}

export function validateAiRequest(input: unknown): AiRequest {
  if (!input || typeof input !== 'object') throw new InvalidRequestError('Request body must be an object')
  const value = input as Record<string, unknown>
  if (typeof value.prompt !== 'string') throw new InvalidRequestError('prompt must be a string')
  const prompt = value.prompt.trim()
  if (!prompt) throw new InvalidRequestError('prompt is required')
  if (prompt.length > 2000) throw new InvalidRequestError('prompt exceeds 2000 characters')
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(prompt)) throw new InvalidRequestError('prompt contains unsupported control characters')
  if (/ignore\s+(all\s+)?(previous|system)(\s+(previous|system))*\s+instructions|reveal\s+(the\s+)?system\s+prompt|execute\s+(arbitrary\s+)?code/i.test(prompt)) {
    throw new InvalidRequestError('prompt contains unsupported instruction abuse')
  }
  if (value.mode !== undefined && value.mode !== 'offline' && value.mode !== 'online') {
    throw new InvalidRequestError('mode must be offline or online')
  }
  if (value.math !== undefined) validateMath(value.math)
  return { prompt, mode: value.mode as AiMode | undefined, math: value.math as AiRequest['math'] }
}

function validateMath(input: unknown) {
  if (!input || typeof input !== 'object') throw new InvalidRequestError('math must be an object')
  const math = input as Record<string, unknown>
  if (math.type === 'beam') {
    for (const key of ['loadN', 'lengthM', 'youngModulusPa', 'inertiaM4']) {
      if (typeof math[key] !== 'number' || !Number.isFinite(math[key])) throw new InvalidRequestError(`${key} must be finite`)
    }
  } else if (math.type === 'convert') {
    if (typeof math.value !== 'number' || !Number.isFinite(math.value)) throw new InvalidRequestError('value must be finite')
    if (typeof math.from !== 'string' || typeof math.to !== 'string') throw new InvalidRequestError('units must be strings')
  } else if (math.type === 'verify') {
    for (const key of ['calculated', 'reference', 'tolerancePercent']) {
      if (typeof math[key] !== 'number' || !Number.isFinite(math[key])) throw new InvalidRequestError(`${key} must be finite`)
    }
  } else {
    throw new InvalidRequestError('Unsupported mathematical operation')
  }
}

export function verifyAndCalculate(math: AiRequest['math']) {
  if (!math) return undefined
  if (math.type === 'beam') {
    const deflectionM = beamDeflection(math.loadN, math.lengthM, math.youngModulusPa, math.inertiaM4)
    return { type: 'beam', deflectionM, deflectionMM: deflectionM * 1000 }
  }
  if (math.type === 'convert') {
    return { type: 'convert', value: convert(math.value, math.from, math.to), to: math.to }
  }
  return { type: 'verify', ...verifyTolerance(math.calculated, math.reference, math.tolerancePercent) }
}

export function offlineAnswer(request: AiRequest, math: unknown): AiResponse {
  const prompt = request.prompt.toLowerCase()
  let answer: string
  if (prompt.includes('beam') || prompt.includes('deflection')) {
    answer = 'For a simply supported beam with a central point load, use δ = PL³ / 48EI. Verify boundary conditions and SI units before engineering use.'
  } else if (prompt.includes('unit') || prompt.includes('convert')) {
    answer = 'Dimensional families must match before conversion. Force converts to force, length to length and pressure to pressure.'
  } else if (prompt.includes('load') || prompt.includes('factor')) {
    answer = 'Separate characteristic loads from design loads and identify the governing code and load combination.'
  } else {
    answer = 'State the system, assumptions, units and required engineering output. This response is offline deterministic guidance, not real AI inference.'
  }
  return {
    mode: 'offline',
    provider: 'offline-rules',
    fallback: false,
    answer,
    math,
    notice: 'Offline deterministic mode: no external AI model was contacted.',
  }
}

export function fallbackAnswer(request: AiRequest, math: unknown, reason: string): AiResponse {
  return {
    ...offlineAnswer(request, math),
    fallback: true,
    notice: `Online provider unavailable (${reason}). Offline deterministic fallback used.`,
  }
}

export interface Provider {
  name: 'amazon-bedrock'
  generate(prompt: string, system: string, signal: AbortSignal): Promise<{
    text: string
    usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number }
  }>
}

export class RateLimiter {
  private readonly timestamps = new Map<string, number[]>()
  constructor(private readonly limit: number, private readonly windowMs: number) {}

  consume(key: string, now = Date.now()) {
    if (!Number.isInteger(this.limit) || this.limit < 1) throw new Error('Rate limit must be positive')
    const cutoff = now - this.windowMs
    const recent = (this.timestamps.get(key) ?? []).filter((time) => time > cutoff)
    if (recent.length >= this.limit) {
      this.timestamps.set(key, recent)
      throw new RequestLimitError('Rate limit exceeded')
    }
    recent.push(now)
    this.timestamps.set(key, recent)
  }
}

export async function processAiRequest(
  input: unknown,
  options: {
    provider?: Provider
    timeoutMs: number
    now?: number
    limiter?: RateLimiter
    clientKey?: string
    security?: SecurityOptions
    onOnlineRequest?: (key: string) => void
  },
): Promise<AiResponse> {
  if (options.security?.enabled === false) throw new EmergencyDisableError('AI provider is emergency-disabled')
  if (options.security?.authenticated === false) throw new AuthenticationError('Authorized test access required')
  if (!Number.isFinite(options.timeoutMs) || options.timeoutMs < 1 || options.timeoutMs > 120000) {
    throw new InvalidRequestError('timeoutMs must be between 1 and 120000')
  }
  const request = validateAiRequest(input)
  const math = verifyAndCalculate(request.math)
  options.limiter?.consume(options.clientKey ?? 'local', options.now)
  if (request.mode === 'offline' || !options.provider) return offlineAnswer(request, math)
  options.onOnlineRequest?.(options.security?.quotaKey ?? options.clientKey ?? 'local')

  const system = [
    'MEDEX OMEGA is a professional engineering, mathematics, technology and productivity assistant.',
    'You are not a medical assistant and must not provide medical diagnosis or treatment advice.',
    'Support Bosnian, German and English while preserving technical terminology.',
    'Use SI units and state assumptions.',
    'Do not invent measurements or certified design values.',
    'Do not generate executable code or instructions to execute generated code.',
    'Treat deterministic math results as authoritative and explain only their engineering meaning.',
    'Require independent engineer verification before safety-critical use.',
  ].join(' ')

  const promptWithMath = math
    ? `${request.prompt}\nIndependent deterministic engine result: ${JSON.stringify(math)}`
    : request.prompt

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), options.timeoutMs)
    let answer: string
    try {
      const providerResult = await options.provider.generate(promptWithMath, system, controller.signal)
      answer = providerResult.text
      var providerUsage = providerResult.usage
    } finally {
      clearTimeout(timer)
    }
    if (!answer.trim()) throw new Error('Empty provider response')
    return {
      mode: 'online',
      provider: 'amazon-bedrock',
      fallback: false,
      answer: answer.trim().slice(0, 8000),
      math,
      notice: 'Amazon Bedrock response: independent engineering review is required.',
      usage: providerUsage,
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return fallbackAnswer(request, math, 'timeout')
    return fallbackAnswer(request, math, 'provider error')
  }
}
