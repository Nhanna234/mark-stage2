# Mark Stage 2

Indian stock market screener and backtester for Mark Minervini's eight-condition
Trend Template.

**Current status: early build.** The Trend Template engine is implemented and
tested. The Screener tab, Backtesting tab, charts, drawing tools, data ingestion,
database and deployment are not built yet. See [ASSUMPTIONS.md](./ASSUMPTIONS.md)
§1 for the full status table.

This is a research tool. A stock passing the Trend Template is a screening
result, not a recommendation to buy or sell.

## Run locally

Requirements: Node.js 20 or newer.

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # runs the unit tests once
npm run build      # production build
npm run lint
```

## What exists now

- `src/lib/screening/indicators.ts`: causal SMA and rolling 52-week high and low.
- `src/lib/screening/trend-template.ts`: the eight conditions, point-in-time
  evaluation, and date lookup with stale-data handling.
- `src/lib/screening/universe-diff.ts`: entered, exited and continued names
  between screening dates.
- Tests cover the rules, the boundaries, and the no-look-ahead guarantee.

## Deployment dependencies (not yet satisfied)

These are needed for the later phases. None are set up yet, and none are
fabricated in the code.

- A Supabase project (URL, anon key, service-role key kept server-side only).
- A Vercel project linked to this repository, with the production domain set
  to `mark-stage-2.vercel.app`.
- Network access from Vercel to Yahoo Finance and niftyindices.com. Confirm
  this in the deployed environment, since the build sandbox could not reach them.
