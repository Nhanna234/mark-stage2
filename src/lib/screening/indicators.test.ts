import { describe, expect, it } from "vitest";
import { computeIndicators, rollingExtreme, rollingSma, type DailyBar } from "./indicators";

/** Deterministic pseudo-random generator so failures are reproducible. */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function randomBars(n: number, seed: number): DailyBar[] {
  const rnd = lcg(seed);
  const bars: DailyBar[] = [];
  let price = 100;
  const base = Date.UTC(2020, 0, 1);
  for (let i = 0; i < n; i++) {
    price *= 1 + (rnd() - 0.48) * 0.03;
    const high = price * (1 + rnd() * 0.02);
    const low = price * (1 - rnd() * 0.02);
    bars.push({
      date: new Date(base + i * 86_400_000).toISOString().slice(0, 10),
      open: price,
      high,
      low,
      close: price,
      volume: 1000 + Math.floor(rnd() * 500),
    });
  }
  return bars;
}

describe("rollingSma", () => {
  it("is NaN until the window fills, then the trailing mean", () => {
    const out = rollingSma([1, 2, 3, 4, 5], 3);
    expect(Number.isNaN(out[0])).toBe(true);
    expect(Number.isNaN(out[1])).toBe(true);
    expect(Array.from(out.slice(2))).toEqual([2, 3, 4]);
  });

  it("rejects a non-positive window", () => {
    expect(() => rollingSma([1, 2], 0)).toThrow(RangeError);
  });
});

describe("rollingExtreme", () => {
  const values = [1, 3, 2, 5, 4, 0];

  it("computes trailing max", () => {
    const out = rollingExtreme(values, 3, "max");
    expect(Array.from(out.slice(2))).toEqual([3, 5, 5, 5]);
  });

  it("computes trailing min", () => {
    const out = rollingExtreme(values, 3, "min");
    expect(Array.from(out.slice(2))).toEqual([1, 2, 2, 0]);
  });

  it("matches a brute-force computation on random data", () => {
    const data = randomBars(300, 7).map((b) => b.high);
    const fast = rollingExtreme(data, 25, "max");
    for (let i = 24; i < data.length; i++) {
      const brute = Math.max(...data.slice(i - 24, i + 1));
      expect(fast[i]).toBe(brute);
    }
  });
});

describe("computeIndicators causality (point-in-time guarantee)", () => {
  it("value at day i is identical whether or not later days exist", () => {
    const bars = randomBars(400, 42);
    const full = computeIndicators(bars, "intraday");
    for (const cut of [210, 260, 330, 399]) {
      const prefix = computeIndicators(bars.slice(0, cut + 1), "intraday");
      for (let i = 0; i <= cut; i++) {
        expect(prefix.sma50[i]).toBe(full.sma50[i]);
        expect(prefix.sma150[i]).toBe(full.sma150[i]);
        expect(prefix.sma200[i]).toBe(full.sma200[i]);
        expect(prefix.high52[i]).toBe(full.high52[i]);
        expect(prefix.low52[i]).toBe(full.low52[i]);
      }
    }
  });
});
