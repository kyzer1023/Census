import { setTimeout as delay } from "node:timers/promises";
import type { AgentModel, Conversation, ModelCall, ModelTurn } from "./model.ts";
import type { Config } from "../config.ts";
import { isRecord } from "../tools/live.ts";
import type { modelTools } from "../tools/schema.ts";
import { untilAborted } from "./abort.ts";

const messages = {
  unauthorized: "The model provider denied access.",
  rate_limited: "The model provider rate limit was reached.",
  http_error: "The model provider returned an error.",
  network_error: "The model provider could not be reached.",
  timeout: "The model provider did not respond in time.",
  invalid_response: "The model provider returned an invalid response.",
};
type ProviderErrorCode = keyof typeof messages;
export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  constructor(code: ProviderErrorCode) {
    super(messages[code]);
    this.code = code;
  }
}

function parseTurn(response: unknown): ModelTurn {
  if (!isRecord(response) || !Array.isArray(response.output) || response.status === "failed") {
    throw new ProviderError("invalid_response");
  }
  const output = response.output.filter(isRecord);
  const toolCalls: ModelCall[] = [];
  const texts: string[] = [];
  const seen = new Set<string>();
  for (const item of output) {
    if (item.type === "function_call") {
      if (typeof item.call_id !== "string" || !item.call_id || seen.has(item.call_id) ||
        typeof item.name !== "string" || typeof item.arguments !== "string") throw new ProviderError("invalid_response");
      seen.add(item.call_id);
      let args: unknown;
      if (item.arguments.length <= 80_000) {
        try { args = JSON.parse(item.arguments); } catch { /* The dispatcher returns invalid arguments. */ }
      }
      toolCalls.push({ id: item.call_id, name: item.name, arguments: args });
    } else if (item.type === "message" && Array.isArray(item.content)) {
      for (const content of item.content) {
        if (isRecord(content) && content.type === "output_text" && typeof content.text === "string") texts.push(content.text);
      }
    }
  }
  return toolCalls.length ? { output, toolCalls } : { output, text: texts.join("\n") };
}

export class ResponsesApiModel implements AgentModel {
  identity: AgentModel["identity"];
  private url: string;
  private headers: Record<string, string>;
  private fetcher: typeof fetch;
  private timeoutMs: number;
  private retryDelayMs: number;

  constructor(config: Pick<Config, "llmBaseUrl" | "llmModel" | "llmApiKey" | "llmHttpHeaders">, options: {
    fetcher?: typeof fetch; timeoutMs?: number; retryDelayMs?: number;
  } = {}) {
    if (!config.llmApiKey) throw new ProviderError("unauthorized");
    this.identity = { provider: new URL(config.llmBaseUrl).hostname, model: config.llmModel };
    this.url = config.llmBaseUrl.replace(/\/+$/, "") + "/responses";
    this.headers = { ...config.llmHttpHeaders, "Content-Type": "application/json", Authorization: "Bearer " + config.llmApiKey };
    this.fetcher = options.fetcher ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? 90_000;
    this.retryDelayMs = options.retryDelayMs ?? 350;
  }

  async next({ instructions, input }: Conversation, tools: typeof modelTools, signal: AbortSignal): Promise<ModelTurn> {
    const body = JSON.stringify({
      model: this.identity.model, service_tier: this.identity.model === "gpt-6.2-sol" ? "priority" : "default",
      instructions, input, tools,
      tool_choice: "auto", store: false, include: ["reasoning.encrypted_content"],
    });
    for (let attempt = 0; ; attempt++) {
      const deadline = AbortSignal.timeout(this.timeoutMs);
      const requestSignal = AbortSignal.any([signal, deadline]);
      let retryable = false;
      try {
        return await untilAborted(async () => {
          const response = await this.fetcher(this.url, {
            method: "POST", headers: this.headers, body, signal: requestSignal, redirect: "manual",
          });
          if (!response.ok) {
            void response.body?.cancel().catch(() => {});
            retryable = response.status === 429 || response.status >= 500;
            if (response.status === 401 || response.status === 403) throw new ProviderError("unauthorized");
            throw new ProviderError(response.status === 429 ? "rate_limited" : "http_error");
          }
          let payload: unknown;
          try { payload = await response.json(); } catch (error) {
            if (error instanceof SyntaxError) throw new ProviderError("invalid_response");
            throw error;
          }
          return parseTurn(payload);
        }, requestSignal);
      } catch (cause) {
        signal.throwIfAborted();
        const error = deadline.aborted ? new ProviderError("timeout") :
          cause instanceof ProviderError ? cause : new ProviderError("network_error");
        if (attempt >= 2 || !(retryable || error.code === "network_error" || error.code === "timeout")) throw error;
        await delay(this.retryDelayMs * 2 ** attempt, undefined, { signal });
      }
    }
  }
}
