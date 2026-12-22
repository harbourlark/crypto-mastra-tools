import {
  ALL_EXCHANGES,
  clearClientCache,
  createCryptoMastraTools,
  fetchCandles,
  fetchExchangeOrderBook,
  getPublicClient,
  placeLimitOrder,
  type ExchangeId,
} from "../index.js";

let failures = 0;

function check(label: string, ok: boolean, detail: string) {
  console.log((ok ? "PASS" : "FAIL") + " " + label + " - " + detail);
  if (!ok) failures++;
}

async function checkRejects(label: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    check(label, false, "expected rejection but resolved");
  } catch (err) {
    check(label, true, "rejected as expected: " + message(err));
  }
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function run<T, I>(tool: { execute?: (input: I, ctx: Record<string, never>) => Promise<unknown> }, input: I): Promise<T> {
  if (!tool.execute) throw new Error("Tool missing execute()");
  return (await tool.execute(input, {})) as T;
}

const tools = createCryptoMastraTools();

type TickerResult = {
  symbol: string;
  tickers: { exchange: ExchangeId; market: string; midPrice: number; spreadBps: number }[];
  errors: { exchange: ExchangeId; message: string }[];
};
type CandleResult = { candles: { close: number }[] };
type BookResult = { market: string; midPrice: number; spreadBps: number; bids: unknown[]; asks: unknown[] };
type MarketsResult = { markets: { exchange: ExchangeId; symbol: string }[]; errors: { exchange: ExchangeId; message: string }[] };
type FundingResult = { perps: { coin: string; markPrice: number; fundingRateAnnualisedPct: number; openInterest: number }[] };
type OrderResult = { dryRun: boolean; notionalUsd: number; distanceFromMidBps: number };

// 1. Live mainnet zero-key checks across all 10 exchanges
const ticker = await run<TickerResult, Parameters<NonNullable<typeof tools.getCryptoTicker.execute>>[0]>(
  tools.getCryptoTicker,
  { symbol: "BTC" },
);
for (const t of ticker.tickers) {
  check("ticker " + t.exchange, t.midPrice > 0, t.market + " mid " + t.midPrice + " spread " + t.spreadBps + " bps");
}
for (const e of ticker.errors) check("ticker " + e.exchange, false, e.message);
console.log("getCryptoTicker: " + ticker.tickers.length + "/" + ALL_EXCHANGES.length + " exchanges");

let candleOk = 0;
for (const exchange of ALL_EXCHANGES) {
  try {
    const res = await run<CandleResult, Parameters<NonNullable<typeof tools.getCryptoCandles.execute>>[0]>(
      tools.getCryptoCandles,
      { exchange, symbol: "BTC", interval: "1h", limit: 3 },
    );
    const ok = res.candles.length > 0 && res.candles.every((c) => c.close > 0);
    if (ok) candleOk++;
    check("candles " + exchange, ok, res.candles.length + " candles, last close " + res.candles.at(-1)?.close);
  } catch (err) {
    check("candles " + exchange, false, message(err));
  }
}
console.log("getCryptoCandles: " + candleOk + "/" + ALL_EXCHANGES.length + " exchanges");

for (const exchange of ["hyperliquid", "binance"] as const) {
  const book = await run<BookResult, Parameters<NonNullable<typeof tools.getCryptoOrderbook.execute>>[0]>(
    tools.getCryptoOrderbook,
    { exchange, symbol: "ETH", depth: 5 },
  );
  check("orderbook " + exchange, book.bids.length > 0 && book.asks.length > 0, book.market + " mid " + book.midPrice + " spread " + book.spreadBps + " bps");
}

const markets = await run<MarketsResult, Parameters<NonNullable<typeof tools.getCryptoMarkets.execute>>[0]>(
  tools.getCryptoMarkets,
  { base: "BTC" },
);
check("markets BTC", markets.markets.length > 0, markets.markets.length + " primary markets: " + markets.markets.map((m) => m.exchange + ":" + m.symbol).join(", "));

const funding = await run<FundingResult, Parameters<NonNullable<typeof tools.getHyperliquidFunding.execute>>[0]>(
  tools.getHyperliquidFunding,
  { coins: ["BTC", "ETH", "SOL"] },
);
for (const p of funding.perps) {
  check("funding " + p.coin, p.markPrice > 0, "mark " + p.markPrice + " funding " + p.fundingRateAnnualisedPct + "% APR OI " + p.openInterest);
}

for (const exchange of ["hyperliquid", "binance"] as const) {
  const mid = ticker.tickers.find((t) => t.exchange === exchange)?.midPrice ?? 0;
  const order = await run<OrderResult, Parameters<NonNullable<typeof tools.prepareOrPlaceLimitOrder.execute>>[0]>(
    tools.prepareOrPlaceLimitOrder,
    { exchange, symbol: "BTC", side: "buy", size: 0.0002, price: Math.round(mid * 0.97) },
  );
  check("limit order dry run " + exchange, order.dryRun === true, "notional " + order.notionalUsd + " USD, " + order.distanceFromMidBps + " bps from mid");
}

// 1b. Live mainnet analytics tool checks
type ImbalanceResult = { exchange: ExchangeId; levelsAnalysed: number; midPrice: number; bias: string; bidShare: number };
type SpreadResult = { summary: { venueCount: number; medianMid: number; midDispersionBps: number; crossedSpreadBps: number } };
type FundingExtremesResult = { universeCount: number; highestPositive: { coin: string }[]; mostNegative: { coin: string }[] };
type CandleSummaryResult = { count: number; vwap: number; changePct: number; realisedVolatilityBps: number };

const imbalance = await run<ImbalanceResult, Parameters<NonNullable<typeof tools.analyseCryptoOrderbookImbalance.execute>>[0]>(
  tools.analyseCryptoOrderbookImbalance,
  { exchange: "hyperliquid", symbol: "BTC", levels: 10 },
);
check(
  "analytics orderbook imbalance",
  imbalance.midPrice > 0 && imbalance.levelsAnalysed > 0,
  "hyperliquid BTC " + imbalance.bias + " (bidShare " + imbalance.bidShare + ")",
);

const spread = await run<SpreadResult, Parameters<NonNullable<typeof tools.analyseCrossExchangeSpread.execute>>[0]>(
  tools.analyseCrossExchangeSpread,
  { symbol: "BTC", exchanges: ["hyperliquid", "binance", "coinbase"] },
);
check(
  "analytics cross-exchange spread",
  spread.summary.venueCount === 3 && spread.summary.medianMid > 0,
  "median " + spread.summary.medianMid + " dispersion " + spread.summary.midDispersionBps + " bps",
);

const extremes = await run<FundingExtremesResult, Parameters<NonNullable<typeof tools.analyseHyperliquidFundingExtremes.execute>>[0]>(
  tools.analyseHyperliquidFundingExtremes,
  { universeLimit: 30, limit: 3 },
);
check(
  "analytics funding extremes",
  extremes.universeCount >= 3 && extremes.highestPositive.length === 3 && extremes.mostNegative.length === 3,
  "scanned " + extremes.universeCount + " perps, top positive " + extremes.highestPositive[0]?.coin + ", most negative " + extremes.mostNegative[0]?.coin,
);

const candleSummary = await run<CandleSummaryResult, Parameters<NonNullable<typeof tools.analyseCryptoCandles.execute>>[0]>(
  tools.analyseCryptoCandles,
  { exchange: "hyperliquid", symbol: "ETH", interval: "1h", limit: 12 },
);
check(
  "analytics candle summary",
  candleSummary.count >= 2 && candleSummary.vwap > 0,
  "ETH 1h (" + candleSummary.count + " bars) VWAP " + candleSummary.vwap + " change " + candleSummary.changePct + "%",
);

// 2. Local validation, deduplication, guardrail and client cache checks
const hlA = getPublicClient("hyperliquid");
const hlB = getPublicClient("hyperliquid");
clearClientCache();
const hlC = getPublicClient("hyperliquid");
check("client cache reuse + clear", hlA === hlB && hlA !== hlC, "reuses cached instance and resets on clearClientCache()");

const dedupeTools = createCryptoMastraTools({ exchanges: ["hyperliquid", "hyperliquid", "binance"], includeOrderTool: false });
const dedupeRes = await run<TickerResult, Parameters<NonNullable<typeof dedupeTools.getCryptoTicker.execute>>[0]>(
  dedupeTools.getCryptoTicker,
  { symbol: "BTC" },
);
check("exchange dedupe", dedupeRes.tickers.length === 2, "returned " + dedupeRes.tickers.length + " unique tickers");

await checkRejects("reject blank symbol", () => fetchExchangeOrderBook("hyperliquid", "   ", 5));
await checkRejects("reject unknown exchange", () => fetchExchangeOrderBook("unknown" as ExchangeId, "BTC", 5));
await checkRejects("reject invalid candle limit", () => fetchCandles({ exchange: "hyperliquid", symbol: "BTC", limit: 0 }));

const hlMid = ticker.tickers.find((t) => t.exchange === "hyperliquid")?.midPrice ?? 50_000;
await checkRejects("reject notional cap", () =>
  placeLimitOrder({ exchange: "hyperliquid", symbol: "BTC", side: "buy", size: 1, price: hlMid, dryRun: true }, { maxNotionalUsd: 100 }),
);
await checkRejects("reject distance guardrail", () =>
  placeLimitOrder({ exchange: "hyperliquid", symbol: "BTC", side: "buy", size: 0.0001, price: Math.round(hlMid * 0.5), dryRun: true }),
);

console.log(failures === 0 ? "ALL PASS" : failures + " FAILED");
if (failures > 0) process.exitCode = 1;
