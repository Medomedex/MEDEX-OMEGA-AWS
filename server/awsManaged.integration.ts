import { randomUUID } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, PutCommand, GetCommand, TransactWriteCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb'
import { countUpdate } from './managedPolicy'
import assert from 'node:assert/strict'

const table=process.env.MEDEX_INTEGRATION_TABLE
if (!table || table !== 'medex-omega-preview-security-v1' || process.env.MEDEX_INTEGRATION_APPROVED !== 'YES') throw new Error('Explicit integration table and approval required')
const ddb=DynamoDBDocumentClient.from(new DynamoDBClient({region:'eu-north-1',maxAttempts:2}))
const prefix=`integration#${randomUUID()}`
const keys=['account','global','lease0','lease1','control'].map(k=>`${prefix}#${k}`)
const [account,global,lease0,lease1,control]=keys
const expiry=Math.floor(Date.now()/1000)+3600
const get=async(pk:string)=>(await ddb.send(new GetCommand({TableName:table,Key:{pk},ConsistentRead:true}))).Item
const transact=async(slot:string,owner:string)=>ddb.send(new TransactWriteCommand({TransactItems:[
  {ConditionCheck:{TableName:table,Key:{pk:control},ConditionExpression:'enabled = :yes',ExpressionAttributeValues:{':yes':true}}},
  countUpdate(table,account,3,13824,4608,expiry),
  countUpdate(table,global,100,460800,4608,expiry),
  {Put:{TableName:table,Item:{pk:slot,owner,expiresAt:expiry},ConditionExpression:'attribute_not_exists(pk)'}}
]}))
const release=async(pk:string,owner:string)=>ddb.send(new DeleteCommand({TableName:table,Key:{pk},ConditionExpression:'#owner = :owner',ExpressionAttributeNames:{'#owner':'owner'},ExpressionAttributeValues:{':owner':owner}}))
async function denied(op:()=>Promise<unknown>) { await assert.rejects(op,(e:unknown)=>e instanceof Error && e.name==='TransactionCanceledException') }
try {
  await ddb.send(new PutCommand({TableName:table,Item:{pk:control,enabled:false,expiresAt:expiry},ConditionExpression:'attribute_not_exists(pk)'}))
  await denied(()=>transact(lease0,'a'))
  assert.equal(await get(account),undefined)
  await ddb.send(new PutCommand({TableName:table,Item:{pk:control,enabled:true,expiresAt:expiry}}))
  const race=await Promise.allSettled([transact(lease0,'a'),transact(lease0,'racer')])
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
  const winner=race[0].status==='fulfilled'?'a':'racer'
  await transact(lease1,'b')
  await denied(()=>transact(lease0,'c'))
  assert.equal((await get(account))?.requests,2)
  assert.equal((await get(global))?.reservedTokens,9216)
  await release(lease0,winner)
  await transact(lease0,'c')
  await release(lease0,'c')
  await denied(()=>transact(lease0,'d'))
  assert.equal((await get(account))?.requests,3)
  assert.equal((await get(global))?.requests,3)
  assert.equal((await get(global))?.reservedTokens,13824)
  // The actual DynamoDB transaction has rejected writes atomically; nothing is mocked.
  console.log('REAL DYNAMODB: emergency gate, two occupied slots, account quota, atomic rollback, token reservation PASS')
} finally {
  for(const pk of keys) await ddb.send(new DeleteCommand({TableName:table,Key:{pk}}))
}
console.log('INTEGRATION FIXTURES CLEANED; LIVE BEDROCK CALLS: 0')
