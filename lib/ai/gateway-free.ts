import "server-only";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { FREE_GATEWAY_MODEL } from "./models";
import { AiError, type AiProvider, type AiUsage, type StructuredRequest, type StructuredResult, type TextRequest, type TextStream } from "./provider";

const ENDPOINT = "https://ai-gateway.vercel.sh/v1/chat/completions";

interface GatewayReply {
  model?: string;
  choices?: Array<{ finish_reason?: string; message?: { content?: string; refusal?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export class FreeGatewayProvider implements AiProvider {
  readonly name = "gateway-free";
  constructor(private readonly fetcher: typeof fetch = fetch) {}

  private async complete(request: TextRequest, schema?: Record<string, unknown>) {
    const token = process.env.VERCEL_OIDC_TOKEN;
    if (!token) throw new AiError("not_configured", "Vercel deployment identity is not available.");

    const timeout = AbortSignal.timeout(65_000);
    const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
    let result: GatewayReply;
    try {
      const response = await this.fetcher(ENDPOINT, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        cache: "no-store",
        redirect: "error",
        signal,
        body: JSON.stringify({
          model: FREE_GATEWAY_MODEL,
          providerOptions: { gateway: { disallowPromptTraining: true, only: ["nvidia"] } },
          max_tokens: request.maxTokens,
          messages: [
            { role: "system", content: request.system },
            { role: "user", content: request.prompt },
          ],
          ...(schema ? { response_format: { type: "json_schema", json_schema: {
            name: request.task, strict: true, schema,
          } } } : {}),
        }),
      });
      if (response.status === 401 || response.status === 403 || response.status === 402) {
        throw new AiError("not_configured", "Vercel did not authorize the free AI request.");
      }
      if (response.status === 429) throw new AiError("rate_limited", "The free AI service is busy.");
      if (!response.ok) throw new AiError("provider_error", `AI service error (${response.status}).`);
      result = await response.json() as GatewayReply;
    } catch (error) {
      if (request.signal?.aborted) throw new AiError("aborted", "Cancelled.");
      if (error instanceof AiError) throw error;
      throw new AiError("provider_error", "Could not complete the free AI request.");
    }

    // A fixed alias is the only requested model; never accept a different alias
    // or fall back to a billed model when it is unavailable.
    const usage: AiUsage = {
      model: result.model || FREE_GATEWAY_MODEL,
      inputTokens: result.usage?.prompt_tokens ?? 0,
      outputTokens: result.usage?.completion_tokens ?? 0,
    };
    if (usage.model !== FREE_GATEWAY_MODEL) throw new AiError("provider_error", "Unexpected model returned.", false, usage);
    const choice = result.choices?.[0];
    if (choice?.message?.refusal || choice?.finish_reason === "content_filter") {
      throw new AiError("refused", "The AI declined this request.", false, usage);
    }
    if (choice?.finish_reason === "length") throw new AiError("truncated", "The AI response was cut off.", true, usage);
    const text = choice?.message?.content;
    if (choice?.finish_reason !== "stop" || typeof text !== "string" || !text.trim()) {
      throw new AiError("invalid_output", "The AI did not return a complete answer.", true, usage);
    }
    return { text, usage };
  }

  async structured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const { text, usage } = await this.complete(request, betaZodOutputFormat(request.schema).schema);
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      throw new AiError("invalid_output", "The AI response wasn't valid JSON.", true, usage);
    }
    const parsed = request.schema.safeParse(value);
    if (!parsed.success) throw new AiError("invalid_output", "The AI response didn't match the expected format.", true, usage);
    return { data: parsed.data, usage };
  }

  streamText(request: TextRequest): TextStream {
    // Buffer until the provider confirms completion; do not save a partial letter.
    const result = this.complete(request);
    const done = result.then(({ usage }) => usage);
    done.catch(() => undefined);
    return { chunks: (async function* () { yield (await result).text; })(), done };
  }
}
