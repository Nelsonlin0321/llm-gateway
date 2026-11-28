import type { Context, MiddlewareHandler } from "hono";
import { proxy } from "hono/proxy";

import type { ChildKeyDbRecord } from "../child-keys/types.js";
import { buildUpstreamHeaders } from "../shared/upstream.js";
import {
  emitRequestLog,
  getOrCreateRequestId,
  instrumentUpstreamResponse,
  type EmitRequestLogInput,
  type EmitRequestLogResult,
  type InstrumentedResponseCapture,
  type RequestLogResponseCapture,
} from "../request-log/index.js";

export type UpstreamProxyContext = {
  // routing / request envelope (for request-log stream)
  gatewayPath: string;
  httpMethod: string;
  isStream: boolean;
  /** Original client JSON body, stringified (pre-rewrite). */
  requestPayloadJson: string;

  // downstream context
  providerId: string;
  provider: string;
  requestedModel: string;
  requestedModelAlias: string;
  apiFamily: string;
  metadataJson: string;

  // model pricing (USD per 1M tokens) for redis stream / cost attribution
  inputPrice: number;
  outputPrice: number;
  inputCachePrice: number;

  // upstream context
  upstreamModel: string;
  upstreamUrl: string;
  masterApiKey: string;
  upstreamBody: string;

  // child key context
  childKeyRecord: ChildKeyDbRecord;
};

export type UpstreamProxyVariables = {
  proxyContext: UpstreamProxyContext;
};

type ForwardUpstream = (input: string, init: RequestInit) => Promise<Response>;

export type EmitRequestLogFn = (
  input: EmitRequestLogInput,
) => Promise<EmitRequestLogResult>;

export type UpstreamProxyDependencies = {
  forwardUpstream?: ForwardUpstream;
  /** Injected for tests; defaults to best-effort Redis Stream emit. */
  emitRequestLog?: EmitRequestLogFn;
};

function upstreamTimeoutMs(): number {
  const parsed = Number(process.env.UPSTREAM_TIMEOUT_MS ?? 120_000);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 120_000;
}

const defaultForwardUpstream: ForwardUpstream = (input, init) =>
  proxy(input, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(upstreamTimeoutMs()),
  });

function toResponseCapture(
  requestId: string,
  startedAt: Date,
  capture: InstrumentedResponseCapture,
): RequestLogResponseCapture {
  return {
    requestId,
    startedAt,
    completedAt: capture.completedAt,
    durationMs: capture.durationMs,
    statusCode: capture.statusCode,
    responseMode: capture.responseMode,
    responseContentType: capture.responseContentType,
    responseHeaders: capture.responseHeaders,
    responsePayloadJson: capture.responsePayloadJson,
    responseStreamText: capture.responseStreamText,
    responseId: capture.responseId,
    errorType: capture.errorType,
    errorMessage: capture.errorMessage,
    firstTokenMs: capture.firstTokenMs,
    streamChunkCount: capture.streamChunkCount,
  };
}

function scheduleEmit(
  c: Context,
  emit: EmitRequestLogFn,
  input: EmitRequestLogInput,
): void {
  const task = emit(input).catch((error) => {
    console.error("[request-log] emitRequestLog rejected", error);
  });

  try {
    c.executionCtx.waitUntil(task);
  } catch {
    // Bun / unit tests have no Worker executionCtx.
  }
}

export async function handleUpstreamProxy(
  c: Context,
  deps: UpstreamProxyDependencies,
): Promise<Response> {
  const ctx = (c as unknown as { get: (key: string) => unknown }).get(
    "proxyContext",
  ) as UpstreamProxyContext | undefined;

  if (!ctx) {
    return c.json(
      {
        error: {
          message: "Missing proxy context.",
          type: "server_error",
        },
      },
      500,
    );
  }

  const startedAt = new Date();
  const startedAtMs = startedAt.getTime();
  const requestId = getOrCreateRequestId(
    (c as unknown as { get: (key: string) => unknown }).get("requestId") as
      | string
      | undefined,
  );
  // Ensure downstream handlers / clients can see the correlation id.
  c.header("x-request-id", requestId);

  const emit = deps.emitRequestLog ?? emitRequestLog;

  const emitWithResponse = (response: RequestLogResponseCapture) => {
    scheduleEmit(c, emit, {
      proxyContext: ctx,
      response,
    });
  };

  try {
    const upstream = await (deps.forwardUpstream ?? defaultForwardUpstream)(
      ctx.upstreamUrl,
      {
        method: c.req.method,
        body: ctx.upstreamBody,
        headers: buildUpstreamHeaders(c.req.raw, ctx.masterApiKey),
      },
    );
    return await instrumentUpstreamResponse(upstream, {
      isStream: ctx.isStream,
      startedAtMs,
      requestedModelAlias: ctx.requestedModelAlias,
      onComplete: (capture) => {
        emitWithResponse(toResponseCapture(requestId, startedAt, capture));
      },
    });
  } catch {
    const completedAt = new Date();
    const errorMessage = `Failed to reach provider "${ctx.provider}".`;
    emitWithResponse({
      requestId,
      startedAt,
      completedAt,
      durationMs: Math.max(0, completedAt.getTime() - startedAtMs),
      statusCode: 502,
      responseMode: "json",
      responseContentType: "application/json",
      responseHeaders: {
        "content-type": "application/json",
      },
      responsePayloadJson: JSON.stringify({
        error: {
          message: errorMessage,
          type: "server_error",
        },
      }),
      errorType: "server_error",
      errorMessage,
    });

    return c.json(
      {
        error: {
          message: errorMessage,
          type: "server_error",
        },
      },
      502,
    );
  }
}

// MiddlewareHandler  is equivalent to (c: Context) => Promise<Response>;

export function createUpstreamProxyHandler(
  deps: UpstreamProxyDependencies = {},
): MiddlewareHandler {
  return (c) => handleUpstreamProxy(c, deps);
}
