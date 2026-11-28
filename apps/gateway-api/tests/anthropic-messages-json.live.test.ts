import test from "node:test";
import {
  getLiveTestSkipReason,
  listAnthropicModels,
  loadPayloadTemplate,
  runJsonModelTest,
} from "./anthropic-messages-live.js";

const skip = getLiveTestSkipReason();
const models = skip ? [] : await listAnthropicModels();

if (skip) {
  test("live proxy returns JSON messages", { skip }, () => {});
}

// Flat tests (no nested t.test) — Bun's node:test polyfill does not support nesting.
for (const model of models) {
  test(`live proxy returns JSON messages: ${model}`, async () => {
    const payloadTemplate = await loadPayloadTemplate();
    const result = await runJsonModelTest(model, payloadTemplate);
    console.log(
      `  model=${result.model} status=${result.status} latency=${result.latencyMs}ms`,
    );
  });
}
