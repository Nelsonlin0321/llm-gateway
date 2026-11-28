# 056 — Simplify response `model` rewrite

## Summary of changes

The first rewrite implementation parsed SSE line-by-line, buffered split chunks, and special-cased nested `message.model`. That was more machinery than the requirement needed.

It is now one regex replace of `"model":"..."` with the requested `provider/alias`, used for both JSON and SSE.

## Files touched

- `apps/gateway-api/src/shared/rewrite-response-model.ts`
- `apps/gateway-api/src/request-log/instrument-response.ts`
- `apps/gateway-api/tests/rewrite-response-model.test.ts`

## How to verify

```bash
cd apps/gateway-api
node --import tsx --test tests/rewrite-response-model.test.ts tests/request-log.test.ts tests/proxy-openai.test.ts tests/proxy-anthropic.test.ts
./node_modules/.bin/tsc --noEmit
```

## Follow-ups / next steps

- None.
