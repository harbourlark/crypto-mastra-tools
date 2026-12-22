# Changelog

## 0.2.0 - 2026-12-22

- Added pure zero-network `crypto-mastra-tools/analytics` subpath export (`computeOrderBookImbalance`, `summariseCrossExchangeSpread`, `summariseCandles`, `rankHyperliquidFundingExtremes`).
- Added 4 new Mastra `createTool()` analytics tools (`analyseCryptoOrderbookImbalance`, `analyseCrossExchangeSpread`, `analyseHyperliquidFundingExtremes`, `analyseCryptoCandles`), bringing the default toolset to 10 tools with `includeAnalyticsTools` toggle on `createCryptoMastraTools`.
- Added deterministic `node:test` unit test suite (`test/analytics.test.mjs`) wired into `npm test`, `prepublishOnly`, and Node 20/22 CI.
- Extended live mainnet `npm run smoke` to verify all 4 analytics tools alongside all 10 active Siebly exchanges.
- Exported validation helpers from the package entry point and refreshed `README.md`.

## 0.1.1 - 2026-12-21

- Added `src/clients.ts` lazy per-exchange Siebly REST client cache (`getPublicClient`, `getHtxFuturesClient`, `clearClientCache`) across order books, candles and markets.
- Added `src/validation.ts` input validation (`assertSymbol`, `assertExchange`, `resolveExchanges` deduplication, `assertRange`, `assertPositive`, `withTimeout`) wired into tools, data helpers and order guardrails.
- Added `MarketToolOptions` (`exchanges` and `timeoutMs`) to `createCryptoMastraTools` and individual tool factories without breaking existing callers.
- Fixed stale credentials error message in `src/orders.ts` to reference `createCryptoMastraTools({ credentials })`.
- Updated `package.json` with `author`, `exports`, `prepublishOnly`, clean `files` list (excluding `dist/examples`), and expanded keywords.
- Expanded live mainnet `npm run smoke` with client-cache, deduplication, input-rejection and order-guardrail checks.
- Expanded `README.md` and added `SECURITY.md`, `CONTRIBUTING.md`, and `CHANGELOG.md`.

## 0.1.0 - 2026-12-20

- Initial release: Mastra (`@mastra/core`) tools for live crypto market data, Hyperliquid perpetual funding, and dry-run-by-default limit orders across 10 exchanges via Siebly SDKs.
