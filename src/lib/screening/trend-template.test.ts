import { describe, expect, it } from "vitest";
import { computeIndicators, type DailyBar } from "./indicators";
import {
  evaluateAt,
  indexOnOrBefore,
  MIN_SESSIONS_REQUIRED,
  screenAsOf,
  buildSecurityHistory,
  daysBetween,
} from "./trend-template";
import { continuouslyQualified, diffUniverse } from "./universe-diff";

const BASE = Date.UTC(2020, 0, 1);
const isoDate = (i: number) => new Date(BASE + i * 86_400_000).toISOString().slice(0, 10);

/** Geometric price path: close_i = 100 * (1 + drift)^i, with a fixed intraday range. */
function trendSeries(n: number, drift: number): DailyBar[] {
  return Array.from({ length: n }, (_, i) => {
    const close = 100 * (1 + drift) ** i;
    return {
      date: isoDate(i),
      open: close,
      high: close * 1.005,
      low: close * 0.995,
      close,
      volume: 1_000_000,
    };
  });
}

function evaluateLast(bars: DailyBar[]) {
  const ind = computeIndicators(bars, "intraday");
  return evaluateAt(bars, ind, bars.length - 1);
}

describe("Trend Template: qualifying and non-qualifying paths", () => {
  it("a steady uptrend with a >30% climb off the low qualifies on all eight conditions", () => {
    // 1.0015^251 is about 1.46, so the 52-week gain is roughly 46%.
    const result = evaluateLast(trendSeries(400, 0.0015));
    expect(result.status).toBe("evaluated");
    expect(result.conditionsPassed).toBe(8);
    expect(result.qualified).toBe(true);
    expect(result.distanceFromHighPct).toBeCloseTo(0.5, 1);
    expect(result.gainFromLowPct).toBeGreaterThan(30);
  });

  it("a downtrend does not qualify and fails the price-vs-SMA conditions", () => {
    const result = evaluateLast(trendSeries(400, -0.002));
    expect(result.qualified).toBe(false);
    expect(result.conditions[0].passed).toBe(false); // price above 150-day SMA
    expect(result.conditions[5].passed).toBe(false); // price above 50-day SMA
  });

  it("a flat series does not qualify (strict inequalities on the SMA conditions)", () => {
    const result = evaluateLast(trendSeries(400, 0));
    expect(result.qualified).toBe(false);
    expect(result.conditions[0].passed).toBe(false); // close equals SMA, not above
  });
});

describe("Trend Template: individual conditions", () => {
  it("condition 7 fails when the climb off the 52-week low is under 30%", () => {
    // 1.0005^251 is about 1.13, so the gain from the low is only about 13%.
    const result = evaluateLast(trendSeries(400, 0.0005));
    expect(result.conditions[6].id).toBe(7);
    expect(result.conditions[6].passed).toBe(false);
    expect(result.qualified).toBe(false);
  });

  it("condition 8 fails when price is more than 25% below the 52-week high", () => {
    const bars = trendSeries(400, 0.0015);
    const peak = bars[bars.length - 1].close;
    // Fall 30% over the last 20 sessions. The SMA results do not matter here,
    // only that condition 8 (within 25% of the high) fails.
    for (let k = 1; k <= 20; k++) {
      const i = bars.length - 1 - (20 - k);
      const c = peak * (1 - (0.3 * k) / 20);
      bars[i] = { ...bars[i], open: c, close: c, high: c * 1.001, low: c * 0.999 };
    }
    const result = evaluateLast(bars);
    expect(result.conditions[7].passed).toBe(false);
    expect(result.distanceFromHighPct).toBeGreaterThan(25);
  });

  it("returns insufficient_history below the minimum session count", () => {
    const bars = trendSeries(MIN_SESSIONS_REQUIRED - 1, 0.0015);
    const result = evaluateLast(bars);
    expect(result.status).toBe("insufficient_history");
    expect(result.qualified).toBe(false);
  });
});

describe("Point-in-time: no future data leaks into a historical evaluation", () => {
  it("evaluating day k is unchanged when every later bar is replaced with garbage", () => {
    const clean = trendSeries(400, 0.001);
    const k = 330;
    const before = evaluateAt(clean, computeIndicators(clean), k);

    // Overwrite the future with values that would wreck the result if used.
    const poisoned = clean.map((b, i) =>
      i <= k ? b : { ...b, close: 1e6, high: 1e6, low: 1e-3 },
    );
    const after = evaluateAt(poisoned, computeIndicators(poisoned), k);

    expect(after).toEqual(before);
  });

  it("evaluating day k is unchanged when the history is truncated at day k", () => {
    const bars = trendSeries(400, 0.001);
    const k = 300;
    const full = evaluateAt(bars, computeIndicators(bars), k);
    const truncated = bars.slice(0, k + 1);
    const cut = evaluateAt(truncated, computeIndicators(truncated), k);
    expect(cut).toEqual(full);
  });
});

describe("screenAsOf: date handling and stale data", () => {
  it("uses the last session on or before the requested date", () => {
    const bars = trendSeries(400, 0.0015);
    const h = buildSecurityHistory("TEST.NS", "Test Ltd", bars);
    const rows = screenAsOf([h], isoDate(350));
    expect(rows).toHaveLength(1);
    expect(rows[0].date).toBe(isoDate(350));
    expect(rows[0].lagDays).toBe(0);
  });

  it("marks a stock with a stale latest bar as insufficient rather than current", () => {
    const bars = trendSeries(400, 0.0015).slice(0, 301); // last bar is isoDate(300)
    const h = buildSecurityHistory("STALE.NS", "Stale Ltd", bars);
    const rows = screenAsOf([h], isoDate(320), 4); // 20 days after the last bar
    expect(rows[0].status).toBe("insufficient_history");
    expect(rows[0].qualified).toBe(false);
    expect(rows[0].lagDays).toBe(20);
  });

  it("excludes a stock that had not yet been listed on the requested date", () => {
    const bars = trendSeries(400, 0.0015).slice(100); // first bar is isoDate(100)
    const h = buildSecurityHistory("NEW.NS", "New Ltd", bars);
    expect(screenAsOf([h], isoDate(50))).toHaveLength(0);
  });
});

describe("indexOnOrBefore", () => {
  it("handles a gap (suspended days) by returning the prior session", () => {
    const bars: DailyBar[] = [
      { date: "2024-01-02", open: 1, high: 1, low: 1, close: 1, volume: 1 },
      { date: "2024-01-05", open: 1, high: 1, low: 1, close: 1, volume: 1 },
    ];
    expect(indexOnOrBefore(bars, "2024-01-04")).toBe(0);
    expect(indexOnOrBefore(bars, "2024-01-05")).toBe(1);
    expect(indexOnOrBefore(bars, "2024-01-01")).toBe(-1);
  });
});

describe("universe diff helpers", () => {
  it("reports entered, exited and continued names", () => {
    const d = diffUniverse(new Set(["A", "B", "C"]), new Set(["B", "C", "D"]));
    expect(d).toEqual({ entered: ["D"], exited: ["A"], continued: ["B", "C"] });
  });

  it("finds names that stayed qualified on every date", () => {
    const days = [new Set(["A", "B"]), new Set(["A", "C"]), new Set(["A", "B", "C"])];
    expect(continuouslyQualified(days)).toEqual(["A"]);
  });

  it("daysBetween counts calendar days", () => {
    expect(daysBetween("2024-01-01", "2024-01-08")).toBe(7);
  });
});
