import type { ModelTier } from "./provider";

export const FREE_GATEWAY_MODEL = "nvidia/nemotron-3.5-lightning-free";

/** Model ids for each tier, from env with the current defaults. */
export function modelFor(tier: ModelTier): string {
  if (process.env.AI_PROVIDER?.toLowerCase() === "gateway-free") return FREE_GATEWAY_MODEL;
  return tier === "fast" ? process.env.AI_MODEL_FAST || "claude-haiku-5-5" : process.env.AI_MODEL_DEFAULT || "claude-sonnet-5-5";
}
