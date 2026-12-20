import { DAILY_CAP, type RosterPlayer } from "./optimizer";
import type { TeamCode } from "./teams";

export type WeekEstimator = "season" | "last30";

export interface PlayerWeekScore {
  id: string;
  name: string;
  team: TeamCode;
  avgPoints: number | null;
  available: boolean;
  ir: boolean;
  games: number;
  countedGames: number;
  expected: number;
}

export interface DailyAverageScore {
  date: string;
  expected: number;
  playing: number;
}

export interface WeekAverageScore {
  total: number;
  players: PlayerWeekScore[];
  days: DailyAverageScore[];
}

export interface TeamWeekScore {
  id: string;
  name: string;
  yours: boolean;
  total: number;
  games: number;
  totalWithoutIr: number;
  gamesWithoutIr: number;
  seasonRank: number;
  last30Total: number;
  last30WithoutIr: number;
  last30Rank: number;
  score: WeekAverageScore;
  last30: WeekAverageScore;
}

function roundPoints(value: number): number {
  return Math.round(value * 10) / 10;
}

function rateFor(player: RosterPlayer, estimator: WeekEstimator): number | null {
  const value = estimator === "last30" ? player.last30Average : player.avgPoints;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

export function weeklyAverageScore(
  roster: RosterPlayer[],
  dates: string[],
  opponents: Record<TeamCode, (TeamCode | null)[]>,
  estimator: WeekEstimator = "season",
): WeekAverageScore {
  const scheduled = new Map<string, number>();
  const counted = new Map<string, number>();
  const days: DailyAverageScore[] = [];

  dates.forEach((date, day) => {
    const playing = roster.flatMap((player) => {
      if (!opponents[player.team]?.[day]) return [];
      scheduled.set(player.id, (scheduled.get(player.id) ?? 0) + 1);
      const rate = rateFor(player, estimator);
      if (!player.available || rate == null) return [];
      return [{ id: player.id, name: player.name, score: rate }];
    });
    const active = [...playing].sort(
      (a, b) => b.score - a.score || a.name.localeCompare(b.name),
    ).slice(0, DAILY_CAP);
    for (const player of active) {
      counted.set(player.id, (counted.get(player.id) ?? 0) + 1);
    }
    days.push({
      date,
      expected: roundPoints(active.reduce((total, player) => total + player.score, 0)),
      playing: playing.length,
    });
  });

  const players = roster
    .map((player) => {
      const countedGames = counted.get(player.id) ?? 0;
      return {
        id: player.id,
        name: player.name,
        team: player.team,
        avgPoints: rateFor(player, estimator),
        available: player.available,
        ir: player.ir === true,
        games: scheduled.get(player.id) ?? 0,
        countedGames,
        expected: roundPoints(countedGames * (rateFor(player, estimator) ?? 0)),
      };
    })
    .sort(
      (a, b) => b.expected - a.expected || a.name.localeCompare(b.name),
    );

  return {
    total: roundPoints(days.reduce((total, day) => total + day.expected, 0)),
    players,
    days,
  };
}

export function rankTeamsByWeeklyAverage(
  teams: Array<{
    id: string;
    name: string;
    yours: boolean;
    roster: RosterPlayer[];
  }>,
  dates: string[],
  opponents: Record<TeamCode, (TeamCode | null)[]>,
): TeamWeekScore[] {
  const scored = teams.map((team) => {
    const score = weeklyAverageScore(team.roster, dates, opponents, "season");
    const last30 = weeklyAverageScore(team.roster, dates, opponents, "last30");
    const active = team.roster.filter((player) => !player.ir);
    const withoutIr = weeklyAverageScore(active, dates, opponents, "season");
    const last30WithoutIr = weeklyAverageScore(active, dates, opponents, "last30");
    const gamesFor = (value: WeekAverageScore) =>
      value.players.reduce(
        (total, player) => total + (player.available ? player.games : 0),
        0,
      );
    return {
      id: team.id,
      name: team.name,
      yours: team.yours,
      total: score.total,
      games: gamesFor(score),
      totalWithoutIr: withoutIr.total,
      gamesWithoutIr: gamesFor(withoutIr),
      seasonRank: 0,
      last30Total: last30.total,
      last30WithoutIr: last30WithoutIr.total,
      last30Rank: 0,
      score,
      last30,
    };
  });
  const seasonOrder = [...scored].sort(
    (a, b) => b.total - a.total || a.name.localeCompare(b.name),
  );
  const last30Order = [...scored].sort(
    (a, b) => b.last30Total - a.last30Total || a.name.localeCompare(b.name),
  );
  seasonOrder.forEach((team, index) => {
    team.seasonRank = index + 1;
  });
  last30Order.forEach((team, index) => {
    team.last30Rank = index + 1;
  });
  return seasonOrder;
}
