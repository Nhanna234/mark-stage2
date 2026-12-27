/**
 * Causal rolling indicators.
 *
 * Every function here is CAUSAL: the value at index i depends only on
 * values[0..i]. This is what makes historical (backtest) screening
 * point-in-time: a value computed on the full history at day i is identical
 * to the value computed on a history truncated at day i. Tests enforce this.
 */

export type RangeBasis = "intraday" | "close";

export interface DailyBar {
  /** Trading session date, YYYY-MM-DD (ascending order in any array). */
  date: string;
  /** Adjusted open/high/low/close (see ASSUMPTIONS.md, "OHLC adjustment"). */
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** Simple moving average over `window` values. NaN until the window is full. */
export function rollingSma(values: ArrayLike<number>, window: number): Float64Array {
  if (!Number.isInteger(window) || window < 1) {
    throw new RangeError(`window must be a positive integer, got ${window}`);
  }
  const n = values.length;
  const out = new Float64Array(n).fill(Number.NaN);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += values[i];
    if (i >= window) sum -= values[i - window];
    if (i >= window - 1) out[i] = sum / window;
  }
  return out;
}

/**
 * Rolling max or min over the trailing `window` values (monotonic deque,
 * O(n)). NaN until the window is full.
 */
export function rollingExtreme(
  values: ArrayLike<number>,
  window: number,
  mode: "max" | "min",
): Float64Array {
  if (!Number.isInteger(window) || window < 1) {
    throw new RangeError(`window must be a positive integer, got ${window}`);
  }
  const n = values.length;
  const out = new Float64Array(n).fill(Number.NaN);
  const deque = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) {
    // Drop candidates that can never again be the window's extreme.
    while (tail > head) {
      const last = values[deque[tail - 1]];
      const dominated = mode === "max" ? last <= values[i] : last >= values[i];
      if (!dominated) break;
      tail--;
    }
    deque[tail++] = i;
    // Drop the front index once it has left the trailing window.
    while (deque[head] <= i - window) head++;
    if (i >= window - 1) out[i] = values[deque[head]];
  }
  return out;
}

export interface Indicators {
  sma50: Float64Array;
  sma150: Float64Array;
  sma200: Float64Array;
  /** 52-week (252 trading session) high, including the current session. */
  high52: Float64Array;
  /** 52-week (252 trading session) low, including the current session. */
  low52: Float64Array;
}

export const SMA_SHORT = 50;
export const SMA_MID = 150;
export const SMA_LONG = 200;
export const TRADING_DAYS_52W = 252;

/**
 * Compute every indicator the Trend Template needs for one security.
 * Cache the result per (symbol, basis) and reuse it across backtest runs.
 */
export function computeIndicators(
  bars: readonly DailyBar[],
  basis: RangeBasis = "intraday",
): Indicators {
  const closes = Float64Array.from(bars, (b) => b.close);
  const highs = basis === "intraday" ? Float64Array.from(bars, (b) => b.high) : closes;
  const lows = basis === "intraday" ? Float64Array.from(bars, (b) => b.low) : closes;
  return {
    sma50: rollingSma(closes, SMA_SHORT),
    sma150: rollingSma(closes, SMA_MID),
    sma200: rollingSma(closes, SMA_LONG),
    high52: rollingExtreme(highs, TRADING_DAYS_52W, "max"),
    low52: rollingExtreme(lows, TRADING_DAYS_52W, "min"),
  };
}
