import test from "node:test";
import {
  getLiveTestSkipReason,
  listOpenAiModels,
  loadPayloadTemplate,
  runStreamModelTest,
} from "./openai-chat-completions-live.js";

const skip = getLiveTestSkipReason();
const models = skip ? [] : await listOpenAiModels();

if (skip) {
  test("live proxy streams chat completions", { skip }, () => {});
}

// Flat tests (no nested t.test) — Bun's node:test polyfill does not support nesting.
for (const model of models) {
  test(`live proxy streams chat completions: ${model}`, async () => {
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
