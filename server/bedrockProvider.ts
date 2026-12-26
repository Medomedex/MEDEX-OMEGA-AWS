import { createAmazonBedrock } from '@ai-sdk/amazon-bedrock'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'
import { generateText } from 'ai'
import type { Provider } from './aiGateway'

export function createBedrockProviderFromEnv(env: NodeJS.ProcessEnv = process.env): Provider | undefined {
  if (env.MEDEX_AI_PROVIDER !== 'bedrock') return undefined
  const region = env.BEDROCK_REGION
  const modelId = env.BEDROCK_MODEL_ID ?? env.AI_MODEL_ID
  if (!region || !modelId) return undefined
  if (region !== 'eu-north-1') return undefined
  if (modelId !== 'openai.gpt-oss-20b-1:0') return undefined

  const bedrock = createAmazonBedrock({
    region,
    credentialProvider: fromNodeProviderChain(),
  })
  const model = bedrock(modelId)

  return {
    name: 'amazon-bedrock',
    async generate(prompt, system, signal) {
      const result = await generateText({
        model,
        prompt,
        instructions: system,
        maxOutputTokens: 512,
        temperature: 0,
        abortSignal: signal,
      })
      return {
        text: result.text,
        usage: result.usage,
      }
    },
  }
}
