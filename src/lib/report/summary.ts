import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import {
  SUMMARY_SYSTEM_PROMPT,
  countSentences,
  summaryPrompt,
  type SummaryInput,
} from "./template";

/**
 * The language model summary (F7). Server only: the API key never reaches the
 * browser. Receives only the anonymised SummaryInput (see template.ts).
 */

export const DEFAULT_LLM_MODEL = "claude-opus-5-5";

export type LlmConfig = { provider: "anthropic"; model: string; apiKey: string };

export function readLlmConfig(
  env: Record<string, string | undefined> = process.env,
): LlmConfig | null {
  const provider = (env.LLM_PROVIDER?.trim() || "anthropic").toLowerCase();
  const apiKey = env.LLM_API_KEY?.trim();
  if (provider !== "anthropic" || !apiKey) return null;
  return { provider, model: env.LLM_MODEL?.trim() || DEFAULT_LLM_MODEL, apiKey };
}

export type SummaryResult =
  | { status: "generated"; text: string; model: string; sentences: number }
  | { status: "not_configured" }
  | { status: "failed"; reason: string };

type MessagesClient = {
  beta: {
    messages: {
      create(
        params: Anthropic.Beta.Messages.MessageCreateParamsNonStreaming,
      ): PromiseLike<Anthropic.Beta.Messages.BetaMessage>;
    };
  };
};

export function summaryRequest(
  model: string,
  input: SummaryInput,
): Anthropic.Beta.Messages.MessageCreateParamsNonStreaming {
  return {
    model,
    max_tokens: 16000,
    // A short, factual paragraph: low effort is enough.
    output_config: { effort: "low" },
    // If the model declines for policy reasons, let the API retry on its default fallback.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SUMMARY_SYSTEM_PROMPT,
    messages: [{ role: "user", content: summaryPrompt(input) }],
  };
}

/** Turns the model's reply into plain prose: text blocks only, whitespace collapsed. */
export function extractSummary(message: Anthropic.Beta.Messages.BetaMessage): string | null {
  if (message.stop_reason !== "end_turn") return null;
  const text = message.content
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join(" ")
    .replace(/^#+\s.*$/gm, "")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text || null;
}

export async function generateSummary(
  input: SummaryInput,
  opts: { config?: LlmConfig | null; client?: MessagesClient } = {},
): Promise<SummaryResult> {
  const config = opts.config === undefined ? readLlmConfig() : opts.config;
  if (!config) return { status: "not_configured" };

  const client: MessagesClient =
    opts.client ?? new Anthropic({ apiKey: config.apiKey, timeout: 60_000, maxRetries: 2 });

  try {
    const message = await client.beta.messages.create(summaryRequest(config.model, input));
    const text = extractSummary(message);
    if (!text) return { status: "failed", reason: `stop_reason ${message.stop_reason}` };
    return { status: "generated", text, model: message.model, sentences: countSentences(text) };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return { status: "failed", reason: "the language model API key was rejected" };
    }
    if (error instanceof Anthropic.RateLimitError) {
      return { status: "failed", reason: "the language model is rate limited" };
    }
    if (error instanceof Anthropic.APIError) {
      return { status: "failed", reason: `language model error ${error.status ?? ""}`.trim() };
    }
    return { status: "failed", reason: "the language model could not be reached" };
  }
}
