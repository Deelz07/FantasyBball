import type { FantasyTeam } from "./espn-fantasy";
import type { TeamCode } from "./teams";

/** Spots of rank disagreement before a player is a trade target. */
export const RANK_GAP = 10;

export type GapSignal = "buy" | "sell" | "hold";

export interface ProjectionGap {
  id: string;
  name: string;
  team: TeamCode;
  fantasyTeamId: string;
  fantasyTeamName: string;
  yours: boolean;
  available: boolean;
  seasonAverage: number | null;
  last30Average: number | null;
  rosAverage: number | null;
  seasonRank: number | null;
  last30Rank: number | null;
  rosRank: number | null;
  /** Positive when the rest-of-season rank is better than the season rank. */
  seasonGap: number | null;
  /** Positive when the rest-of-season rank is better than the last-30 rank. */
  last30Gap: number | null;
  signal: GapSignal;
  note: string;
}

function rankedAverage(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100) / 100;
}

function rankMap(rows: Array<{ id: string; average: number | null }>): Map<string, number> {
  const ordered = rows
    .filter((row): row is { id: string; average: number } => row.average != null)
    .sort((a, b) => b.average - a.average || a.id.localeCompare(b.id));
  const ranks = new Map<string, number>();
  let previous: number | null = null;
  let rank = 0;
  ordered.forEach((row, index) => {
    if (previous == null || row.average !== previous) {
      rank = index + 1;
      previous = row.average;
    }
    ranks.set(row.id, rank);
  });
  return ranks;
}

function spots(count: number): string {
  return count === 1 ? "1 spot" : `${count} spots`;
}

function gapNote(seasonGap: number | null, last30Gap: number | null, minGap: number): string {
  const parts: string[] = [];
  if (seasonGap != null && seasonGap >= minGap) {
    parts.push(`Projection is ${spots(seasonGap)} above the season rank`);
  } else if (seasonGap != null && seasonGap <= -minGap) {
    parts.push(`Season rank is ${spots(-seasonGap)} above the projection`);
  }
  if (last30Gap != null && last30Gap >= minGap) {
    parts.push(`Projection is ${spots(last30Gap)} above the last 30`);
  } else if (last30Gap != null && last30Gap <= -minGap) {
    parts.push(`Last 30 is ${spots(-last30Gap)} above the projection`);
  }
  return parts.join(". ");
}

export function rankProjectionGaps(teams: FantasyTeam[], minGap = RANK_GAP): ProjectionGap[] {
  const rows = teams.flatMap((team) =>
    team.roster.map((player) => ({
      id: player.id,
      name: player.name,
      team: player.team,
      fantasyTeamId: team.id,
      fantasyTeamName: team.name,
      yours: team.yours,
      available: player.available,
      seasonAverage: rankedAverage(player.avgPoints),
      last30Average: rankedAverage(player.last30Average),
      rosAverage: rankedAverage(player.rosAverage),
    })),
  );
  const seasonRanks = rankMap(rows.map((row) => ({ id: row.id, average: row.seasonAverage })));
  const last30Ranks = rankMap(rows.map((row) => ({ id: row.id, average: row.last30Average })));
  const rosRanks = rankMap(rows.map((row) => ({ id: row.id, average: row.rosAverage })));

  const gaps = rows.flatMap((row) => {
    const seasonRank = seasonRanks.get(row.id) ?? null;
    const last30Rank = last30Ranks.get(row.id) ?? null;
    const rosRank = rosRanks.get(row.id) ?? null;
    const seasonGap = seasonRank != null && rosRank != null ? seasonRank - rosRank : null;
    const last30Gap = last30Rank != null && rosRank != null ? last30Rank - rosRank : null;
    const buyScore = Math.max(0, seasonGap ?? 0, last30Gap ?? 0);
    const sellScore = Math.max(0, -(seasonGap ?? 0), -(last30Gap ?? 0));
    if (buyScore < minGap && sellScore < minGap) return [];

    let signal: GapSignal;
    if (row.yours && sellScore >= buyScore && sellScore >= minGap) signal = "sell";
    else if (row.yours && buyScore > sellScore && buyScore >= minGap) signal = "hold";
    else if (!row.yours && buyScore > sellScore && buyScore >= minGap) signal = "buy";
    else return [];

    return [
      {
        ...row,
        seasonRank,
        last30Rank,
        rosRank,
        seasonGap,
        last30Gap,
        signal,
        note: gapNote(seasonGap, last30Gap, minGap),
      },
    ];
  });

  return gaps.sort(
    (a, b) =>
      Math.max(Math.abs(b.seasonGap ?? 0), Math.abs(b.last30Gap ?? 0)) -
        Math.max(Math.abs(a.seasonGap ?? 0), Math.abs(a.last30Gap ?? 0)) ||
      a.name.localeCompare(b.name),
  );
}
