import { ALL_EXCHANGES, type ExchangeId } from "./types.js";

const EXCHANGE_SET = new Set<string>(ALL_EXCHANGES);

export function assertExchange(exchange: string): ExchangeId {
  if (!EXCHANGE_SET.has(exchange)) {
    throw new Error(`Unknown exchange "${exchange}". Expected one of: ${ALL_EXCHANGES.join(", ")}.`);
  }
  return exchange as ExchangeId;
}

export function resolveExchanges(
  exchanges?: readonly ExchangeId[],
  fallback: readonly ExchangeId[] = ALL_EXCHANGES,
): ExchangeId[] {
  const source = exchanges && exchanges.length > 0 ? exchanges : fallback;
  const seen = new Set<ExchangeId>();
  const resolved: ExchangeId[] = [];
  for (const ex of source) {
    const valid = assertExchange(ex);
    if (!seen.has(valid)) {
      seen.add(valid);
      resolved.push(valid);
    }
  }
  if (resolved.length === 0) {
    throw new Error("At least one exchange must be selected.");
  }
  return resolved;
}

export function assertSymbol(raw: string, field = "symbol"): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[-/_]?(USDT|USDC|USD|PERP)$/, "");
  if (!cleaned) {
    throw new Error(`${field} must be a non-empty asset symbol such as BTC, ETH or SOL.`);
  }
  return cleaned;
}

export function assertPositive(value: number, field: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${field} must be a finite positive number.`);
  }
  return value;
}

export function assertRange(value: number, min: number, max: number, field: string): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${field} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  assertPositive(timeoutMs, "timeoutMs");
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}
