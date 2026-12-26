# MEDEX OMEGA Submission

## Live application

https://preview-jtqv--medex-omega.amplify.app

## What it demonstrates

MEDEX OMEGA separates deterministic engineering calculations from live Bedrock inference. It provides ten engineering workspace modules, scientific calculation, unit validation, result verification, authentication and a limited guest flow.

## AWS integration

- AWS Amplify Gen 3 preview hosting
- Amazon Bedrock GPT-OSS 20B
- eu-north-1
- Pinned official Bedrock integration
- Server-side credentials
- Scoped runtime IAM permissions
- HttpOnly session cookies

## Security and cost controls

- No public bearer credential
- Daily usage limits
- Concurrency limit
- Request/response limits
- Provider timeout
- Emergency live-AI disable
- Offline fallback

## Verification

- 78 automated tests
- TypeScript validation
- Production build
- npm audit
- Live health endpoint
- Guest live AI response verification
- Unauthorized live AI rejection

## Production blockers

The reference implementation stores users, sessions and quotas in process-local JSON. Production requires a managed identity provider and managed database or cache.
