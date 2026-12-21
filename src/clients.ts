import { RestClient as HyperliquidClient } from "@siebly/hyperliquid-api";
import { MainClient as BinanceClient } from "binance";
import { RestClientV5 as BybitClient } from "bybit-api";
import { RestClient as OkxClient } from "okx-api";
import { RestClientV2 as BitgetClient } from "bitget-api";
import { SpotClient as KucoinSpotClient } from "kucoin-api";
import { RestClient as GateClient } from "gateio-api";
import { CBAdvancedTradeClient as CoinbaseClient } from "coinbase-api";
import { SpotClient as KrakenSpotClient } from "@siebly/kraken-api";
import {
  FuturesClient as HtxFuturesClient,
  SpotClient as HtxSpotClient,
} from "@siebly/htx-api";
import type { ExchangeId } from "./types.js";

export interface PublicClientMap {
  hyperliquid: HyperliquidClient;
  binance: BinanceClient;
  bybit: BybitClient;
  okx: OkxClient;
  bitget: BitgetClient;
  kucoin: KucoinSpotClient;
  gateio: GateClient;
  coinbase: CoinbaseClient;
  kraken: KrakenSpotClient;
  htx: HtxSpotClient;
}

const cache: Partial<PublicClientMap> = {};
let htxFuturesCache: HtxFuturesClient | undefined;

const FACTORIES: { [K in ExchangeId]: () => PublicClientMap[K] } = {
  hyperliquid: () => new HyperliquidClient(),
  binance: () => new BinanceClient(),
  bybit: () => new BybitClient(),
  okx: () => new OkxClient(),
  bitget: () => new BitgetClient(),
  kucoin: () => new KucoinSpotClient(),
  gateio: () => new GateClient(),
  coinbase: () => new CoinbaseClient(),
  kraken: () => new KrakenSpotClient(),
  htx: () => new HtxSpotClient(),
};

/** Returns a lazily created, cached public Siebly REST client for an exchange. */
export function getPublicClient<E extends ExchangeId>(exchange: E): PublicClientMap[E] {
  const existing = cache[exchange];
  if (existing) {
    return existing as PublicClientMap[E];
  }
  const created = FACTORIES[exchange]();
  cache[exchange] = created as never;
  return created;
}

/** Returns a lazily created, cached HTX public FuturesClient for linear swap klines. */
export function getHtxFuturesClient(): HtxFuturesClient {
  if (!htxFuturesCache) {
    htxFuturesCache = new HtxFuturesClient();
  }
  return htxFuturesCache;
}

/** Clears cached public Siebly REST clients. */
export function clearClientCache(): void {
  for (const key of Object.keys(cache) as ExchangeId[]) {
    delete cache[key];
  }
  htxFuturesCache = undefined;
}
