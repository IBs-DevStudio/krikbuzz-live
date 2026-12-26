const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "openrouter/free";
const MAX_ATTEMPTS_CAP = 3;
const BASE_BACKOFF_MS = 300;
const MAX_BACKOFF_MS = 2000;

export type OpenRouterMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type OpenRouterResponseFormat =
  | { type: "json_object" }
  | {
      type: "json_schema";
      json_schema: {
        name: string;
        strict: boolean;
        schema: Record<string, unknown>;
      };
    };

export type OpenRouterRequestOptions = {
  tag: string;
  model?: string;
  systemPrompt: string;
  userContent: string;
  maxTokens?: number;
  temperature?: number;
  responseFormat?:
    | OpenRouterResponseFormat
    | ((attempt: number) => OpenRouterResponseFormat | undefined);
  validateContent?: (content: string) => boolean;
  maxAttempts?: number;
  timeoutMs?: number;
  totalBudgetMs?: number;
  maxRetryAfterMs?: number;
};

export type OpenRouterResult =
  | {
      ok: true;
      content: string;
      model: string;
      attempts: number;
    }
  | {
      ok: false;
      reason:
        | "config"
        | "auth"
        | "rate_limited"
        | "refused"
        | "provider_error"
        | "invalid_response"
        | "timeout"
        | "network";
      status?: number;
      retryAfterSeconds?: number;
      model: string;
      attempts: number;
    };

export function isAllowedFreeModel(model: string): boolean {
  return model === "openrouter/free" || model.endsWith(":free");
}

export function resolveOpenRouterModel(preferred?: string): string {
  const trimmed = preferred?.trim();
  return trimmed || DEFAULT_MODEL;
}

export function parseRetryAfterMs(header: string | null): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (!trimmed) return undefined;

  if (/^\d+$/.test(trimmed)) {
    return Math.max(0, Number(trimmed) * 1000);
  }

  const timestamp = Date.parse(trimmed);
  if (!Number.isNaN(timestamp)) {
    return Math.max(0, timestamp - Date.now());
  }

  return undefined;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function isFormatFallbackStatus(status: number): boolean {
  return status === 400 || status === 404 || status === 422;
}

export async function requestOpenRouter(
  options: OpenRouterRequestOptions
): Promise<OpenRouterResult> {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  const model = resolveOpenRouterModel(
    options.model ?? process.env.OPENROUTER_MODEL
  );

  if (!key || !isAllowedFreeModel(model)) {
    console.error("[openrouter] Missing API key or non-free model rejected", {
      tag: options.tag,
      model,
    });
    return { ok: false, reason: "config", model, attempts: 0 };
  }

  const maxAttempts = Math.min(
    MAX_ATTEMPTS_CAP,
    Math.max(1, options.maxAttempts ?? MAX_ATTEMPTS_CAP)
  );
  const timeoutMs = Math.max(1000, options.timeoutMs ?? 8000);
  const totalBudgetMs = options.totalBudgetMs ?? timeoutMs * maxAttempts;
  const maxRetryAfterMs = options.maxRetryAfterMs ?? 5000;
  const deadline = Date.now() + totalBudgetMs;
  const requestStart = Date.now();

  let attempts = 0;
  let lastReason: Exclude<OpenRouterResult, { ok: true }>["reason"] =
    "provider_error";
  let lastStatus: number | undefined;
  let lastRetryAfterSeconds: number | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const remainingBudget = deadline - Date.now();
    if (remainingBudget <= 250) {
      break;
    }

    attempts = attempt;
    const attemptStart = Date.now();
    const attemptTimeout = Math.min(timeoutMs, remainingBudget);
    const responseFormat =
      typeof options.responseFormat === "function"
        ? options.responseFormat(attempt)
        : options.responseFormat;

    let selectedModel = model;

    try {
      const bodyPayload: Record<string, unknown> = {
        model,
        temperature: options.temperature ?? 0,
        max_tokens: options.maxTokens ?? 512,
        messages: [
          { role: "system", content: options.systemPrompt },
          { role: "user", content: options.userContent },
        ],
      };

      if (responseFormat) {
        bodyPayload.response_format = responseFormat;
      }

      const res = await fetch(OPENROUTER_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "X-Title": "Krikbuzz Live",
        },
        signal: AbortSignal.timeout(attemptTimeout),
        body: JSON.stringify(bodyPayload),
      });

      if (!res.ok) {
        lastStatus = res.status;

        // Never retry authentication, authorization, or billing errors
        if (res.status === 401 || res.status === 403) {
          console.error("[openrouter] Auth error", {
            tag: options.tag,
            status: res.status,
            attempt,
          });
          return {
            ok: false,
            reason: "auth",
            status: res.status,
            model: selectedModel,
            attempts: attempt,
          };
        }

        if (res.status === 429) {
          const retryMs = parseRetryAfterMs(res.headers.get("retry-after"));
          const retrySeconds =
            retryMs !== undefined ? Math.ceil(retryMs / 1000) : undefined;
          lastReason = "rate_limited";
          lastRetryAfterSeconds = retrySeconds;

          console.warn("[openrouter] Rate limited", {
            tag: options.tag,
            model: selectedModel,
            attempt,
            retryAfterSeconds: retrySeconds,
            ms: Date.now() - attemptStart,
            totalMs: Date.now() - requestStart,
          });

          if (
            attempt < maxAttempts &&
            (retryMs === undefined || retryMs <= maxRetryAfterMs)
          ) {
            const delay =
              retryMs ??
              Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (attempt - 1));
            if (Date.now() + delay < deadline) {
              await sleep(delay);
              continue;
            }
          }

          return {
            ok: false,
            reason: "rate_limited",
            status: 429,
            retryAfterSeconds: retrySeconds,
            model: selectedModel,
            attempts: attempt,
          };
        }

        console.warn("[openrouter] HTTP error", {
          tag: options.tag,
          model: selectedModel,
          status: res.status,
          attempt,
          ms: Date.now() - attemptStart,
          totalMs: Date.now() - requestStart,
        });

        lastReason = "provider_error";
        const hasFormatFallback =
          typeof options.responseFormat === "function" &&
          attempt < maxAttempts &&
          JSON.stringify(options.responseFormat(attempt + 1)) !==
            JSON.stringify(responseFormat);

        const canRetry =
          attempt < maxAttempts &&
          (isTransientStatus(res.status) ||
            (isFormatFallbackStatus(res.status) && hasFormatFallback));

        if (canRetry) {
          const delay = Math.min(
            MAX_BACKOFF_MS,
            BASE_BACKOFF_MS * 2 ** (attempt - 1)
          );
          if (Date.now() + delay < deadline) {
            await sleep(delay);
            continue;
          }
        }

        return {
          ok: false,
          reason: "provider_error",
          status: res.status,
          model: selectedModel,
          attempts,
        };
      }

      const data = (await res.json()) as {
        model?: string;
        error?: { code?: number };
        choices?: {
          finish_reason?: string;
          message?: {
            content?: unknown;
            refusal?: unknown;
          };
        }[];
      };

      selectedModel = data.model || model;

      if (data.error) {
        console.warn("[openrouter] Provider error payload", {
          tag: options.tag,
          model: selectedModel,
          code: data.error.code,
          attempt,
          ms: Date.now() - attemptStart,
          totalMs: Date.now() - requestStart,
        });
        lastReason = "provider_error";
        if (attempt < maxAttempts) {
          const delay = Math.min(
            MAX_BACKOFF_MS,
            BASE_BACKOFF_MS * 2 ** (attempt - 1)
          );
          if (Date.now() + delay < deadline) {
            await sleep(delay);
            continue;
          }
        }
        return {
          ok: false,
          reason: "provider_error",
          model: selectedModel,
          attempts: attempt,
        };
      }

      const choice = data.choices?.[0];
      const content = choice?.message?.content;

      if (
        choice?.message?.refusal ||
        choice?.finish_reason === "content_filter"
      ) {
        console.warn("[openrouter] Provider refused request", {
          tag: options.tag,
          model: selectedModel,
          attempt,
          ms: Date.now() - attemptStart,
          totalMs: Date.now() - requestStart,
        });
        return {
          ok: false,
          reason: "refused",
          model: selectedModel,
          attempts,
        };
      }

      const isComplete =
        choice?.finish_reason === "stop" &&
        typeof content === "string" &&
        content.trim().length > 0;

      if (!isComplete) {
        console.warn("[openrouter] Empty or incomplete reply", {
          tag: options.tag,
          model: selectedModel,
          finishReason: choice?.finish_reason,
          attempt,
          ms: Date.now() - attemptStart,
          totalMs: Date.now() - requestStart,
        });
        lastReason = "invalid_response";
        if (attempt < maxAttempts) {
          const delay = Math.min(
            MAX_BACKOFF_MS,
            BASE_BACKOFF_MS * 2 ** (attempt - 1)
          );
          if (Date.now() + delay < deadline) {
            await sleep(delay);
            continue;
          }
        }
        continue;
      }

      if (options.validateContent && !options.validateContent(content)) {
        console.warn("[openrouter] Response failed validation", {
          tag: options.tag,
          model: selectedModel,
          attempt,
          ms: Date.now() - attemptStart,
          totalMs: Date.now() - requestStart,
        });
        lastReason = "invalid_response";
        if (attempt < maxAttempts) {
          const delay = Math.min(
            MAX_BACKOFF_MS,
            BASE_BACKOFF_MS * 2 ** (attempt - 1)
          );
          if (Date.now() + delay < deadline) {
            await sleep(delay);
            continue;
          }
        }
        continue;
      }

      console.info("[openrouter] Success", {
        tag: options.tag,
        model: selectedModel,
        attempt,
        ms: Date.now() - attemptStart,
        totalMs: Date.now() - requestStart,
      });

      return {
        ok: true,
        content,
        model: selectedModel,
        attempts,
      };
    } catch (err) {
      const isTimeout =
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError");
      lastReason = isTimeout ? "timeout" : "network";

      console.warn("[openrouter] Request failed", {
        tag: options.tag,
        model: selectedModel,
        attempt,
        error: err instanceof Error ? err.name : "Unknown",
        ms: Date.now() - attemptStart,
        totalMs: Date.now() - requestStart,
      });

      if (attempt < maxAttempts) {
        const delay = Math.min(
          MAX_BACKOFF_MS,
          BASE_BACKOFF_MS * 2 ** (attempt - 1)
        );
        if (Date.now() + delay < deadline) {
          await sleep(delay);
          continue;
        }
      }
    }
  }

  return {
    ok: false,
    reason: lastReason,
    status: lastStatus,
    retryAfterSeconds: lastRetryAfterSeconds,
    model,
    attempts,
  };
}
