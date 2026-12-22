import assert from "node:assert/strict";
import test from "node:test";
import {
  computeOrderBookImbalance,
  rankHyperliquidFundingExtremes,
  summariseCandles,
  summariseCrossExchangeSpread,
} from "../dist/analytics.js";
import {
  assertExchange,
  assertPositive,
  assertRange,
  assertSymbol,
  createCryptoMastraTools,
  resolveExchanges,
} from "../dist/index.js";

test("computeOrderBookImbalance classifies bid-heavy book and calculates spread", () => {
  const result = computeOrderBookImbalance(
    {
      exchange: "hyperliquid",
      market: "BTC-PERP",
      symbol: "BTC",
      bids: [
        { price: 100_000, size: 3 },
        { price: 99_990, size: 2 },
      ],
      asks: [
        { price: 100_020, size: 1 },
        { price: 100_030, size: 1 },
      ],
      latencyMs: 12,
      timestampMs: 1_700_000_000_000,
    },
    2,
  );

  assert.equal(result.exchange, "hyperliquid");
  assert.equal(result.levelsAnalysed, 2);
  assert.equal(result.midPrice, 100_010);
  assert.equal(result.spreadBps, 2);
  assert.equal(result.bidBaseVolume, 5);
  assert.equal(result.askBaseVolume, 2);
  assert.equal(result.bias, "bid-heavy");
  assert.ok(result.notionalImbalance > 0.4);
  assert.ok(result.bidShare > 0.7);
});

test("computeOrderBookImbalance rejects invalid levels or empty books", () => {
  assert.throws(
    () =>
      computeOrderBookImbalance(
        {
          exchange: "binance",
          market: "BTCUSDT",
          symbol: "BTC",
          bids: [],
          asks: [{ price: 100, size: 1 }],
          latencyMs: 1,
          timestampMs: 1,
        },
        5,
      ),
    /missing top-of-book/,
  );

  assert.throws(
    () =>
      computeOrderBookImbalance(
        {
          exchange: "binance",
          market: "BTCUSDT",
          symbol: "BTC",
          bids: [{ price: 100, size: 1 }],
          asks: [{ price: 101, size: 1 }],
          latencyMs: 1,
          timestampMs: 1,
        },
        0,
      ),
    /positive integer/,
  );
});

test("summariseCrossExchangeSpread computes median, dispersion and crossed spread", () => {
  const summary = summariseCrossExchangeSpread("BTC", [
    { exchange: "hyperliquid", market: "BTC-PERP", bestBid: 100_040, bestAsk: 100_050, midPrice: 100_045, spreadBps: 1, latencyMs: 10 },
    { exchange: "binance", market: "BTCUSDT", bestBid: 100_000, bestAsk: 100_010, midPrice: 100_005, spreadBps: 1, latencyMs: 12 },
    { exchange: "coinbase", market: "BTC-USD", bestBid: 100_010, bestAsk: 100_030, midPrice: 100_020, spreadBps: 2, latencyMs: 15 },
  ]);

  assert.equal(summary.venueCount, 3);
  assert.equal(summary.lowestAsk.exchange, "binance");
  assert.equal(summary.highestBid.exchange, "hyperliquid");
  assert.equal(summary.medianMid, 100_020);
  assert.equal(summary.midDispersionBps, 4);
  assert.equal(summary.crossedSpreadBps, 3);
  assert.equal(summary.tightestVenueSpread.exchange, "hyperliquid");
  assert.equal(summary.widestVenueSpread.exchange, "coinbase");
});

test("summariseCandles sorts chronologically and calculates VWAP and volatility", () => {
  const summary = summariseCandles([
    {
      exchange: "okx",
      symbol: "ETH",
      interval: "1h",
      timestamp: 3_600_000 * 3,
      isoTime: "2026-12-22T03:00:00.000Z",
      open: 3_100,
      high: 3_200,
      low: 3_050,
      close: 3_150,
      volume: 20,
    },
    {
      exchange: "okx",
      symbol: "ETH",
      interval: "1h",
      timestamp: 3_600_000 * 1,
      isoTime: "2026-12-22T01:00:00.000Z",
      open: 3_000,
      high: 3_060,
      low: 2_980,
      close: 3_040,
      volume: 10,
    },
    {
      exchange: "okx",
      symbol: "ETH",
      interval: "1h",
      timestamp: 3_600_000 * 2,
      isoTime: "2026-12-22T02:00:00.000Z",
      open: 3_040,
      high: 3_120,
      low: 3_020,
      close: 3_100,
      volume: 15,
    },
  ]);

  assert.equal(summary.count, 3);
  assert.equal(summary.open, 3_000);
  assert.equal(summary.close, 3_150);
  assert.equal(summary.high, 3_200);
  assert.equal(summary.low, 2_980);
  assert.equal(summary.change, 150);
  assert.equal(summary.changePct, 5);
  assert.equal(summary.totalVolume, 45);
  assert.ok(summary.vwap > 3_050 && summary.vwap < 3_150);
  assert.ok(summary.realisedVolatilityBps > 0);
});

test("rankHyperliquidFundingExtremes ranks positive and negative extremes", () => {
  const ranked = rankHyperliquidFundingExtremes(
    [
      { coin: "BTC", midPrice: 100_000, markPrice: 100_000, oraclePrice: 99_990, fundingRate1h: 0.0001, fundingRateAnnualisedPct: 87.6, openInterest: 1000, dayNotionalVolumeUsd: 1e9 },
      { coin: "SOL", midPrice: 200, markPrice: 200, oraclePrice: 200.1, fundingRate1h: -0.0002, fundingRateAnnualisedPct: -175.2, openInterest: 500, dayNotionalVolumeUsd: 5e8 },
      { coin: "ETH", midPrice: 3_000, markPrice: 3_000, oraclePrice: 2_999, fundingRate1h: 0.00005, fundingRateAnnualisedPct: 43.8, openInterest: 800, dayNotionalVolumeUsd: 7e8 },
    ],
    2,
  );

  assert.equal(ranked.universeCount, 3);
  assert.equal(ranked.positiveCount, 2);
  assert.equal(ranked.negativeCount, 1);
  assert.equal(ranked.highestPositive[0]?.coin, "BTC");
  assert.equal(ranked.mostNegative[0]?.coin, "SOL");
  assert.equal(ranked.averageAnnualisedPct, -14.6);
});

test("validation helpers and createCryptoMastraTools option flags", () => {
  assert.equal(assertSymbol(" btc-perp "), "BTC");
  assert.throws(() => assertSymbol("   "), /non-empty/);
  assert.equal(assertExchange("hyperliquid"), "hyperliquid");
  assert.throws(() => assertExchange("unknown"), /Unknown exchange/);
  assert.equal(assertPositive(12.5, "size"), 12.5);
  assert.throws(() => assertPositive(0, "size"), /positive/);
  assert.equal(assertRange(10, 1, 50, "depth"), 10);
  assert.throws(() => assertRange(0, 1, 50, "depth"), /between/);
  assert.deepEqual(resolveExchanges(["hyperliquid", "binance", "hyperliquid"]), ["hyperliquid", "binance"]);

  const allTools = createCryptoMastraTools();
  assert.equal(Object.keys(allTools).length, 10);
  assert.ok("analyseCryptoOrderbookImbalance" in allTools);
  assert.ok("analyseCrossExchangeSpread" in allTools);
  assert.ok("analyseHyperliquidFundingExtremes" in allTools);
  assert.ok("analyseCryptoCandles" in allTools);
  assert.ok("prepareOrPlaceLimitOrder" in allTools);

  const noAnalytics = createCryptoMastraTools({ includeAnalyticsTools: false });
  assert.equal(Object.keys(noAnalytics).length, 6);

  const readOnly = createCryptoMastraTools({ includeOrderTool: false });
  assert.equal(Object.keys(readOnly).length, 9);

  const coreOnly = createCryptoMastraTools({ includeOrderTool: false, includeAnalyticsTools: false });
  assert.equal(Object.keys(coreOnly).length, 5);
});
