// @vitest-environment node
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { SUMMARY_SYSTEM_PROMPT, buildFacts, summaryInput } from "./template";

vi.mock("server-only", () => ({}));

const { DEFAULT_LLM_MODEL, extractSummary, generateSummary, readLlmConfig, summaryRequest } =
  await import("./summary");

type Msg = Anthropic.Beta.Messages.BetaMessage;

const input = summaryInput(
  buildFacts({
    sessionDate: "2026-12-07T02:00:00Z",
    aliasCode: "C-0042",
    sound: { ipa: "s", label: "s as in sun" },
    trials: [{ stage: 1, rating: "correct" }],
    stageChanges: [],
    remarks: "C-0042 did well.",
  }),
);

const config = { provider: "anthropic" as const, model: "claude-opus-5-5", apiKey: "test" };

function message(over: Partial<Msg> = {}): Msg {
  return {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    stop_reason: "end_turn",
    content: [{ type: "text", text: "The child practised /s/. They did well.", citations: null }],
    ...over,
  } as Msg;
}

function fakeClient(reply: () => Promise<Msg>) {
  const create = vi.fn(reply);
  return { create, client: { beta: { messages: { create } } } };
}

describe("readLlmConfig", () => {
  it("needs an API key and the anthropic provider", () => {
    expect(readLlmConfig({})).toBeNull();
    expect(readLlmConfig({ LLM_PROVIDER: "other", LLM_API_KEY: "k" })).toBeNull();
    expect(readLlmConfig({ LLM_API_KEY: " k " })).toEqual({
      provider: "anthropic",
      model: DEFAULT_LLM_MODEL,
      apiKey: "k",
    });
    expect(readLlmConfig({ LLM_API_KEY: "k", LLM_MODEL: "claude-sonnet-5-5" })?.model).toBe(
      "claude-sonnet-5-5",
    );
  });
});

describe("summaryRequest", () => {
  it("sends the model from config, the guarded system prompt and only anonymised facts", () => {
    const req = summaryRequest("claude-opus-5-5", input);
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.system).toBe(SUMMARY_SYSTEM_PROMPT);
    expect(req.fallbacks).toBe("default");
    expect(JSON.stringify(req)).not.toContain("C-0042");
  });
});

describe("generateSummary", () => {
  it("reports not configured without calling anything", async () => {
    expect(await generateSummary(input, { config: null })).toEqual({ status: "not_configured" });
  });

  it("returns the model's paragraph", async () => {
    const { create, client } = fakeClient(async () => message());
    const result = await generateSummary(input, { config, client });
    expect(create).toHaveBeenCalledOnce();
    expect(result).toEqual({
      status: "generated",
      text: "The child practised /s/. They did well.",
      model: "claude-opus-5-5",
      sentences: 2,
    });
  });

  it("fails on a refusal or a cut-off reply", async () => {
    for (const stop_reason of ["refusal", "max_tokens"] as const) {
      const { client } = fakeClient(async () => message({ stop_reason }));
      expect(await generateSummary(input, { config, client })).toMatchObject({ status: "failed" });
    }
  });

  it("fails softly on API and network errors", async () => {
    const { client } = fakeClient(async () => {
      throw new Error("socket hang up");
    });
    expect(await generateSummary(input, { config, client })).toEqual({
      status: "failed",
      reason: "the language model could not be reached",
    });
  });
});

describe("extractSummary", () => {
  it("keeps text blocks only and strips markdown", () => {
    const m = message({
      content: [
        { type: "thinking", thinking: "", signature: "s" },
        {
          type: "text",
          text: "## Summary\n**The child** practised.\n\nWell done.",
          citations: null,
        },
      ] as Msg["content"],
    });
    expect(extractSummary(m)).toBe("The child practised. Well done.");
  });
});
