import { afterEach, describe, expect, it, vi } from 'vitest'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { managedRequest } from './awsManaged'

async function call(url: string, method: string, body: unknown, headers: IncomingMessage['headers'] = {}) {
  const send = vi.fn()
  const req = { url, method, headers } as IncomingMessage
  const res = {} as ServerResponse
  const handled = await managedRequest(req, res, send, async () => body)
  return { handled, send }
}
afterEach(() => vi.unstubAllEnvs())
describe('managed route fail-closed boundaries (no AWS calls)', () => {
  it('blocks online AI before constructing an AWS client when disabled', async () => {
    vi.stubEnv('MEDEX_AI_ENABLED','false')
    const r=await call('/api/ai','POST',{prompt:'hello',mode:'online'})
    expect(r.handled).toBe(true)
    expect(r.send.mock.calls[0][1]).toBe(503)
  })
  it('preserves deterministic tools even if AI and managed services are disabled', async () => {
    vi.stubEnv('MEDEX_AI_ENABLED','false')
    const r=await call('/api/ai','POST',{prompt:'Calculate current and power for 230 V and 46 ohms',mode:'offline',math:{type:'electrical',voltageV:230,resistanceOhm:46}})
    expect(r.send.mock.calls[0][1]).toBe(200)
    expect(r.send.mock.calls[0][2]).toMatchObject({mode:'offline',provider:'offline-rules'})
  })
  it('rejects cross-origin account operations before AWS access', async () => {
    const r=await call('/api/auth/register','POST',{}, {origin:'https://example.invalid','sec-fetch-site':'cross-site'})
    expect(r.send.mock.calls[0][1]).toBe(403)
  })
  it('reports managed security unavailable rather than falling back to local passwords', async () => {
    vi.stubEnv('MEDEX_COGNITO_POOL_ID','')
    vi.stubEnv('MEDEX_SECURITY_TABLE','')
    const r=await call('/api/auth/login','POST',{email:'test@example.invalid',password:'test'})
    expect(r.send.mock.calls[0][1]).toBe(503)
  })
})
