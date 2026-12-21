# Contributing

Contributions and bug reports are welcome.

## Development setup

```bash
npm install
npm run typecheck
npm run build
npm run smoke
```

## Guidelines

- Keep all exchange calls routed through the official Siebly SDKs (`@siebly/hyperliquid-api`, `binance`, `bybit-api`, `okx-api`, `bitget-api`, `kucoin-api`, `gateio-api`, `coinbase-api`, `@siebly/kraken-api`, `@siebly/htx-api`). Do not hardcode exchange REST/WebSocket URLs or raw `fetch()` calls.
- Reuse exported Siebly SDK types cleanly without unsafe type casts.
- Run `npm run typecheck && npm run build && npm run smoke` before opening a pull request.
