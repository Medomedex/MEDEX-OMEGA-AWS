# MEDEX OMEGA

MEDEX OMEGA is a professional engineering, mathematics, technology and productivity workspace with deterministic local tools and optional Amazon Bedrock inference.

Live preview:

https://preview-jtqv--medex-omega.amplify.app

## Features

- Engineering AI Assistant
- Mathematical Engine
- Scientific Engineering Calculator
- Unit Validator
- Independent Result Verification
- Technical Troubleshooting
- Technical Report Generator
- Project Management
- Engineering Dashboard
- AWS Amplify integration
- Session registration, login, logout and guest access
- Multilingual chat interface

## Technology

- React and TypeScript
- Vite
- Node.js API gateway
- Amazon Bedrock GPT-OSS 20B
- AWS Amplify Gen 3
- Vitest and Testing Library
- Capacitor-compatible web architecture

## Run locally

```powershell
npm.cmd install
npm.cmd run dev
```

Offline calculator and engineering tools do not require AWS credentials. For deployed Bedrock inference, configure server-only variables described below.

## Validation

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
npm.cmd audit
```

The public release is tested with 78 automated tests.

## AWS configuration

The application uses Amplify Gen 3. Add only server-side environment variables:

```text
MEDEX_AI_PROVIDER=bedrock
MEDEX_AI_ENABLED=true
MEDEX_AI_DAILY_QUOTA=10
MEDEX_AI_CONCURRENT_LIMIT=2
MEDEX_AI_TIMEOUT_MS=15000
BEDROCK_REGION=eu-north-1
BEDROCK_MODEL_ID=openai.gpt-oss-20b-1:0
```

Do not add `MEDEX_AUTH_SECRET`, `MEDEX_AI_TEST_TOKEN`, AWS credentials or `NEXT_PUBLIC_*`/`VITE_*` copies of server secrets.

The `MEDEX_AI_TEST_TOKEN` is for an authorized test process only. Normal application users use server-side sessions and guest sessions.

## Persistent account and quota limitation

The current reference implementation stores users, sessions and quotas in process-local JSON files. This preserves behavior for preview testing but is not durable across instance replacement or scale-out.

Production use requires Cognito or another managed identity provider plus a managed database or cache for users, sessions and quotas.

## Security

- Server-side Bedrock credentials
- HttpOnly session cookies
- Secure cookies in deployed environments
- PBKDF2 password hashing
- Daily quota and concurrency limits
- 15-second provider timeout
- 512 maximum provider output tokens
- 16 KiB request body limit
- 2,000-character prompt limit
- Emergency live-AI disable switch
- Offline fallback
- No AI-generated code execution

## License

MIT License. Copyright (c) 2026 Medomedex.

## AWS and Android limitations

The AWS preview deployment was live during development. This repository does not include AWS credentials, private account identifiers, signing keys or Android signing keystores.

An Android workspace is not included in this public repository. Production Android use requires a separate signed app build and Play Console configuration.
