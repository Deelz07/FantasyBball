import { teamCodeFromProId } from "./pro-teams";
import type { ScheduledGame } from "./schedule";

const EASTERN_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export interface ProSchedule {
  games: ScheduledGame[];
  periodDates: Record<number, string>;
}

interface ProGame {
  id?: number;
  date?: number;
  homeProTeamId?: number;
  awayProTeamId?: number;
  scoringPeriodId?: number;
  canceled?: boolean;
  postponed?: boolean;
}

export function easternDate(timestamp: number): string {
  return EASTERN_DATE.format(new Date(timestamp));
}

export function parseProSchedule(payload: unknown): ProSchedule {
  const teams = (payload as {
    settings?: {
      proTeams?: Array<{ proGamesByScoringPeriod?: Record<string, ProGame[]> }>;
    };
  }).settings?.proTeams;
  if (!Array.isArray(teams)) {
    throw new Error("ESPN did not return the NBA schedule.");
  }

  const games = new Map<string, ScheduledGame>();
  const periodDates: Record<number, string> = {};

  for (const team of teams) {
    for (const listed of Object.values(team.proGamesByScoringPeriod ?? {})) {
      for (const game of listed ?? []) {
        if (game.canceled || game.postponed || game.date == null || game.scoringPeriodId == null) {
          continue;
        }
        const date = easternDate(game.date);
        periodDates[game.scoringPeriodId] ??= date;
        const home = teamCodeFromProId(game.homeProTeamId);
        const away = teamCodeFromProId(game.awayProTeamId);
        if (!home || !away) continue;
        const id = String(game.id ?? `${game.scoringPeriodId}-${away}-${home}`);
        games.set(id, { id, date, home, away });
      }
    }
  }

  if (games.size === 0) {
    throw new Error("ESPN did not return any NBA games.");
  }

  return {
    games: [...games.values()].sort(
      (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
    ),
    periodDates,
  };
}

export function datesForPeriods(
  periods: number[],
  periodDates: Record<number, string>,
): string[] {
  return [...new Set(periods.flatMap((period) => {
    const date = periodDates[period];
    return date ? [date] : [];
  }))].sort();
}
