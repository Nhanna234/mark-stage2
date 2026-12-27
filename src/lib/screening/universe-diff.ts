/**
 * Compare qualifying universes on consecutive screening dates.
 * Used by the backtesting tab to show entries, exits and continuing names.
 */

export interface UniverseDiff {
  entered: string[];
  exited: string[];
  continued: string[];
}

export function diffUniverse(
  previous: ReadonlySet<string>,
  current: ReadonlySet<string>,
): UniverseDiff {
  const entered: string[] = [];
  const exited: string[] = [];
  const continued: string[] = [];
  for (const s of current) (previous.has(s) ? continued : entered).push(s);
  for (const s of previous) if (!current.has(s)) exited.push(s);
  entered.sort();
  exited.sort();
  continued.sort();
  return { entered, exited, continued };
}

/** Symbols qualified on every date in the list (the "continuously qualified" set). */
export function continuouslyQualified(dailyUniverses: ReadonlyArray<ReadonlySet<string>>): string[] {
  if (dailyUniverses.length === 0) return [];
  const [first, ...rest] = dailyUniverses;
  const out: string[] = [];
  for (const s of first) if (rest.every((set) => set.has(s))) out.push(s);
  return out.sort();
}
