import "dotenv/config";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mintTestChildApiKey } from "./child-keys/mint-test-key.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const baseUrl = (process.env.PROXY_BASE_URL ?? "http://localhost:8080").replace(
  /\/$/,
  "",
);
const modelsEndpoint = `${baseUrl}/anthropic/v1/models`;
const messagesEndpoint = `${baseUrl}/anthropic/v1/messages`;
const payloadPath = join(
  __dirname,
  "fixtures",
  "sample-anthropic-payload.json",
);

type MessagesPayload = {
  model: string;
  messages: unknown[];
  max_tokens: number;
  stream?: boolean;
};

type ModelsListResponse = {
  data?: unknown;
};

export function getLiveTestSkipReason(): string | undefined {
  if (process.env.LIVE_PROXY_TEST === "1") {
    return undefined;
  }

  return "Set LIVE_PROXY_TEST=1 to run live proxy tests against the local gateway";
}

/** Child API key for live proxy auth (`CHILD_API_KEY` or minted with JWT_SIGNING_SECRET). */
export async function getLiveChildApiKey(): Promise<string> {
  if (process.env.CHILD_API_KEY?.trim()) {
    return process.env.CHILD_API_KEY.trim();
  }

  if (!process.env.JWT_SIGNING_SECRET?.trim()) {
    throw new Error(
      "Live proxy tests require CHILD_API_KEY or JWT_SIGNING_SECRET to mint a test child key.",
    );
  }

  const issuedAt = Math.floor(Date.now() / 1000);
  return mintTestChildApiKey({
    key_id: "live-test-key",
    issued_at: issuedAt,
  });
}

/**
 * Model ids from `GET /anthropic/v1/models`.
 * `PROXY_TEST_PROVIDERS` still narrows the list to those provider prefixes.
 */
export async function listAnthropicModels(): Promise<string[]> {
  const childApiKey = await getLiveChildApiKey();
  const response = await fetch(modelsEndpoint, {
    method: "GET",
    headers: {
      authorization: `Bearer ${childApiKey}`,
    },
  });
  const rawText = await response.text();

  assert.ok(
    response.ok,
    `Expected success from GET /anthropic/v1/models, got ${response.status} ${response.statusText}: ${rawText}`,
  );

  let body: ModelsListResponse;
  try {
    body = JSON.parse(rawText) as ModelsListResponse;
  } catch {
    assert.fail(`Expected JSON from GET /anthropic/v1/models, got: ${rawText}`);
  }

  assert.ok(
    Array.isArray(body.data),
    `Expected data array from GET /anthropic/v1/models, got: ${rawText}`,
  );

  const modelIds = body.data
    .map((item) => {
      if (!item || typeof item !== "object" || !("id" in item)) {
        return "";
      }

      const id = (item as { id?: unknown }).id;
      return typeof id === "string" ? id.trim() : "";
    })
    .filter((id) => id !== "");

  const uniqueModelIds = [...new Set(modelIds)];
  const selected = filterByRequestedProviders(uniqueModelIds);

  assert.ok(
    selected.length > 0,
    "GET /anthropic/v1/models returned no models to test",
  );

  return selected;
}

function filterByRequestedProviders(modelIds: string[]): string[] {
  const requested = process.env.PROXY_TEST_PROVIDERS;
  if (!requested?.trim()) {
    return modelIds;
  }

  const selected = requested
    .split(",")
    .map((providerId) => providerId.trim())
    .filter(Boolean);

  if (selected.length === 0) {
    return modelIds;
  }

  const availableProviders = new Set(
    modelIds
      .map((modelId) => modelId.split("/")[0] ?? "")
      .filter((providerId) => providerId !== ""),
  );
  const unknown = selected.filter(
    (providerId) => !availableProviders.has(providerId),
  );

  assert.deepEqual(
    unknown,
    [],
    `Unknown provider ids in PROXY_TEST_PROVIDERS: ${unknown.join(", ")}. Available: ${[...availableProviders].join(", ")}`,
  );

  const selectedProviders = new Set(selected);
  return modelIds.filter((modelId) =>
    selectedProviders.has(modelId.split("/")[0] ?? ""),
  );
}

export async function loadPayloadTemplate(): Promise<
  Omit<MessagesPayload, "model">
> {
  const payloadRaw = await readFile(payloadPath, "utf8");
  const payload = JSON.parse(payloadRaw) as MessagesPayload;
  const { model: _sampleModel, ...payloadTemplate } = payload;
  return payloadTemplate;
}

function getAssistantText(body: unknown): string | null {
  if (
    !body ||
    typeof body !== "object" ||
    !("content" in body) ||
    !Array.isArray((body as { content: unknown[] }).content)
  ) {
    return null;
  }

  const content = (
    body as { content: Array<{ type?: unknown; text?: unknown }> }
  ).content;
  const textItem = content.find((item) => item?.type === "text");
  const text = textItem?.text;

  if (typeof text === "string" && text.trim() !== "") {
    return text;
  }

  return null;
}

async function readStreamBody(response: Response): Promise<{
  text: string;
  firstChunkMs?: number;
}> {
  if (!response.body) {
    return { text: "" };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const started = Date.now();
  let firstChunkMs: number | undefined;
  let text = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    if (!value) {
      continue;
    }

    if (firstChunkMs === undefined) {
      firstChunkMs = Date.now() - started;
    }

    text += decoder.decode(value, { stream: true });
  }

  text += decoder.decode();
  return { text, firstChunkMs };
}

export async function runJsonModelTest(
  model: string,
  payloadTemplate: Omit<MessagesPayload, "model">,
): Promise<{
  model: string;
  status: number;
  latencyMs: number;
}> {
  const payload: MessagesPayload = {
    ...payloadTemplate,
    model,
    stream: false,
  };
  const childApiKey = await getLiveChildApiKey();

  const started = Date.now();
  const response = await fetch(messagesEndpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${childApiKey}`,
    },
    body: JSON.stringify(payload),
  });
  const latencyMs = Date.now() - started;
  const rawText = await response.text();

  assert.ok(
    response.headers.get("content-type")?.includes("application/json"),
    `Expected JSON response for ${model}, got ${response.headers.get("content-type") ?? "(missing)"}`,
  );

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    assert.fail(`Expected JSON body for ${model}, got: ${rawText}`);
  }

  assert.ok(
    response.ok,
    [
      `Expected success for ${model}, got ${response.status} ${response.statusText}: ${rawText}`,
      `Check that provider API key env var is set correctly.`,
    ].join("\n"),
  );
  assert.ok(
    getAssistantText(body) !== null,
    `Expected assistant message content for ${model}, got: ${rawText}`,
  );

  return {
    model,
    status: response.status,
    latencyMs,
  };
}

export async function runStreamModelTest(
  model: string,
  payloadTemplate: Omit<MessagesPayload, "model">,
): Promise<{
  model: string;
  status: number;
  firstChunkMs?: number;
  totalDurationMs: number;
}> {
  const payload: MessagesPayload = {
    ...payloadTemplate,
    model,
    stream: true,
  };
  const childApiKey = await getLiveChildApiKey();

  const started = Date.now();
  const response = await fetch(messagesEndpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${childApiKey}`,
    },
    body: JSON.stringify(payload),
  });
  const { text, firstChunkMs } = await readStreamBody(response);
  const totalDurationMs = Date.now() - started;

  if (!response.ok) {
    assert.fail(
      [
        `Expected success for ${model}, got ${response.status} ${response.statusText}: ${text}`,
        `Check that provider API key env var is set correctly.`,
      ].join("\n"),
    );
  }

  assert.ok(
    response.headers.get("content-type")?.includes("text/event-stream"),
    `Expected event stream for ${model}, got ${response.headers.get("content-type") ?? "(missing)"}`,
  );
  assert.ok(text.trim() !== "", `Expected non-empty stream body for ${model}`);

  return {
    model,
    status: response.status,
    firstChunkMs,
    totalDurationMs,
  };
}
