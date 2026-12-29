# MEDEX OMEGA AI Engineering Workspace

An engineering productivity workspace built with AWS Amplify
and Amazon Bedrock.

## Live application

https://preview-jtqv--medex-omega.amplify.app/

## Competition

AWS Amplify Your Ideas

Category: Workplace Efficiency

## Features

- Engineering AI Assistant
- Math Engine
- Engineering Calculator
- Unit Validator
- Result Verification
- Technical Troubleshooting
- Technical Reports
- Project Workspace
- Engineering Dashboard
- AWS Runtime Status

Dashboard statistics and example projects are illustrative
demonstration data, not measured production results.

## Technology

- React, TypeScript and Vite
- Node.js API gateway
- AWS Amplify Gen 3
- Amazon Bedrock GPT-OSS 20B
- Amazon DynamoDB
- Amazon Cognito integration
- Vitest and Testing Library

## Run locally

Requires a compatible Node.js and npm installation.

    npm ci
    npm run dev

Offline engineering tools do not require AWS credentials.

## Validation

    npm test
    npm run lint
    npm run build

December 29, 2026:
126 automated tests across nine test files passed.

Real DynamoDB integration tests and two controlled
Amazon Bedrock inference tests completed successfully.

See RELEASE_VALIDATION.md for verified results
and remaining limitations.

## Managed architecture

The managed preview uses DynamoDB-backed sessions,
atomic quota reservations and a central AI control record.

Amazon Cognito provides managed account integration.

Cloud deployment requires independently provisioned AWS
resources and server-side configuration.

Never commit credentials, session tokens or private
configuration.

## AI safeguards

- Guest daily quota: 3 requests
- Guest quota may be shared
- Registered account daily quota: 10 requests
- Global daily quota: 100 requests
- Maximum concurrent reservations: 2
- Conservative input budget: 4096 tokens
- Maximum output: 512 tokens
- Central emergency inference control
- Offline deterministic engineering tools

Application safeguards are not a guaranteed financial cap.

AI engineering explanations require independent review.

## AWS Skill evidence

See AWS_SKILL_EVIDENCE.md for development history
and Amplify skill usage evidence.

Historical reports describe earlier development versions.
RELEASE_VALIDATION.md documents the latest verified release.

## License

MIT License.