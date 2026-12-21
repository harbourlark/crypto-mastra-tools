import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { fetchCandles } from "./candles.js";
import { inspectBase, searchMarkets } from "./markets.js";
import { fetchExchangeOrderBook, fetchHyperliquidPerps } from "./orderbook.js";
import { placeLimitOrder, type PlaceLimitOrderOptions } from "./orders.js";
import { bookToTicker, fetchTicker } from "./ticker.js";
import { ALL_EXCHANGES, INTERVALS, type ExchangeId, type ExchangeTicker } from "./types.js";
import { assertPositive, resolveExchanges, withTimeout } from "./validation.js";

const DEFAULT_TIMEOUT_MS = 12_000;

const exchangeSchema = z.enum(ALL_EXCHANGES).describe("Exchange id.");

const symbolSchema = z
  .string()
  .trim()
  .min(1)
  .describe("Base asset, for example BTC, ETH or SOL. Quote suffixes such as USDT or -PERP are stripped.");

const exchangesSchema = z.array(exchangeSchema).optional().describe("Subset of exchanges. Omit for the configured defaults.");

export interface MarketToolOptions {
  /** Default exchanges queried when the caller omits exchanges. Defaults to all 10 active Siebly exchanges. */
  exchanges?: readonly ExchangeId[];
  /** Per-exchange network timeout in milliseconds. Defaults to 12000. */
  timeoutMs?: number;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function resolveOptions(options: MarketToolOptions = {}): { exchanges: ExchangeId[]; timeoutMs: number } {
  const exchanges = resolveExchanges(options.exchanges);
  const timeoutMs = assertPositive(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, "timeoutMs");
  return { exchanges, timeoutMs };
}

export function createTickerTool(options: MarketToolOptions = {}) {
  const defaults = resolveOptions(options);
  return createTool({
    id: "getCryptoTicker",
    description:
      "Live best bid, best ask, mid price and spread (bps) for a crypto asset across Hyperliquid, Binance, Bybit, OKX, Bitget, KuCoin, Gate.io, Coinbase, Kraken and HTX.",
    inputSchema: z.object({ symbol: symbolSchema, exchanges: exchangesSchema }),
    execute: async ({ symbol, exchanges }) => {
      const targets = resolveExchanges(exchanges, defaults.exchanges);
      const settled = await Promise.allSettled(
        targets.map((ex) => withTimeout(fetchTicker(ex, symbol), defaults.timeoutMs, ex)),
      );
      const tickers: ExchangeTicker[] = [];
      const errors: { exchange: ExchangeId; message: string }[] = [];
      settled.forEach((s, i) => {
        const exchange = targets[i];
        if (!exchange) return;
        if (s.status === "fulfilled") tickers.push(s.value);
        else errors.push({ exchange, message: errorMessage(s.reason) });
      });
      return { symbol, tickers, errors };
    },
  });
}

export function createOrderBookTool(options: MarketToolOptions = {}) {
  const defaults = resolveOptions(options);
  return createTool({
    id: "getCryptoOrderbook",
    description: "Live L2 order book (bids, asks, mid and spread) for one asset on one of 10 exchanges.",
    inputSchema: z.object({
      exchange: exchangeSchema,
      symbol: symbolSchema,
      depth: z.number().int().min(1).max(50).optional().describe("Levels per side. Defaults to 10."),
    }),
    execute: async ({ exchange, symbol, depth }) => {
      const levels = depth ?? 10;
      const book = await withTimeout(
        fetchExchangeOrderBook(exchange, symbol, levels),
        defaults.timeoutMs,
        exchange,
      );
      const ticker = bookToTicker(book);
      return {
        exchange,
        market: book.market,
        midPrice: ticker.midPrice,
        spreadBps: ticker.spreadBps,
        bids: book.bids.slice(0, levels),
        asks: book.asks.slice(0, levels),
        latencyMs: book.latencyMs,
      };
    },
  });
}

export function createCandlesTool(options: MarketToolOptions = {}) {
  const defaults = resolveOptions(options);
  return createTool({
    id: "getCryptoCandles",
    description: "Live OHLCV candles for one asset on one of 10 exchanges.",
    inputSchema: z.object({
      exchange: exchangeSchema,
      symbol: symbolSchema,
      interval: z.enum(INTERVALS).optional().describe("Candle interval. Defaults to 1h."),
      limit: z.number().int().min(1).max(200).optional().describe("Number of candles. Defaults to 24."),
    }),
    execute: async ({ exchange, symbol, interval, limit }) => {
      const resolved = interval ?? "1h";
      const candles = await withTimeout(
        fetchCandles({ exchange, symbol, interval: resolved, limit: limit ?? 24 }),
        defaults.timeoutMs,
        exchange,
      );
      return { exchange, symbol, interval: resolved, candles };
    },
  });
}

export function createMarketsTool(options: MarketToolOptions = {}) {
  const defaults = resolveOptions(options);
  return createTool({
    id: "getCryptoMarkets",
    description:
      "Live market and instrument lookup (symbol, status, tick size, step size, minimum size, max leverage) across 10 exchanges. Use base for one primary market per exchange, or query for a free-text search.",
    inputSchema: z.object({
      base: z.string().optional().describe("Base asset to inspect, for example BTC. Omit to search instead."),
      query: z.string().optional().describe("Free-text symbol search, used when base is omitted."),
      exchanges: exchangesSchema,
      limit: z.number().int().min(1).max(100).optional().describe("Maximum markets returned. Defaults to 20."),
    }),
    execute: async ({ base, query, exchanges, limit }) => {
      const max = limit ?? 20;
      const targets = resolveExchanges(exchanges, defaults.exchanges);
      const marketOptions = { exchanges: targets, timeoutMs: defaults.timeoutMs };
      const result = base
        ? await inspectBase(base, marketOptions)
        : await searchMarkets(query ?? "", { ...marketOptions, limit: max });
      return { ...result, markets: result.markets.slice(0, max) };
    },
  });
}

export function createHyperliquidFundingTool(options: MarketToolOptions = {}) {
  const defaults = resolveOptions(options);
  return createTool({
    id: "getHyperliquidFunding",
    description:
      "Live Hyperliquid perpetual funding rates (hourly and annualised), open interest, mark, oracle and mid prices, sorted by 24h notional volume.",
    inputSchema: z.object({
      coins: z.array(z.string()).optional().describe('Coins to include, for example ["BTC", "ETH"]. Omit for the top markets.'),
      limit: z.number().int().min(1).max(100).optional().describe("Maximum perps returned. Defaults to 15."),
    }),
    execute: async ({ coins, limit }) => ({
      perps: await withTimeout(fetchHyperliquidPerps(coins, limit ?? 15), defaults.timeoutMs, "hyperliquid"),
    }),
  });
}

export function createLimitOrderTool(options: PlaceLimitOrderOptions = {}) {
  return createTool({
    id: "prepareOrPlaceLimitOrder",
    description:
      "Validates a limit order against the live mid price and a USD notional cap. With dryRun true or omitted (the default) it returns the typed SDK request without sending it. With dryRun false and credentials configured it submits the order via the Siebly SDK.",
    inputSchema: z.object({
      exchange: exchangeSchema,
      symbol: symbolSchema,
      side: z.enum(["buy", "sell"]),
      size: z.number().positive().describe("Order size in base asset units."),
      price: z.number().positive().describe("Limit price in quote units."),
      dryRun: z.boolean().optional().describe("Omit or true to prepare only. False submits when credentials exist."),
    }),
    execute: async ({ dryRun, ...input }) => placeLimitOrder({ ...input, dryRun: dryRun ?? true }, options),
  });
}

export interface CryptoMastraToolsOptions extends PlaceLimitOrderOptions, MarketToolOptions {
  /** Include prepareOrPlaceLimitOrder. Defaults to true; the tool itself still defaults to dry run. */
  includeOrderTool?: boolean;
}

function createReadOnlyTools(options: MarketToolOptions = {}) {
  return {
    getCryptoTicker: createTickerTool(options),
    getCryptoOrderbook: createOrderBookTool(options),
    getCryptoCandles: createCandlesTool(options),
    getCryptoMarkets: createMarketsTool(options),
    getHyperliquidFunding: createHyperliquidFundingTool(options),
  };
}

export type CryptoMarketDataTools = ReturnType<typeof createReadOnlyTools>;
export type CryptoMastraTools = CryptoMarketDataTools & { prepareOrPlaceLimitOrder: ReturnType<typeof createLimitOrderTool> };

/** Creates the Mastra toolset, ready for new Agent({ tools }). */
export function createCryptoMastraTools(options: CryptoMastraToolsOptions & { includeOrderTool: false }): CryptoMarketDataTools;
export function createCryptoMastraTools(options?: CryptoMastraToolsOptions): CryptoMastraTools;
export function createCryptoMastraTools(options: CryptoMastraToolsOptions = {}): CryptoMarketDataTools | CryptoMastraTools {
  const { includeOrderTool = true, exchanges, timeoutMs, ...orderOptions } = options;
  const tools = createReadOnlyTools({ exchanges, timeoutMs });
  return includeOrderTool ? { ...tools, prepareOrPlaceLimitOrder: createLimitOrderTool(orderOptions) } : tools;
}

export const DEFAULT_INSTRUCTIONS =
  "You answer questions about live crypto market data on Hyperliquid, Binance, Bybit, OKX, Bitget, KuCoin, Gate.io, Coinbase, Kraken and HTX. Always call a tool for prices, books, candles, markets or funding instead of guessing. Orders are prepared as dry runs unless the user explicitly asks to submit and credentials are configured. Do not give investment advice.";
