import type {
  Candle,
  CandleInterval,
  ExchangeId,
  ExchangeTicker,
  HyperliquidPerpSnapshot,
  NormalizedOrderBook,
} from "./types.js";

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export interface OrderBookImbalance {
  exchange: ExchangeId;
  market: string;
  symbol: string;
  levelsAnalysed: number;
  bestBid: number;
  bestAsk: number;
  midPrice: number;
  spreadBps: number;
  bidBaseVolume: number;
  askBaseVolume: number;
  bidNotionalUsd: number;
  askNotionalUsd: number;
  /** Signed imbalance in [-1, 1]: positive means bid-heavy, negative means ask-heavy. */
  notionalImbalance: number;
  /** Ratio of bid notional to total notional in [0, 1]. */
  bidShare: number;
  bias: "bid-heavy" | "ask-heavy" | "balanced";
}

export function computeOrderBookImbalance(
  book: NormalizedOrderBook,
  levels = 10,
): OrderBookImbalance {
  if (!Number.isInteger(levels) || levels < 1) {
    throw new Error(`levels must be a positive integer (received ${levels})`);
  }
  const bids = book.bids.slice(0, levels);
  const asks = book.asks.slice(0, levels);
  const bestBid = bids[0]?.price ?? 0;
  const bestAsk = asks[0]?.price ?? 0;
  if (bestBid <= 0 || bestAsk <= 0) {
    throw new Error(`${book.exchange} ${book.market} order book is missing top-of-book levels`);
  }

  const midPrice = (bestBid + bestAsk) / 2;
  const spreadBps = ((bestAsk - bestBid) / midPrice) * 10_000;

  let bidBaseVolume = 0;
  let askBaseVolume = 0;
  let bidNotionalUsd = 0;
  let askNotionalUsd = 0;

  for (const level of bids) {
    bidBaseVolume += level.size;
    bidNotionalUsd += level.price * level.size;
  }
  for (const level of asks) {
    askBaseVolume += level.size;
    askNotionalUsd += level.price * level.size;
  }

  const totalNotional = bidNotionalUsd + askNotionalUsd;
  const notionalImbalance = totalNotional > 0 ? (bidNotionalUsd - askNotionalUsd) / totalNotional : 0;
  const bidShare = totalNotional > 0 ? bidNotionalUsd / totalNotional : 0.5;
  const bias: OrderBookImbalance["bias"] =
    notionalImbalance > 0.1 ? "bid-heavy" : notionalImbalance < -0.1 ? "ask-heavy" : "balanced";

  return {
    exchange: book.exchange,
    market: book.market,
    symbol: book.symbol,
    levelsAnalysed: Math.min(levels, Math.max(bids.length, asks.length)),
    bestBid,
    bestAsk,
    midPrice: round(midPrice, 6),
    spreadBps: round(spreadBps, 2),
    bidBaseVolume: round(bidBaseVolume, 6),
    askBaseVolume: round(askBaseVolume, 6),
    bidNotionalUsd: round(bidNotionalUsd, 2),
    askNotionalUsd: round(askNotionalUsd, 2),
    notionalImbalance: round(notionalImbalance, 4),
    bidShare: round(bidShare, 4),
    bias,
  };
}

export interface CrossExchangeSpreadSummary {
  symbol: string;
  venueCount: number;
  lowestAsk: { exchange: ExchangeId; market: string; price: number };
  highestBid: { exchange: ExchangeId; market: string; price: number };
  cheapestMid: { exchange: ExchangeId; price: number };
  richestMid: { exchange: ExchangeId; price: number };
  medianMid: number;
  midDispersionBps: number;
  /** Positive means highest bid across venues exceeds lowest ask (crossed book). */
  crossedSpreadBps: number;
  tightestVenueSpread: { exchange: ExchangeId; spreadBps: number };
  widestVenueSpread: { exchange: ExchangeId; spreadBps: number };
}

export function summariseCrossExchangeSpread(
  symbol: string,
  tickers: readonly ExchangeTicker[],
): CrossExchangeSpreadSummary {
  if (tickers.length === 0) {
    throw new Error(`No tickers supplied for ${symbol}`);
  }

  let lowestAsk = tickers[0]!;
  let highestBid = tickers[0]!;
  let cheapestMid = tickers[0]!;
  let richestMid = tickers[0]!;
  let tightest = tickers[0]!;
  let widest = tickers[0]!;

  for (const t of tickers) {
    if (t.bestAsk < lowestAsk.bestAsk) lowestAsk = t;
    if (t.bestBid > highestBid.bestBid) highestBid = t;
    if (t.midPrice < cheapestMid.midPrice) cheapestMid = t;
    if (t.midPrice > richestMid.midPrice) richestMid = t;
    if (t.spreadBps < tightest.spreadBps) tightest = t;
    if (t.spreadBps > widest.spreadBps) widest = t;
  }

  const sortedMids = tickers.map((t) => t.midPrice).sort((a, b) => a - b);
  const middle = Math.floor(sortedMids.length / 2);
  const medianMid =
    sortedMids.length % 2 === 1
      ? sortedMids[middle]!
      : (sortedMids[middle - 1]! + sortedMids[middle]!) / 2;

  const midDispersionBps =
    medianMid > 0 ? ((richestMid.midPrice - cheapestMid.midPrice) / medianMid) * 10_000 : 0;
  const crossedSpreadBps =
    lowestAsk.bestAsk > 0 ? ((highestBid.bestBid - lowestAsk.bestAsk) / lowestAsk.bestAsk) * 10_000 : 0;

  return {
    symbol,
    venueCount: tickers.length,
    lowestAsk: { exchange: lowestAsk.exchange, market: lowestAsk.market, price: lowestAsk.bestAsk },
    highestBid: { exchange: highestBid.exchange, market: highestBid.market, price: highestBid.bestBid },
    cheapestMid: { exchange: cheapestMid.exchange, price: cheapestMid.midPrice },
    richestMid: { exchange: richestMid.exchange, price: richestMid.midPrice },
    medianMid: round(medianMid, 6),
    midDispersionBps: round(midDispersionBps, 2),
    crossedSpreadBps: round(crossedSpreadBps, 2),
    tightestVenueSpread: { exchange: tightest.exchange, spreadBps: tightest.spreadBps },
    widestVenueSpread: { exchange: widest.exchange, spreadBps: widest.spreadBps },
  };
}

export interface CandleSummary {
  exchange: ExchangeId;
  symbol: string;
  interval: CandleInterval;
  count: number;
  fromIso: string;
  toIso: string;
  open: number;
  close: number;
  high: number;
  low: number;
  change: number;
  changePct: number;
  totalVolume: number;
  vwap: number;
  averageRangeBps: number;
  /** Sample standard deviation of bar-to-bar log returns in basis points. */
  realisedVolatilityBps: number;
}

export function summariseCandles(candles: readonly Candle[]): CandleSummary {
  if (candles.length === 0) {
    throw new Error("At least one candle is required to compute a summary");
  }

  const ordered = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const first = ordered[0]!;
  const last = ordered[ordered.length - 1]!;

  let high = -Infinity;
  let low = Infinity;
  let totalVolume = 0;
  let vwapNumerator = 0;
  let rangeBpsSum = 0;

  for (const c of ordered) {
    if (c.high > high) high = c.high;
    if (c.low < low) low = c.low;
    const typical = (c.high + c.low + c.close) / 3;
    totalVolume += c.volume;
    vwapNumerator += typical * c.volume;
    rangeBpsSum += c.open > 0 ? ((c.high - c.low) / c.open) * 10_000 : 0;
  }

  const logReturns: number[] = [];
  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1]!.close;
    const curr = ordered[i]!.close;
    if (prev > 0 && curr > 0) logReturns.push(Math.log(curr / prev));
  }

  let realisedVolatilityBps = 0;
  if (logReturns.length >= 2) {
    const mean = logReturns.reduce((acc, r) => acc + r, 0) / logReturns.length;
    const variance = logReturns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (logReturns.length - 1);
    realisedVolatilityBps = Math.sqrt(variance) * 10_000;
  }

  const change = last.close - first.open;
  const changePct = first.open > 0 ? (change / first.open) * 100 : 0;
  const vwap = totalVolume > 0 ? vwapNumerator / totalVolume : last.close;

  return {
    exchange: first.exchange,
    symbol: first.symbol,
    interval: first.interval,
    count: ordered.length,
    fromIso: first.isoTime,
    toIso: last.isoTime,
    open: first.open,
    close: last.close,
    high,
    low,
    change: round(change, 6),
    changePct: round(changePct, 4),
    totalVolume: round(totalVolume, 6),
    vwap: round(vwap, 6),
    averageRangeBps: round(rangeBpsSum / ordered.length, 2),
    realisedVolatilityBps: round(realisedVolatilityBps, 2),
  };
}

export interface HyperliquidFundingExtremes {
  universeCount: number;
  positiveCount: number;
  negativeCount: number;
  averageAnnualisedPct: number;
  highestPositive: HyperliquidPerpSnapshot[];
  mostNegative: HyperliquidPerpSnapshot[];
}

export function rankHyperliquidFundingExtremes(
  perps: readonly HyperliquidPerpSnapshot[],
  limit = 5,
): HyperliquidFundingExtremes {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error(`limit must be a positive integer (received ${limit})`);
  }

  let positiveCount = 0;
  let negativeCount = 0;
  let sumApr = 0;

  for (const p of perps) {
    if (p.fundingRate1h > 0) positiveCount++;
    else if (p.fundingRate1h < 0) negativeCount++;
    sumApr += p.fundingRateAnnualisedPct;
  }

  const highestPositive = [...perps]
    .sort((a, b) => b.fundingRate1h - a.fundingRate1h)
    .slice(0, limit);
  const mostNegative = [...perps]
    .sort((a, b) => a.fundingRate1h - b.fundingRate1h)
    .slice(0, limit);

  return {
    universeCount: perps.length,
    positiveCount,
    negativeCount,
    averageAnnualisedPct: perps.length > 0 ? round(sumApr / perps.length, 2) : 0,
    highestPositive,
    mostNegative,
  };
}
