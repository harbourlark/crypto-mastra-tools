# Security Policy

## API key and wallet hygiene

- Public market data tools (`getCryptoTicker`, `getCryptoOrderbook`, `getCryptoCandles`, `getCryptoMarkets`, `getHyperliquidFunding`) require no credentials.
- `prepareOrPlaceLimitOrder` defaults to `dryRun: true` and enforces both `maxNotionalUsd` and `maxDistanceFromMidBps` guardrails.
- When configuring exchange API keys for live order submission, always enforce strict IP whitelists and grant only the minimum permissions required for the intended operation (never enable withdrawals).
- On Hyperliquid, use a dedicated API (agent) wallet restricted to trading rather than your master wallet private key.
- Never commit `.env` files, private keys, or API secrets to source control.

## Reporting a vulnerability

Please open a private security advisory on GitHub or report the issue via https://github.com/harbourlark/crypto-mastra-tools/security/advisories/new without posting exploit details or live credentials publicly.
