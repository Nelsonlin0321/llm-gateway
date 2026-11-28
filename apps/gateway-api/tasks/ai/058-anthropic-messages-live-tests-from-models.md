# 058 — Anthropic messages live tests use `/anthropic/v1/models`

## Summary of changes

Anthropic messages live tests no longer take their model list from `scripts/providers.ts`. Each run calls `GET /anthropic/v1/models` and registers one JSON test and one streaming test per returned model id.

`PROXY_TEST_PROVIDERS` still narrows that list by provider prefix. Unknown prefixes fail against the models the endpoint actually returned.

`scripts/providers.ts` had no remaining importers after this change, so the file was removed.

## Files touched

- `apps/gateway-api/tests/anthropic-messages-live.ts`
- `apps/gateway-api/tests/anthropic-messages-json.live.test.ts`
- `apps/gateway-api/tests/anthropic-messages-stream.live.test.ts`
- `apps/gateway-api/scripts/providers.ts` (removed)

## How to verify

Gateway running (default `http://localhost:8080`), then:

```bash
cd apps/gateway-api
npm run test:anthropic-messages
```

Observed on 2026-11-28: `GET /anthropic/v1/models` returned `{"object":"list","data":[]}`. The command exited 1 before any `/anthropic/v1/messages` request. The child key’s organization has OpenAI providers only, and the only registered model is `openrouter/deepseek-v4.1-flash`.

## Follow-ups / next steps

- Register at least one active Anthropic-compatible provider and model for this organization, then re-run `npm run test:anthropic-messages`.
