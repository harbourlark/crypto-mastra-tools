# crypto-mastra-tools

[![CI](https://github.com/harbourlark/crypto-mastra-tools/actions/workflows/ci.yml/badge.svg)](https://github.com/harbourlark/crypto-mastra-tools/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/crypto-mastra-tools.svg)](https://www.npmjs.com/package/crypto-mastra-tools)
[![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20-brightgreen)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

Typed [Mastra](https://mastra.ai) (`@mastra/core`) tools for live crypto market data, market analytics, Hyperliquid perpetual funding, and guarded limit orders across **10 exchanges** via the open-source [Siebly](https://siebly.io) TypeScript SDKs ([docs.siebly.com](https://docs.siebly.com/)).

Zero hardcoded exchange URLs, zero raw `fetch()` calls, lazy per-exchange SDK client reuse, a pure zero-network `crypto-mastra-tools/analytics` subpath, and a dry-run-by-default order guardrail.

## Architecture

```text
  Mastra Agent (@mastra/core)
    |
    +--> createCryptoMastraTools({ exchanges?, timeoutMs?, includeAnalyticsTools?, includeOrderTool?, credentials?, maxNotionalUsd? })
           |-- getCryptoTicker                   (best bid/ask/mid/spread across up to 10 exchanges)
           |-- getCryptoOrderbook                (live L2 bids/asks on any supported exchange)
           |-- getCryptoCandles                  (OHLCV candles: 1m, 5m, 15m, 1h, 4h, 1d)
           |-- getCryptoMarkets                  (instrument metadata: tick/step/min size, leverage)
           |-- getHyperliquidFunding             (1h & annualised funding, OI, mark/oracle/mid)
           |-- analyseCryptoOrderbookImbalance   (L2 notional depth, bid/ask share & bias)
           |-- analyseCrossExchangeSpread        (lowest ask, highest bid, median mid & dispersion)
           |-- analyseHyperliquidFundingExtremes (top positive & most negative funding APRs)
           |-- analyseCryptoCandles              (VWAP, period return, bar range & realised vol)
           +-- prepareOrPlaceLimitOrder          (dry-run by default; notional & distance guardrails)
                  |
                  +--> Lazy Siebly REST client cache (getPublicClient / clearClientCache)
                         |-- @siebly/hyperliquid-api  | binance       | bybit-api
                         |-- okx-api                  | bitget-api    | kucoin-api
                         |-- gateio-api               | coinbase-api  | @siebly/kraken-api
                         +-- @siebly/htx-api
```

## Quickstart

```bash
npm install crypto-mastra-tools @mastra/core
```

Create a Mastra `Agent` with all 10 tools (read-only market data and analytics require zero API keys):

```ts
import { Agent } from "@mastra/core/agent";
import { createCryptoMastraTools, DEFAULT_INSTRUCTIONS } from "crypto-mastra-tools";

const marketAgent = new Agent({
  id: "crypto-market-agent",
  name: "Crypto Market Agent",
  instructions: DEFAULT_INSTRUCTIONS,
  model: "openai/gpt-4o-mini",
  tools: createCryptoMastraTools({
    exchanges: ["hyperliquid", "binance", "bybit", "okx", "coinbase"],
    timeoutMs: 10_000,
  }),
});

const result = await marketAgent.generate(
  "Compare live BTC spreads across Hyperliquid, Binance and Coinbase, then rank the most extreme Hyperliquid perp funding rates.",
);
console.log(result.text);
```

To expose read-only market and analytics tools only (omitting `prepareOrPlaceLimitOrder`), or disable the 4 analytics tools:

```ts
const readOnlyTools = createCryptoMastraTools({ includeOrderTool: false });
const coreToolsOnly = createCryptoMastraTools({ includeOrderTool: false, includeAnalyticsTools: false });
```

## Tools reference

| Tool ID | Purpose | Key inputs |
| --- | --- | --- |
| `getCryptoTicker` | Live best bid, best ask, mid price and spread (bps) across exchanges | `symbol`, `exchanges?` |
| `getCryptoOrderbook` | Live L2 order book with mid price and spread | `exchange`, `symbol`, `depth?` (1-50, default 10) |
| `getCryptoCandles` | Live OHLCV candles | `exchange`, `symbol`, `interval?` (`1m`..`1d`), `limit?` (1-200) |
| `getCryptoMarkets` | Live instrument specs (tick size, step size, min size, max leverage) | `base?`, `query?`, `exchanges?`, `limit?` |
| `getHyperliquidFunding` | Live Hyperliquid perp funding (1h & annualised %), OI, 24h volume | `coins?`, `limit?` |
| `analyseCryptoOrderbookImbalance` | Live L2 notional depth, bid share, signed imbalance and bias | `exchange`, `symbol`, `levels?` (1-50, default 10) |
| `analyseCrossExchangeSpread` | Cross-venue lowest ask, highest bid, median mid, dispersion and crossed spread | `symbol`, `exchanges?` |
| `analyseHyperliquidFundingExtremes` | Ranks highest positive and most negative Hyperliquid perp funding APRs | `universeLimit?` (5-150, default 40), `limit?` (1-20, default 5) |
| `analyseCryptoCandles` | Period return, high/low, total volume, VWAP, average range and realised vol (bps) | `exchange`, `symbol`, `interval?`, `limit?` (2-200, default 24) |
| `prepareOrPlaceLimitOrder` | Validates a limit order against live mid and USD notional cap; dry-run by default | `exchange`, `symbol`, `side`, `size`, `price`, `dryRun?` |

### Options (`CryptoMastraToolsOptions`)

- `exchanges`: default subset of exchanges used when a caller omits `exchanges` (automatically validated and deduplicated; defaults to all 10).
- `timeoutMs`: per-exchange network timeout in milliseconds (default `12000`).
- `includeAnalyticsTools`: set to `false` to omit the 4 live analytics tools (default `true`).
- `includeOrderTool`: set to `false` to omit `prepareOrPlaceLimitOrder` (default `true`).
- `maxNotionalUsd`: maximum order notional in USD before rejecting (default `100`).
- `maxDistanceFromMidBps`: maximum distance from the live mid price in basis points before rejecting (default `1000`, i.e. 10%).
- `credentials`: optional per-exchange credentials map used only when `dryRun: false` is explicitly passed.

## Pure analytics subpath (`crypto-mastra-tools/analytics`)

Import the zero-network analytics helpers directly without loading Mastra or any exchange client:

```ts
import {
  computeOrderBookImbalance,
  summariseCrossExchangeSpread,
  summariseCandles,
  rankHyperliquidFundingExtremes,
} from "crypto-mastra-tools/analytics";
```

## Programmatic TypeScript API

Every underlying helper is exported for direct use outside Mastra agents:

```ts
import {
  fetchTicker,
  fetchExchangeOrderBook,
  fetchCandles,
  inspectBase,
  fetchHyperliquidPerps,
  placeLimitOrder,
  getPublicClient,
  clearClientCache,
} from "crypto-mastra-tools";

const [hlTicker, hlFunding] = await Promise.all([
  fetchTicker("hyperliquid", "BTC"),
  fetchHyperliquidPerps(["BTC", "ETH", "SOL"]),
]);

console.log(hlTicker, hlFunding);
```

## Supported exchanges (all 10 active Siebly SDKs)

All market data and order signing run through the 10 active open-source [Siebly](https://siebly.com) TypeScript SDKs:

| Exchange | ID | npm SDK | GitHub | Docs |
| --- | --- | --- | --- | --- |
| Hyperliquid | `hyperliquid` | `@siebly/hyperliquid-api` | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) | [docs.siebly.com/hyperliquid/](https://docs.siebly.com/hyperliquid/) |
| Binance | `binance` | `binance` | [sieblyio/binance](https://github.com/sieblyio/binance) | [docs.siebly.com/binance/](https://docs.siebly.com/binance/) |
| Bybit | `bybit` | `bybit-api` | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) | [docs.siebly.com/bybit/](https://docs.siebly.com/bybit/) |
| OKX | `okx` | `okx-api` | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) | [docs.siebly.com/okx/](https://docs.siebly.com/okx/) |
| Bitget | `bitget` | `bitget-api` | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) | [docs.siebly.com/bitget/](https://docs.siebly.com/bitget/) |
| KuCoin | `kucoin` | `kucoin-api` | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) | [docs.siebly.com/kucoin/](https://docs.siebly.com/kucoin/) |
| Gate.io | `gateio` | `gateio-api` | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) | [docs.siebly.com/gateio/](https://docs.siebly.com/gateio/) |
| Coinbase | `coinbase` | `coinbase-api` | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) | [docs.siebly.com/coinbase/](https://docs.siebly.com/coinbase/) |
| Kraken | `kraken` | `@siebly/kraken-api` | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) | [docs.siebly.com/kraken/](https://docs.siebly.com/kraken/) |
| HTX | `htx` | `@siebly/htx-api` | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) | [docs.siebly.com/htx/](https://docs.siebly.com/htx/) |

## Security and API key hygiene

- **Dry-run by default**: `prepareOrPlaceLimitOrder` never submits an order unless `dryRun: false` is explicitly passed and credentials are configured for that exchange.
- **Strict IP whitelists and minimum permissions**: when enabling live orders on centralised exchanges, always lock every API key to strict IP whitelists and grant only the minimum permissions required (never enable withdrawals).
- **Hyperliquid agent wallets**: on Hyperliquid, use a dedicated Hyperliquid API (agent) wallet authorised only for trading, never your primary master wallet private key.
- See [SECURITY.md](./SECURITY.md) for reporting vulnerabilities.

## Verification (unit tests + live mainnet smoke test, zero keys)

```bash
npm install
npm run typecheck
npm run build
npm test
npm run smoke
```

`npm test` runs the deterministic zero-network `node:test` suite covering analytics, validation and tool factory options. `npm run smoke` runs live mainnet calls across all 10 exchanges (tickers, candles, order books, markets, Hyperliquid funding, all 4 analytics tools, dry-run orders) plus local validation, deduplication, guardrail and client-cache checks without any API keys.

## Troubleshooting

- **Timeout or geo-restriction on a specific exchange**: pass `exchanges: ["hyperliquid", "coinbase", "kraken"]` and adjust `timeoutMs` in `createCryptoMastraTools()`. Failed exchanges are reported in `errors` without blocking healthy venues.
- **Order rejected by guardrails**: raise `maxNotionalUsd` or `maxDistanceFromMidBps` explicitly only when your workflow requires larger orders or wider limit offsets.
- **Resetting cached SDK clients**: call `clearClientCache()` in long-lived test suites or after rotating network settings.

## Related repos

- [hyperliquid-api-mcp](https://github.com/harbourlark/hyperliquid-api-mcp) - Model Context Protocol server for Hyperliquid
- [crypto-exchange-mcp-server](https://github.com/harbourlark/crypto-exchange-mcp-server) - Multi-exchange MCP server across all 10 Siebly SDKs
- [crypto-ai-sdk-tools](https://github.com/harbourlark/crypto-ai-sdk-tools) - Vercel AI SDK tools across all 10 exchanges
- [crypto-openai-agent-tools](https://github.com/harbourlark/crypto-openai-agent-tools) - OpenAI Agents SDK (`@openai/agents`) tools across all 10 exchanges
- [crypto-langchain-tools](https://github.com/harbourlark/crypto-langchain-tools) - LangChain.js tools across all 10 exchanges
- [hyperliquid-viem-kit](https://github.com/harbourlark/hyperliquid-viem-kit) - Hyperliquid + viem TypeScript toolkit
- [siebly.io](https://siebly.io) / [siebly.com](https://siebly.com) / [docs.siebly.com](https://docs.siebly.com/)

## Licence

MIT
