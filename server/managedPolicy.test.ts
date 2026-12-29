import { describe, expect, it } from 'vitest'
import { LIMITS, countUpdate, guestBucket, inputWithinBudget, managedMode, reservationKeys } from './managedPolicy'

describe('managed policy boundaries', () => {
  it('reserves the full daily input and output budget for at most 100 requests', () => {
    expect(LIMITS.global * (LIMITS.input + LIMITS.output)).toBe(LIMITS.tokens)
    expect(LIMITS).toMatchObject({guest:3,user:10,global:100,leases:2,input:4096,output:512})
  })
  it('ignores client-supplied forwarding headers by default', () => {
    const a=guestBucket({headers:{'x-forwarded-for':'192.0.2.1'}},'test-key')
    const b=guestBucket({headers:{'x-forwarded-for':'192.0.2.2'}},'test-key')
    expect(a).toBe(b)
    expect(a).not.toContain('192.0.2.')
  })
  it('uses the same guest quota when guest identity is recreated', () => {
    expect(reservationKeys('guest','guest-a','bucket','2026-12-27')).toEqual(reservationKeys('guest','guest-b','bucket','2026-12-27'))
  })
  it('accepts a single verified IP only when an operator explicitly configures the header', () => {
    const a=guestBucket({headers:{'x-verified-ip':'192.0.2.1'}},'test-key','x-verified-ip')
    const b=guestBucket({headers:{'x-verified-ip':'192.0.2.2'}},'test-key','x-verified-ip')
    expect(a).not.toBe(b)
    expect(guestBucket({headers:{'x-verified-ip':'192.0.2.1, 192.0.2.2'}},'test-key','x-verified-ip')).toBe(guestBucket({headers:{}},'test-key'))
  })
  it('isolates user counters and resets the UTC key at midnight', () => {
    const a=reservationKeys('user','user-a','bucket','2026-12-27')
    expect(a.account).not.toBe(reservationKeys('user','user-b','bucket','2026-12-27').account)
    expect(a.global).not.toBe(reservationKeys('user','user-a','bucket','2026-12-28').global)
  })
  it('constructs conditional quota and token checks in one write', () => {
    const item=countUpdate('test-table','test-key',3,13824,4608,123).Update
    expect(item.ConditionExpression).toContain('#n < :max')
    expect(item.ConditionExpression).toContain('#t <= :remaining')
    expect(item.ExpressionAttributeValues).toMatchObject({':max':3,':remaining':9216,':tokens':4608})
  })
  it('rejects large multilingual prompts and accepts a short engineering prompt', () => {
    expect(inputWithinBudget('Calculate 230 V / 46 ohms','Engineering assistant')).toBe(true)
    expect(inputWithinBudget('€'.repeat(1500),'Engineering assistant')).toBe(false)
    expect(inputWithinBudget('small','x'.repeat(4000))).toBe(false)
  })
  it('enforces managed mode in cloud/production, with no silent local fallback', () => {
    expect(managedMode({MEDEX_MANAGED_SECURITY:'true'})).toBe(true)
    expect(managedMode({AMPLIFY_DEPLOYMENT_ID:'test'})).toBe(true)
    expect(managedMode({NODE_ENV:'production'})).toBe(true)
    expect(managedMode({NODE_ENV:'development'})).toBe(false)
  })
})
