# MEDEX OMEGA Requirements

## Functional

1. Provide ten engineering workspace modules.
2. Provide deterministic quadratic, beam, unit and tolerance calculations.
3. Provide a scientific calculator with memory and history.
4. Support registration, login, logout and guest access.
5. Use live Amazon Bedrock inference only for authenticated sessions or an explicitly authorized test process.
6. Preserve offline functionality when Bedrock is unavailable.
7. Expose remaining AI usage to authenticated users.
8. Support Bosnian, German and English conversation.

## Security

- Keep AWS credentials server-side.
- Use HTTPS.
- Use session cookies for normal application access.
- Reject malformed and oversized requests.
- Enforce quota, rate and concurrency limits.
- Provide an emergency AI disable switch.
- Never execute AI-generated code.

## Public release

- No AWS secrets or private account identifiers.
- No private signing keys.
- No production deployment assumption.
