# 055 — Rewrite response `model` to requested alias

## Summary of changes

Client responses now return the requested `provider/alias` in `model`, instead of the upstream model id.

- JSON bodies: replace top-level string `model` with `requestedModelAlias` (`${parsed.providerName}/${parsed.model}`).
- SSE bodies: replace `model` on each `data:` JSON payload, including Anthropic `message.model` on `message_start`.
- `content-length` is dropped when the body is rewritten so the length stays valid.
- Request-log capture stores the rewritten client-facing body.

## Files touched

- `apps/gateway-api/src/shared/rewrite-response-model.ts`
- `apps/gateway-api/src/request-log/instrument-response.ts`
- `apps/gateway-api/src/proxy/upstream-proxy.ts`
- `apps/gateway-api/tests/rewrite-response-model.test.ts`
- `apps/gateway-api/tests/request-log.test.ts`
- `apps/gateway-api/tests/proxy-openai.test.ts`
- `apps/gateway-api/tests/proxy-anthropic.test.ts`
- `apps/gateway-api/README.md`

## How to verify

```bash
cd apps/gateway-api
bun test tests/rewrite-response-model.test.ts tests/request-log.test.ts tests/proxy-openai.test.ts tests/proxy-anthropic.test.ts
bunx tsc --noEmit -p tests/tsconfig.json
```

## Follow-ups / next steps

- None.
