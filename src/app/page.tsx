// Placeholder home page. The Screener and Backtesting tabs are not built yet.
// See ASSUMPTIONS.md and README.md for what exists and what is pending.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Mark Stage 2</h1>
      <p className="text-zinc-400">
        Trend Template engine is implemented and tested. The Screener, Backtesting,
        charting and data-ingestion layers are not built yet.
      </p>
    </main>
  );
}
