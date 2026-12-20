import {
  ALL_EXCHANGES,
  createCryptoMastraTools,
  fetchHyperliquidPerps,
  inspectBase,
  placeLimitOrder,
  type Candle,
  type ExchangeId,
  type ExchangeTicker,
} from "../index.js";

// Live mainnet smoke test: every call goes through each Mastra tool's execute method.
let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log((ok ? "PASS " : "FAIL ") + label + ": " + detail);
}
function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

interface ExecutableTool<I> {
  execute?: (input: I) => Promise<unknown>;
}
// Tools are created without outputSchema, so results are typed by the caller from the library's own return types.
async function run<O, I>(tool: ExecutableTool<I>, input: I): Promise<O> {
  if (!tool.execute) throw new Error("Tool has no execute method");
  const out = await tool.execute(input);
  if (!out || typeof out !== "object") throw new Error("Tool returned no output");
  if ("error" in out && out.error === true) throw new Error("message" in out ? String(out.message) : "Tool error");
  return out as O;
}
type TickerResult = { tickers: ExchangeTicker[]; errors: { exchange: ExchangeId; message: string }[] };
type CandlesResult = { candles: Candle[] };
type BookResult = { market: string; midPrice: number; spreadBps: number; bids: unknown[]; asks: unknown[] };
type MarketsResult = Awaited<ReturnType<typeof inspectBase>>;
type FundingResult = { perps: Awaited<ReturnType<typeof fetchHyperliquidPerps>> };
type OrderResult = Awaited<ReturnType<typeof placeLimitOrder>>;

const tools = createCryptoMastraTools({ maxNotionalUsd: 50 });
const readOnly = createCryptoMastraTools({ includeOrderTool: false });
check("toolset", Object.keys(tools).length === 6 && Object.keys(readOnly).length === 5, Object.keys(tools).join(", "));

const ticker = await run<TickerResult, Parameters<NonNullable<typeof tools.getCryptoTicker.execute>>[0]>(tools.getCryptoTicker, { symbol: "BTC" });
for (const t of ticker.tickers) check("ticker " + t.exchange, t.midPrice > 0, t.market + " mid " + t.midPrice + " spread " + t.spreadBps + " bps (" + t.latencyMs + " ms)");
for (const e of ticker.errors) check("ticker " + e.exchange, false, e.message);
console.log("getCryptoTicker: " + ticker.tickers.length + "/" + ALL_EXCHANGES.length + " exchanges");

let candleOk = 0;
for (const exchange of ALL_EXCHANGES) {
  try {
    const res = await run<CandlesResult, Parameters<NonNullable<typeof tools.getCryptoCandles.execute>>[0]>(tools.getCryptoCandles, { exchange, symbol: "BTC", interval: "1h", limit: 5 });
    const ok = res.candles.length > 0;
    if (ok) candleOk++;
    check("candles " + exchange, ok, res.candles.length + " candles, last close " + res.candles.at(-1)?.close);
  } catch (err) {
    check("candles " + exchange, false, message(err));
  }
}
console.log("getCryptoCandles: " + candleOk + "/" + ALL_EXCHANGES.length + " exchanges");

for (const exchange of ["hyperliquid", "binance"] as const) {
  const book = await run<BookResult, Parameters<NonNullable<typeof tools.getCryptoOrderbook.execute>>[0]>(tools.getCryptoOrderbook, { exchange, symbol: "ETH", depth: 5 });
  check("orderbook " + exchange, book.bids.length > 0 && book.asks.length > 0, book.market + " mid " + book.midPrice + " spread " + book.spreadBps + " bps");
}

const markets = await run<MarketsResult, Parameters<NonNullable<typeof tools.getCryptoMarkets.execute>>[0]>(tools.getCryptoMarkets, { base: "BTC" });
check("markets BTC", markets.markets.length > 0, markets.markets.length + " primary markets: " + markets.markets.map((m) => m.exchange + ":" + m.symbol).join(", "));

const funding = await run<FundingResult, Parameters<NonNullable<typeof tools.getHyperliquidFunding.execute>>[0]>(tools.getHyperliquidFunding, { coins: ["BTC", "ETH", "SOL"] });
for (const p of funding.perps) check("funding " + p.coin, p.markPrice > 0, "mark " + p.markPrice + " funding " + p.fundingRateAnnualisedPct + "% APR OI " + p.openInterest);

for (const exchange of ["hyperliquid", "binance"] as const) {
  const mid = ticker.tickers.find((t) => t.exchange === exchange)?.midPrice ?? 0;
  const order = await run<OrderResult, Parameters<NonNullable<typeof tools.prepareOrPlaceLimitOrder.execute>>[0]>(tools.prepareOrPlaceLimitOrder, { exchange, symbol: "BTC", side: "buy", size: 0.0002, price: Math.round(mid * 0.97) });
  check("limit order dry run " + exchange, order.dryRun === true, "notional " + order.notionalUsd + " USD, " + order.distanceFromMidBps + " bps from mid");
}

console.log(failures === 0 ? "ALL PASS" : failures + " FAILED");
if (failures > 0) process.exitCode = 1;
