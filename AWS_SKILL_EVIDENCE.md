# AWS Skill and Release Evidence

## Current release - December 29, 2026

- AWS Amplify deployment: nkydp53dka
- Region: eu-north-1
- Amazon Bedrock: GPT-OSS 20B
- Managed security: enabled
- DynamoDB-backed sessions and quota reservations
- Amazon Cognito integration
- 126 automated tests passed across nine test files
- TypeScript validation passed
- Production build passed
- Public guest authentication verified
- Cross-origin protection verified
- Offline quota preservation verified

## Controlled live inference evidence

Test 1:
- Input tokens: 243
- Output tokens: 140
- Total tokens: 383
- Fallback: false

Test 2:
- Input tokens: 245
- Output tokens: 109
- Total tokens: 354
- Fallback: false

Combined measured usage: 737 tokens.

Both tests preceded the final UI-only deployment.
The final deployment returned bedrock-ready health.

## Runtime safeguards

- Guest daily quota: 3 requests, potentially shared
- Registered account daily quota: 10 requests
- Global daily quota: 100 requests
- Concurrent reservations: 2
- Output budget: 512 tokens
- Central emergency AI control
- Model-restricted IAM permissions

These are application safeguards, not a financial cap.

## Current limitations

Registered account workflows require further verification.
Full global quota exhaustion was not tested live.
Current AWS billing requires separate verification.
This document is not an independent security audit.

## Historical development evidence

The original records below describe earlier releases.
Their test counts, storage architecture, Git publication
status and cost observations must not be interpreted
as the current release status.

Skill usage statements are retained as development
records, not independent proof of tool execution.

---

# AWS Skill Evidence

## Installed skill usage

The implementation used the AWS Amplify, Amazon Bedrock, AWS Security, AWS IAM, AWS Auth and AWS Billing skill guidance.

Sanitized evidence:

- Amplify Gen 3 was selected for the web application.
- The first-party Bedrock integration was pinned to `openai.gpt-oss-20b-1:0` in `eu-north-1`.
- Amplify integration variables remained server-side.
- Runtime Bedrock permissions were limited to the pinned model resource.
- Authentication was implemented as an application-session layer with server-side password hashing and signed HttpOnly cookies.
- No access key or signing key was committed.
- Public deployment was not used for custom WAF, account upgrade or production activation.

## Live deployment evidence

Public preview:

https://preview-jtqv--medex-omega.amplify.app

Verified active deployment:

- Status: SUCCEEDED
- Region: eu-north-1
- Health: bedrock-ready
- Provider model: openai.gpt-oss-20b-1:0
- Unauthorized online requests: HTTP 401
- Guest live response: confirmed

## Cost evidence

Public AWS Bedrock eu-north-1 pricing:

- GPT-OSS 20B input: USD 0.00007 per 1K tokens
- GPT-OSS 20B output: USD 0.0003 per 1K tokens

The December cost query returned estimated unblended cost USD 0 for the queried period. This is not a guarantee of future cost.

## Remaining deployment limitation

The reference user, session and quota store is process-local JSON in `/tmp`. It is not a durable or distributed production store. Cognito or another managed identity provider plus a managed database/cache is required before unrestricted public production use.

## Phase 11 public release evidence

- Public workspace: `D:\MEDEX_OMEGA_AWS_PUBLIC`.
- GitHub repository confirmed public and empty: `Medomedex/MEDEX-OMEGA-AWS`.
- No commit or push was executed.
- MIT License approved for copyright owner Medomedex.
- Public source passed 78 tests, TypeScript validation and production build.
- Public source npm audit found 0 vulnerabilities.
- Public guest AI request returned a real Bedrock response with 179 input and 49 output tokens.
- Staged-source secret scan found no AWS credential, private key or cookie file.

## Phase 11 public release evidence

- Sanitized public workspace: `D:\MEDEX_OMEGA_AWS_PUBLIC`.
- GitHub repository confirmed public and empty: `Medomedex/MEDEX-OMEGA-AWS`.
- No commit or push was executed.
- MIT License prepared with copyright owner Medomedex.
- Public source passed 78 tests, TypeScript validation and production build.
- Public source npm audit found 0 vulnerabilities.
- Live guest AI response was verified.
- December Cost Explorer usage was estimated at USD 0.
- No AWS account identifier or private credential was added to public source.

## Phase 11.1 public Git publication evidence

- Publication approved by the repository owner.
- MIT License verified.
- Public workspace secret scan passed.
- Public source committed as `07f49fb555c7046029b4aada70beb680c86beebe`.
- Source pushed to the `main` branch of `Medomedex/MEDEX-OMEGA-AWS`.
- GitHub public repository metadata confirmed `isEmpty: false` and default branch `main`.
- A clean clone was tested: 78 tests passed, TypeScript and production build passed, npm audit found 0 vulnerabilities.
