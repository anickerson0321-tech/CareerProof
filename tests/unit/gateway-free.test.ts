import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { FreeGatewayProvider } from "@/lib/ai/gateway-free";
import { FREE_GATEWAY_MODEL, modelFor } from "@/lib/ai/models";
import { costUsd } from "@/lib/ai/cost";

const request = {
  task: "extract_resume" as const, tier: "default" as const,
  system: "Extract only stated facts.", prompt: "Synthetic applicant.", maxTokens: 120,
  fixtureKey: "synthetic", schema: z.object({ years: z.number() }),
};
const reply = (content: string, finish_reason = "stop", model = FREE_GATEWAY_MODEL) =>
  Response.json({ model, choices: [{ finish_reason, message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });

afterEach(() => vi.unstubAllEnvs());

describe("Free Gateway provider", () => {
  it("uses the deployment identity, exact free alias, and JSON schema", async () => {
    vi.stubEnv("VERCEL_OIDC_TOKEN", "synthetic-only");
    vi.stubEnv("AI_PROVIDER", "gateway-free");
    vi.stubEnv("AI_MODEL_DEFAULT", "do-not-route-here");
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(reply('{"years":3}'));
    const response = await new FreeGatewayProvider(fetcher).structured(request);
    expect(response.data).toEqual({ years: 3 });
    expect(response.usage).toMatchObject({ model: FREE_GATEWAY_MODEL, inputTokens: 10, outputTokens: 5 });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://ai-gateway.vercel.sh/v1/chat/completions");
    expect(init).toMatchObject({ redirect: "error", cache: "no-store", headers: { authorization: "Bearer synthetic-only" } });
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: FREE_GATEWAY_MODEL,
      providerOptions: { gateway: { disallowPromptTraining: true, only: ["nvidia"] } },
      response_format: { type: "json_schema", json_schema: { strict: true, schema: { type: "object" } } },
    });
    expect(modelFor("default")).toBe(FREE_GATEWAY_MODEL);
    expect(costUsd(FREE_GATEWAY_MODEL, 10, 5)).toBe(0);
  });

  it("does not send anything without a deployment identity", async () => {
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    const fetcher = vi.fn<typeof fetch>();
    await expect(new FreeGatewayProvider(fetcher).structured(request)).rejects.toMatchObject({ code: "not_configured" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("never falls back when credits or access are unavailable", async () => {
    vi.stubEnv("VERCEL_OIDC_TOKEN", "synthetic-only");
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("not sent", { status: 402 }));
    await expect(new FreeGatewayProvider(fetcher).structured(request)).rejects.toMatchObject({ code: "not_configured" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("rejects unvalidated facts and refuses an unexpected model", async () => {
    vi.stubEnv("VERCEL_OIDC_TOKEN", "synthetic-only");
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(reply('{"years":"not-a-number"}'))
      .mockResolvedValueOnce(reply('{"years":3}', "stop", "other/model"));
    const provider = new FreeGatewayProvider(fetcher);
    await expect(provider.structured(request)).rejects.toMatchObject({ code: "invalid_output" });
    await expect(provider.structured(request)).rejects.toMatchObject({ code: "provider_error" });
  });

  it("yields a complete letter, but never a truncated one", async () => {
    vi.stubEnv("VERCEL_OIDC_TOKEN", "synthetic-only");
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(reply("Synthetic letter."))
      .mockResolvedValueOnce(reply("Half a letter", "length"));
    const provider = new FreeGatewayProvider(fetcher);
    const complete = provider.streamText(request);
    await expect(complete.chunks[Symbol.asyncIterator]().next()).resolves.toEqual({ value: "Synthetic letter.", done: false });
    await expect(complete.done).resolves.toMatchObject({ model: FREE_GATEWAY_MODEL });
    const partial = provider.streamText(request);
    await expect(partial.chunks[Symbol.asyncIterator]().next()).rejects.toMatchObject({ code: "truncated" });
  });
});
