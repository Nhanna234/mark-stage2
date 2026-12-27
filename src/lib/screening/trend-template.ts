/**
 * Mark Minervini's original eight-condition Trend Template.
 *
 * A stock qualifies only when all eight conditions pass. No other filter
 * (RSI, MACD, volume, relative strength) is applied here by design; the
 * spec forbids mandatory extra conditions. Extensions belong in a separate
 * module that composes with this one.
 *
 * All evaluation is point-in-time: evaluateAt(i) reads bars[0..i] only.
 */

import {
  computeIndicators,
  SMA_LONG,
  TRADING_DAYS_52W,
  type DailyBar,
  type Indicators,
  type RangeBasis,
} from "./indicators";

/** ~1 calendar month of trading sessions, used for the 200-day slope test. */
export const SLOPE_LOOKBACK_SESSIONS = 21;
/** Condition 7: price at least 30% above the 52-week low. */
export const MIN_GAIN_FROM_LOW = 0.3;
/** Condition 8: price within 25% of the 52-week high. */
export const MAX_DISTANCE_FROM_HIGH = 0.25;
/**
 * Minimum sessions needed before a result is valid. The 52-week window is the
 * binding constraint (252 sessions); the 200-day slope check needs 221.
 */
export const MIN_SESSIONS_REQUIRED = Math.max(TRADING_DAYS_52W, SMA_LONG + SLOPE_LOOKBACK_SESSIONS);

export const CONDITION_LABELS = [
  "Price above 150-day SMA",
  "Price above 200-day SMA",
  "150-day SMA above 200-day SMA",
  "200-day SMA rising vs about one month earlier",
  "50-day SMA above both 150-day and 200-day SMA",
  "Price above 50-day SMA",
  "Price at least 30% above 52-week low",
  "Price within 25% of 52-week high",
] as const;

export type EvaluationStatus = "evaluated" | "insufficient_history";

export interface ConditionResult {
  id: number;
  label: string;
  passed: boolean;
}

export interface TrendTemplateResult {
  status: EvaluationStatus;
  date: string;
  close: number;
  sma50: number;
  sma150: number;
  sma200: number;
  high52: number;
  low52: number;
  /** Percent below the 52-week high, e.g. 8.5 means 8.5% below. */
  distanceFromHighPct: number;
  /** Percent above the 52-week low, e.g. 42 means 42% above. */
  gainFromLowPct: number;
  conditions: ConditionResult[];
  conditionsPassed: number;
  qualified: boolean;
}

function insufficient(date: string): TrendTemplateResult {
  const nan = Number.NaN;
  return {
    status: "insufficient_history",
    date,
    close: nan,
    sma50: nan,
    sma150: nan,
    sma200: nan,
    high52: nan,
    low52: nan,
    distanceFromHighPct: nan,
    gainFromLowPct: nan,
    conditions: CONDITION_LABELS.map((label, idx) => ({ id: idx + 1, label, passed: false })),
    conditionsPassed: 0,
    qualified: false,
  };
}

/**
 * Evaluate the Trend Template using the session at `index` as "today".
 * Only bars[0..index] and indicators computed causally from them are used.
 */
export function evaluateAt(
  bars: readonly DailyBar[],
  indicators: Indicators,
  index: number,
): TrendTemplateResult {
  if (index < 0 || index >= bars.length) {
    throw new RangeError(`index ${index} outside bars (length ${bars.length})`);
  }
  const date = bars[index].date;
  // Not enough history for the 52-week window or the slope lookback.
  if (index < MIN_SESSIONS_REQUIRED - 1) return insufficient(date);

  const c = bars[index].close;
  const s50 = indicators.sma50[index];
  const s150 = indicators.sma150[index];
  const s200 = indicators.sma200[index];
  const s200Prev = indicators.sma200[index - SLOPE_LOOKBACK_SESSIONS];
  const hi = indicators.high52[index];
  const lo = indicators.low52[index];

  const values = [c, s50, s150, s200, s200Prev, hi, lo];
  if (values.some((v) => !Number.isFinite(v))) return insufficient(date);

  const passed = [
    c > s150,
    c > s200,
    s150 > s200,
    s200 > s200Prev,
    s50 > s150 && s50 > s200,
    c > s50,
    c >= lo * (1 + MIN_GAIN_FROM_LOW),
    c >= hi * (1 - MAX_DISTANCE_FROM_HIGH),
  ];

  const conditions: ConditionResult[] = CONDITION_LABELS.map((label, idx) => ({
    id: idx + 1,
    label,
    passed: passed[idx],
  }));
  const conditionsPassed = passed.filter(Boolean).length;

  return {
    status: "evaluated",
    date,
    close: c,
    sma50: s50,
    sma150: s150,
    sma200: s200,
    high52: hi,
    low52: lo,
    distanceFromHighPct: ((hi - c) / hi) * 100,
    gainFromLowPct: ((c - lo) / lo) * 100,
    conditions,
    conditionsPassed,
    qualified: conditionsPassed === CONDITION_LABELS.length,
  };
}

/** A security with its bars and precomputed indicators (cache these). */
export interface SecurityHistory {
  symbol: string;
  name: string;
  bars: DailyBar[];
  indicators: Indicators;
}

export function buildSecurityHistory(
  symbol: string,
  name: string,
  bars: DailyBar[],
  basis: RangeBasis = "intraday",
): SecurityHistory {
  return { symbol, name, bars, indicators: computeIndicators(bars, basis) };
}

/**
 * Find the last session on or before `date` (ISO YYYY-MM-DD).
 * Returns -1 if the security has no session on or before that date.
 * Binary search; ISO date strings compare correctly as plain strings.
 */
export function indexOnOrBefore(bars: readonly DailyBar[], date: string): number {
  let lo = 0;
  let hi = bars.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].date <= date) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

export interface ScreenRow extends TrendTemplateResult {
  symbol: string;
  name: string;
  /** Calendar days between the requested date and the bar actually used. */
  lagDays: number;
}

/**
 * Screen every security as of `date`. A security whose latest bar is more
 * than `maxLagDays` calendar days old is marked insufficient rather than
 * shown as current (so stale prices are never presented as today's).
 */
export function screenAsOf(
  histories: readonly SecurityHistory[],
  date: string,
  maxLagDays = 4,
): ScreenRow[] {
  const rows: ScreenRow[] = [];
  for (const h of histories) {
    const idx = indexOnOrBefore(h.bars, date);
    if (idx < 0) continue; // listed after this date: not part of the universe yet
    const barDate = h.bars[idx].date;
    const lagDays = daysBetween(barDate, date);
    const base = lagDays > maxLagDays
      ? insufficient(barDate)
      : evaluateAt(h.bars, h.indicators, idx);
    rows.push({ ...base, symbol: h.symbol, name: h.name, lagDays });
  }
  return rows;
}

/** Whole calendar days from a to b (both YYYY-MM-DD, b >= a gives >= 0). */
export function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}
