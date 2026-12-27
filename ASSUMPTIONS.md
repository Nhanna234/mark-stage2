# ASSUMPTIONS.md: Mark Stage 2

This file records every technical decision and its limits. Where a decision
is a convention rather than a fact, it says so.

## 1. Build status (read this first)

| Layer | Status |
|---|---|
| Trend Template engine (8 conditions, causal indicators, point-in-time screening) | Implemented, 21 unit tests passing |
| Universe diff helpers (entered / exited / continued) | Implemented, tested |
| Next.js app shell (TypeScript, Tailwind) | Implemented, placeholder page only |
| Screener tab, Backtesting tab, charts, drawing tools | **Not built yet** |
| Yahoo Finance ingestion | **Not built yet**; not verified from the build sandbox (see §3) |
| Nifty index constituent ingestion | **Not built yet**; not verified from the build sandbox (see §4) |
| Supabase schema, RLS, auth | **Not built yet**; needs project credentials from the owner |
| Vercel cron, production deploy | **Not built yet** |

## 2. Technology stack

- Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4.
- Vitest for unit tests.
- The planned backend is Supabase PostgreSQL. Not wired up yet.
- The layout uses a system font stack instead of `next/font/google`. Reason:
  a Google Fonts fetch at build time breaks builds on restricted networks, and
  the app does not need a web font.

## 3. Price data: Yahoo Finance (not yet integrated)

- Planned: the `SYMBOL.NS` ticker format, fetched server-side only.
- **Terms risk.** Yahoo Finance has no official free public API. Unofficial
  libraries scrape endpoints that Yahoo can change or block at any time, and
  Yahoo's terms restrict automated access. This is a real operational risk for
  a production app, not a small caveat. Before relying on it, the owner should
  decide whether to accept that risk or switch to a licensed NSE/BSE data feed.
  The data layer will sit behind an adapter interface so the provider can be
  swapped without touching the screening logic.
- **Not verified.** The build sandbox's network proxy blocks
  `query1.finance.yahoo.com` (HTTP 403). The deployed app runs on Vercel's
  servers, which are a different network, so this block does not prove the
  deployed app will fail. It does mean live data cannot be tested from here.
- Rate limits, retries and caching are part of the planned ingestion layer.

## 4. Index constituents: niftyindices.com (not yet integrated)

- `www.niftyindices.com` did not connect from the build sandbox. Like §3,
  this is a sandbox restriction, not a verified fact about the live site.
- Planned: download the official constituent CSVs, cache the raw files, store
  the parsed members with an "as of" date, and record the last successful
  refresh.
- **Historical membership is the hard limitation.** Niftyindices publishes
  current constituent lists. Point-in-time membership for past dates is not
  available from that source in a clean form. Until this app has its own
  snapshot history, any backtest must use the constituents it has recorded,
  and the UI must say so. Using today's list for past dates is survivorship
  bias: it omits stocks that were in the index and later fell out, and it
  includes stocks that were not yet in the index. That bias flatters
  backtest results. It is disclosed, not hidden.

## 5. OHLC adjustment

- Planned rule: for each bar, adjusted OHLC = raw OHLC × (adjusted close ÷
  raw close). This keeps the candle shape intact across splits and bonus
  issues.
- All indicators and all Trend Template comparisons use adjusted values.
- The displayed "Current Price" is the adjusted close, so it matches the
  moving averages. For stocks with a recent split or bonus, it will differ from
  the price on the exchange. The UI should state this.
- Dividends have a small effect. Splits and bonus issues have a large one.

## 6. Moving averages (convention)

- "N-day SMA" means the simple arithmetic mean of the last N **trading
  sessions**, not calendar days. Weekends and holidays are not counted.
- Each value includes the current session.
- Values are NaN until N sessions exist. Such values never count as passing.

## 7. 52-week high and low (convention)

- Window: the last 252 trading sessions, including the current one.
- Basis: intraday high and low by default, because that is what most charting
  platforms show as the 52-week range. A `close` basis is available in code.
  Minervini's own writing often uses closing prices. The two give different
  answers near the extremes, so choose deliberately.

## 8. Trend Template conditions

| # | Rule as implemented |
|---|---|
| 1 | close > SMA150 (strict) |
| 2 | close > SMA200 (strict) |
| 3 | SMA150 > SMA200 (strict) |
| 4 | SMA200 today > SMA200 21 sessions ago (about one month) |
| 5 | SMA50 > SMA150 and SMA50 > SMA200 (strict) |
| 6 | close > SMA50 (strict) |
| 7 | close ≥ 1.30 × 52-week low |
| 8 | close ≥ 0.75 × 52-week high |

- Strict inequalities for the moving-average comparisons. "At least 30%" and
  "within 25%" use non-strict inequalities at the boundary.
- A stock qualifies only if all eight pass. No extra filter is applied. The
  spec forbids RSI, MACD, volume and relative-strength filters as mandatory
  conditions, and the engine does not include them.

## 9. Minimum history and stale data

- A result needs 252 sessions, which covers the 52-week window. The 200-day
  slope check needs 221, so 252 is the binding limit.
- Stocks with fewer sessions get status `insufficient_history` and are never
  "Qualified". They are not silently dropped.
- If a stock's latest bar is more than 4 calendar days before the evaluation
  date, the result is marked insufficient. A suspended or stale stock is not
  shown as current. The 4-day threshold is a judgement call; it is a parameter.

## 10. Point-in-time backtesting

- For a historical date D, the engine uses the last session on or before D and
  reads only bars up to that session. Indicators are computed causally, so the
  value at day D is the same whether or not later data exists.
- This is enforced by tests. Tests replace all later bars with garbage and
  check the result for day D is unchanged. They also check that truncating
  the history does not change it. A deliberate look-ahead bug makes these
  tests fail, which was verified.

## 11. Automated updates (planned)

- Vercel's Hobby plan has historically allowed cron jobs only once a day. Check
  the current limit before relying on it.
- Planned schedule: 12:00 UTC (17:30 IST) on weekdays. Market holidays must be
  skipped explicitly. Scheduled runs can drift by up to an hour.
- Yahoo fetches for a large index (Nifty Total Market) may not fit inside one
  serverless function's time limit. The plan is to batch the work across
  invocations and resume from a checkpoint.

## 12. Known limitations and compromises

- Survivorship bias in backtests until the app keeps its own membership history (§4).
- Yahoo's unofficial data may have gaps, errors or delays for small caps (§3).
- Indicators are cached in memory in the engine. The database cache is not
  built yet.
- Weekly and monthly candles are not implemented yet. The planned rule is to
  aggregate from adjusted daily bars: first open, max high, min low, last
  close, summed volume, grouped by ISO week or calendar month.
- No investment advice. Qualifying a stock is a screening result, not a buy or
  sell signal. The spec says the same.
