# MEDEX OMEGA Architecture

## Application

- React 19 and TypeScript single-page application
- Vite build
- Local deterministic engineering functions
- Scientific calculator parser
- Session registration, login, logout and guest access
- Mobile-responsive navigation

## Server

- Node.js HTTP API gateway
- Request size, prompt length and control-character validation
- Bearer test access fallback
- Signed session cookies
- Process-local JSON reference auth and quota storage
- Rate, concurrency and emergency-disable controls
- Amazon Bedrock provider adapter

## AWS

- AWS Amplify Gen 3 preview hosting
- Pinned Bedrock foundation model
- Scoped runtime IAM session policy
- Server-side environment variables
- HTTPS edge delivery
- Managed Amplify firewall

## Offline behavior

The dashboard, calculator, unit conversion, quadratic, beam deflection and tolerance verification modules work without a live provider.
