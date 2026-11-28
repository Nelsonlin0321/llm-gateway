import assert from "node:assert/strict";
import test from "node:test";

import { rewriteResponseModel } from "../src/shared/rewrite-response-model.js";

test("rewriteResponseModel replaces JSON model", () => {
  const rewritten = rewriteResponseModel(
    JSON.stringify({
      id: "chatcmpl-1",
      model: "gpt-5.4-mini",
      choices: [],
    }),
    "db-openai/gateway-alias",
  );

  assert.deepEqual(JSON.parse(rewritten), {
    id: "chatcmpl-1",
    model: "db-openai/gateway-alias",
    choices: [],
  });
});

test("rewriteResponseModel leaves bodies without a model field unchanged", () => {
  const original = JSON.stringify({
    error: { type: "invalid_request_error", message: "bad request" },
  });
  assert.equal(
    rewriteResponseModel(original, "openai/gpt-5.4-mini"),
    original,
  );
});

test("rewriteResponseModel replaces model in SSE payloads", () => {
  const rewritten = rewriteResponseModel(
    'data: {"id":"chatcmpl-sse","model":"gpt-5.4-mini","choices":[]}\n\ndata: [DONE]\n\n',
    "db-openai/gateway-alias",
  );

  assert.equal(
    rewritten,
    'data: {"id":"chatcmpl-sse","model":"db-openai/gateway-alias","choices":[]}\n\ndata: [DONE]\n\n',
  );
});

test("rewriteResponseModel replaces nested Anthropic message.model", () => {
  const rewritten = rewriteResponseModel(
    'event: message_start\ndata: {"type":"message_start","message":{"id":"msg_1","model":"MiniMax-M3"}}\n\n',
    "minimax/MiniMax-M3",
  );

  assert.match(rewritten, /"model":"minimax\/MiniMax-M3"/);
  assert.match(rewritten, /event: message_start/);
});
