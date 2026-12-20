import { Agent } from "@mastra/core/agent";
import { createCryptoMastraTools, DEFAULT_INSTRUCTIONS } from "../index.js";

// Builds a Mastra agent with the full toolset. Set OPENAI_API_KEY to run a prompt.
export const cryptoAgent = new Agent({
  id: "crypto-market-agent",
  name: "Crypto market agent",
  instructions: DEFAULT_INSTRUCTIONS,
  model: "openai/gpt-5-mini",
  tools: createCryptoMastraTools({ maxNotionalUsd: 50 }),
});

if (process.env.OPENAI_API_KEY) {
  const result = await cryptoAgent.generate("Compare the BTC spread on Hyperliquid, Binance and Coinbase.");
  console.log(result.text);
} else {
  console.log("Agent ready with tools: " + Object.keys(await cryptoAgent.listTools()).join(", "));
}
