import test from "node:test";
import {
  getLiveTestSkipReason,
  listAnthropicModels,
  loadPayloadTemplate,
  runStreamModelTest,
} from "./anthropic-messages-live.js";

const skip = getLiveTestSkipReason();
const models = skip ? [] : await listAnthropicModels();

if (skip) {
  test("live proxy streams messages", { skip }, () => {});
}

// Flat tests (no nested t.test) — Bun's node:test polyfill does not support nesting.
for (const model of models) {
  test(`live proxy streams messages: ${model}`, async () => {
    const payloadTemplate = await loadPayloadTemplate();
    const result = await runStreamModelTest(model, payloadTemplate);
    const firstChunk =
      typeof result.firstChunkMs === "number"
        ? `${result.firstChunkMs}ms`
        : "no chunks";
    console.log(
      `  model=${result.model} status=${result.status} first-chunk=${firstChunk} total=${result.totalDurationMs}ms`,
    );
  });
}
