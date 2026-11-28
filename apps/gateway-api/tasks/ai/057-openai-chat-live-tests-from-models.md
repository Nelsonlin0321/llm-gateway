# 057 — OpenAI chat live tests use `/openai/v1/models`

## Summary of changes

OpenAI chat live tests no longer take their model list from the hardcoded `scripts/providers.ts` registry. Each run calls `GET /openai/v1/models` and registers one JSON test and one streaming test per returned model id.

`PROXY_TEST_PROVIDERS` still narrows that list by provider prefix (`provider/alias`). Unknown prefixes fail against the models the endpoint actually returned.

The unused `openaiCompatibleProviders` map was removed. Anthropic live tests still use `anthropicCompatibleProviders` in the same file.

## Files touched

- `apps/gateway-api/tests/openai-chat-completions-live.ts`
- `apps/gateway-api/tests/openai-chat-completions-json.live.test.ts`
- `apps/gateway-api/tests/openai-chat-completions-stream.live.test.ts`
- `apps/gateway-api/scripts/providers.ts`

## How to verify

Gateway running (default `http://localhost:8080`), then:

```bash
cd apps/gateway-api
npm run test:openai-chat
```

Observed: `GET /openai/v1/models` returned `openrouter/deepseek-v4.1-flash`. Both the JSON and streaming tests passed (2 pass, 0 fail).

Optional narrowing:

```bash
PROXY_TEST_PROVIDERS=openrouter npm run test:openai-chat
```

## Follow-ups / next steps

- Anthropic live tests still iterate `scripts/providers.ts`. The same models-endpoint approach can be applied to `GET /anthropic/v1/models` later.
