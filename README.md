# crypto-mastra-tools

[![CI](https://github.com/harbourlark/crypto-mastra-tools/actions/workflows/ci.yml/badge.svg)](https://github.com/harbourlark/crypto-mastra-tools/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Typed [Mastra](https://mastra.ai) tools (`@mastra/core`) for live crypto market data and guarded limit orders across 10 exchanges: Hyperliquid, Binance, Bybit, OKX, Bitget, KuCoin, Gate.io, Coinbase, Kraken and HTX.

Every exchange call goes through the open-source [Siebly](https://siebly.io) TypeScript SDKs, so there are no hand-written REST clients, signing code or hardcoded endpoints in this repo. Market data tools need no API keys.

## Tools

| Tool | What it returns |
| --- | --- |
| `getCryptoTicker` | Best bid, best ask, mid and spread (bps) for one asset across all 10 exchanges |
| `getCryptoOrderbook` | L2 order book with mid and spread for one asset on one exchange |
| `getCryptoCandles` | OHLCV candles (1m to 1d) on any of the 10 exchanges |
| `getCryptoMarkets` | Market lookup: symbol, status, tick size, step size, minimum size, max leverage |
| `getHyperliquidFunding` | Hyperliquid perp funding (hourly and annualised), open interest, mark and oracle prices |
| `prepareOrPlaceLimitOrder` | Validates a limit order and returns the typed SDK request. Dry run by default |

## Install

```bash
git clone https://github.com/harbourlark/crypto-mastra-tools.git
cd crypto-mastra-tools
npm install
npm run smoke
```

Requires Node.js 20 or later. `npm run smoke` calls every tool's `execute` method against live mainnet.

## Use with a Mastra Agent

```ts
import { Agent } from "@mastra/core/agent";
import { createCryptoMastraTools, DEFAULT_INSTRUCTIONS } from "crypto-mastra-tools";

export const cryptoAgent = new Agent({
  id: "crypto-market-agent",
  name: "Crypto market agent",
  instructions: DEFAULT_INSTRUCTIONS,
  model: "openai/gpt-5-mini",
  tools: createCryptoMastraTools({ maxNotionalUsd: 50 }),
});

const result = await cryptoAgent.generate("Compare the BTC spread on Hyperliquid, Binance and Coinbase.");
console.log(result.text);
```

Pass `{ includeOrderTool: false }` for a read-only toolset with the five market data tools only. A runnable version lives in [src/examples/agent.ts](src/examples/agent.ts).

## Use a tool on its own

Each tool also has its own constructor, and its `execute` method can be called directly:

```ts
import { createTickerTool, createCandlesTool } from "crypto-mastra-tools";

const ticker = await createTickerTool().execute?.({ symbol: "ETH", exchanges: ["hyperliquid", "binance", "kraken"] });
const candles = await createCandlesTool().execute?.({ exchange: "okx", symbol: "BTC", interval: "15m", limit: 50 });
```

Exported constructors: `createTickerTool`, `createOrderBookTool`, `createCandlesTool`, `createMarketsTool`, `createHyperliquidFundingTool` and `createLimitOrderTool`. The underlying helpers (`fetchTicker`, `fetchExchangeOrderBook`, `fetchCandles`, `inspectBase`, `searchMarkets`, `fetchHyperliquidPerps`, `placeLimitOrder`) and types such as `ExchangeId`, `ExchangeTicker`, `Candle` and `ExchangeCredentials` are exported too.

## Order guard rails

`prepareOrPlaceLimitOrder` is included by default but stays safe unless you opt in:

- `dryRun` defaults to `true`: the tool returns the exact typed request for the Siebly SDK without sending it.
- `maxNotionalUsd` (default 100) rejects any order above the cap.
- Limit prices more than 1000 bps (10%) from the live mid are rejected (`maxDistanceFromMidBps` to tighten it).
- Submitting needs `dryRun: false` from the model and credentials you pass in code.

```ts
const tools = createCryptoMastraTools({
  maxNotionalUsd: 25,
  maxDistanceFromMidBps: 200,
  credentials: {
    hyperliquid: { privateKey: process.env.HL_AGENT_PRIVATE_KEY ?? "", accountAddress: process.env.HL_ACCOUNT_ADDRESS },
    binance: { apiKey: process.env.BINANCE_API_KEY ?? "", apiSecret: process.env.BINANCE_API_SECRET ?? "" },
  },
});
```

### API key security

- Lock every exchange API key to a strict IP whitelist.
- Grant the minimum permissions the tools need: read-only for market data, trade only (never withdrawals) for orders.
- On Hyperliquid, sign with a dedicated API wallet (agent wallet) rather than your main wallet key.
- Keep keys in environment variables or a secrets manager, never in prompts or source control.

## Siebly SDKs used

| Exchange | npm package | GitHub |
| --- | --- | --- |
| Hyperliquid | `@siebly/hyperliquid-api` | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) |
| Binance | `binance` | [sieblyio/binance](https://github.com/sieblyio/binance) |
| Bybit | `bybit-api` | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) |
| OKX | `okx-api` | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) |
| Bitget | `bitget-api` | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) |
| KuCoin | `kucoin-api` | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) |
| Gate.io | `gateio-api` | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) |
| Coinbase | `coinbase-api` | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) |
| Kraken | `@siebly/kraken-api` | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) |
| HTX | `@siebly/htx-api` | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) |

Docs: [docs.siebly.com](https://docs.siebly.com/) covers all SDKs, with a dedicated [Hyperliquid guide](https://docs.siebly.com/hyperliquid/). More about the project at [siebly.com](https://siebly.com).

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run typecheck` | Strict TypeScript check |
| `npm run build` | Compile to `dist` |
| `npm run smoke` | Live mainnet run of every tool |

## Disclaimer

This is a developer tool for market data and order plumbing. It is not financial advice.

## Licence

MIT
