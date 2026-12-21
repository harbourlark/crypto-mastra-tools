# Changelog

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
