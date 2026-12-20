export interface KnownMatchup {
  matchupPeriod: number;
  periods: number[];
}

export interface MatchupSpan {
  matchupPeriod: number;
  scoringPeriods: number[];
}

interface ScheduleSide {
  pointsByScoringPeriod?: Record<string, number>;
}

interface ScheduleSettings {
  matchupPeriodCount?: number;
  playoffMatchupPeriodLength?: number;
  playoffTeamCount?: number;
  matchupPeriods?: Record<string, number[]>;
}

export function matchupSpansFromSchedule(payload: unknown): KnownMatchup[] {
  const schedule = (payload as {
    schedule?: Array<{
      matchupPeriodId?: number;
      home?: ScheduleSide;
      away?: ScheduleSide;
    }>;
  }).schedule;
  if (!Array.isArray(schedule)) return [];

  const grouped = new Map<number, Set<number>>();
  for (const matchup of schedule) {
    if (matchup.matchupPeriodId == null) continue;
    const periods = grouped.get(matchup.matchupPeriodId) ?? new Set<number>();
    for (const side of [matchup.home, matchup.away]) {
      for (const key of Object.keys(side?.pointsByScoringPeriod ?? {})) {
        const period = Number(key);
        if (Number.isInteger(period)) periods.add(period);
      }
    }
    grouped.set(matchup.matchupPeriodId, periods);
  }

  return [...grouped.entries()]
    .map(([matchupPeriod, periods]) => ({
      matchupPeriod,
      periods: [...periods].sort((a, b) => a - b),
    }))
    .sort((a, b) => a.matchupPeriod - b.matchupPeriod);
}

export function inferWeekLength(known: KnownMatchup[]): number {
  const filled = known
    .filter((span) => span.periods.length > 0)
    .sort((a, b) => a.matchupPeriod - b.matchupPeriod);
  const counts = new Map<number, number>();
  for (let index = 1; index < filled.length; index += 1) {
    const periodGap = filled[index].matchupPeriod - filled[index - 1].matchupPeriod;
    const startGap =
      Math.min(...filled[index].periods) - Math.min(...filled[index - 1].periods);
    if (periodGap <= 0 || startGap <= 0 || startGap % periodGap !== 0) continue;
    const length = startGap / periodGap;
    counts.set(length, (counts.get(length) ?? 0) + 1);
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  return ranked[0]?.[0] ?? 7;
}

export function projectSpans(
  known: KnownMatchup[],
  targets: number[],
): MatchupSpan[] {
  const filled = known
    .filter((span) => span.periods.length > 0)
    .sort((a, b) => a.matchupPeriod - b.matchupPeriod);
  const anchor = filled.at(-1);
  const weekLength = inferWeekLength(filled);
  if (!anchor) {
    return targets.map((matchupPeriod) => ({ matchupPeriod, scoringPeriods: [] }));
  }
  const anchorStart = Math.min(...anchor.periods);
  return targets.map((matchupPeriod) => {
    const start = anchorStart + (matchupPeriod - anchor.matchupPeriod) * weekLength;
    return {
      matchupPeriod,
      scoringPeriods: Array.from({ length: weekLength }, (_, index) => start + index),
    };
  });
}

export function playoffMatchupIds(payload: unknown): number[] {
  const settings = (payload as { settings?: { scheduleSettings?: ScheduleSettings } })
    .settings?.scheduleSettings;
  const count = settings?.matchupPeriodCount ?? 0;
  const ids = new Set<number>();
  for (const [key, value] of Object.entries(settings?.matchupPeriods ?? {})) {
    const keyNum = Number(key);
    if (!Number.isInteger(keyNum) || keyNum <= count) continue;
    ids.add(keyNum);
    for (const item of value ?? []) {
      if (Number.isInteger(item) && item > count) ids.add(item);
    }
  }
  if (ids.size > 0) return [...ids].sort((a, b) => a - b);

  const teams = settings?.playoffTeamCount ?? 2;
  const rounds = Math.max(1, Math.round(Math.log2(Math.max(2, teams))));
  const length = settings?.playoffMatchupPeriodLength || 1;
  return Array.from({ length: rounds * length }, (_, index) => count + 1 + index);
}

export function remainingMatchupIds(
  payload: unknown,
  current: number,
  playoffIds: number[],
): number[] {
  const count =
    (payload as { settings?: { scheduleSettings?: { matchupPeriodCount?: number } } })
      .settings?.scheduleSettings?.matchupPeriodCount ?? 0;
  const regular =
    count >= current
      ? Array.from({ length: count - current + 1 }, (_, index) => current + index)
      : [current, current + 1, current + 2, current + 3];
  return [...new Set([...regular, ...playoffIds])]
    .filter((id) => id >= current)
    .sort((a, b) => a - b);
}

export function activeRosterLimit(payload: unknown): number {
  const counts = (payload as {
    settings?: { rosterSettings?: { lineupSlotCounts?: Record<string, number> } };
  }).settings?.rosterSettings?.lineupSlotCounts;
  if (!counts) return 13;
  const limit = Object.entries(counts).reduce((total, [slot, count]) => {
    if (slot === "13" || typeof count !== "number") return total;
    return total + count;
  }, 0);
  return limit > 0 ? limit : 13;
}
