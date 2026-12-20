import {
  PLAYER_POSITIONS,
  type FreeAgent,
  type PlayerPosition,
  type RosterPlayer,
} from "./optimizer";
import { teamCodeFromProId } from "./pro-teams";
import type { TeamCode } from "./teams";

const BENCH_SLOT = 12;
const IR_SLOT = 13;

const SLOT_POSITION: Record<number, PlayerPosition> = {
  0: "PG",
  1: "SG",
  2: "SF",
  3: "PF",
  4: "C",
};

interface EspnStatSplit {
  id?: string;
  seasonId?: number;
  statSourceId?: number;
  appliedAverage?: number;
}

interface EspnOwnership {
  percentOwned?: number;
  percentStarted?: number;
}

interface EspnPlayerNode {
  id?: number;
  fullName?: string;
  proTeamId?: number;
  defaultPositionId?: number;
  eligibleSlots?: number[];
  injuryStatus?: string;
  injured?: boolean;
  ownership?: EspnOwnership;
  stats?: EspnStatSplit[];
}

interface EspnPoolEntry {
  status?: string;
  lineupSlotId?: number;
  player?: EspnPlayerNode;
  playerPoolEntry?: { player?: EspnPlayerNode };
}

export interface CatalogPlayer {
  id: string;
  name: string;
  team: TeamCode;
  avgPoints: number;
  available: boolean;
  positions: PlayerPosition[];
  percentOwned?: number | null;
  percentStarted?: number | null;
  recentAverage?: number | null;
  last30Average?: number | null;
  rosAverage?: number | null;
}

export interface FantasyTeam {
  id: string;
  name: string;
  yours: boolean;
  roster: RosterPlayer[];
}

export interface LeagueSnapshot {
  teamName: string;
  roster: RosterPlayer[];
  teams: FantasyTeam[];
  catalog: CatalogPlayer[];
  freeAgents: FreeAgent[];
}

function positionsFrom(player: EspnPlayerNode): PlayerPosition[] {
  const eligible = (player.eligibleSlots ?? [])
    .map((slot) => SLOT_POSITION[slot])
    .filter((position): position is PlayerPosition => Boolean(position));
  const unique = [...new Set(eligible)];
  if (unique.length > 0) return unique;
  const fallback = SLOT_POSITION[(player.defaultPositionId ?? 1) - 1];
  return [fallback ?? PLAYER_POSITIONS[0]];
}

export function isAvailable(status: string | undefined, injured?: boolean): boolean {
  const normalized = (status ?? "").toUpperCase();
  if (normalized === "OUT" || normalized === "SUSPENSION") return false;
  if (injured && normalized !== "DAY_TO_DAY" && normalized !== "QUESTIONABLE") {
    return false;
  }
  return true;
}

function seasonAverage(stats: EspnStatSplit[] | undefined, year: number): number {
  const split = stats?.find((item) => item.id === `00${year}` && item.seasonId === year);
  const average = split?.appliedAverage;
  return typeof average === "number" && Number.isFinite(average) ? average : 0;
}

function recentAverage(stats: EspnStatSplit[] | undefined, year: number): number | null {
  return splitAverage(stats, year, `02${year}`, 0);
}

function splitAverage(
  stats: EspnStatSplit[] | undefined,
  year: number,
  id: string,
  source: number,
): number | null {
  const split = stats?.find(
    (item) =>
      item.id === id &&
      item.seasonId === year &&
      (item.statSourceId ?? 0) === source,
  );
  const average = split?.appliedAverage;
  if (typeof average !== "number" || !Number.isFinite(average) || average <= 0) return null;
  return Math.round(average * 100) / 100;
}

function ownedPercent(value: number | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.round(value * 10) / 10;
}

function playerNode(entry: EspnPoolEntry): EspnPlayerNode | null {
  return entry.player ?? entry.playerPoolEntry?.player ?? null;
}

function catalogPlayer(
  entry: EspnPoolEntry,
  year: number,
): CatalogPlayer | null {
  const player = playerNode(entry);
  const team = teamCodeFromProId(player?.proTeamId);
  const name = player?.fullName?.trim();
  if (!player?.id || !name || !team) return null;
  const average = Math.round(seasonAverage(player.stats, year) * 100) / 100;
  return {
    id: String(player.id),
    name,
    team,
    avgPoints: average,
    available: isAvailable(player.injuryStatus, player.injured),
    positions: positionsFrom(player),
    percentOwned: ownedPercent(player.ownership?.percentOwned),
    percentStarted: ownedPercent(player.ownership?.percentStarted),
    recentAverage: recentAverage(player.stats, year),
    last30Average: splitAverage(player.stats, year, `03${year}`, 0),
    rosAverage: splitAverage(player.stats, year, `10${year}`, 1),
  };
}

interface LeaguePayload {
  teams?: Array<{
    id?: number;
    name?: string;
    location?: string;
    nickname?: string;
    owners?: string[];
    roster?: { entries?: EspnPoolEntry[] };
  }>;
}

interface FreeAgentPayload {
  players?: EspnPoolEntry[];
}

function fantasyTeamName(team: {
  name?: string;
  location?: string;
  nickname?: string;
}): string {
  return (
    team.name?.trim() ||
    `${team.location ?? ""} ${team.nickname ?? ""}`.trim() ||
    "Unnamed team"
  );
}

function rosterFrom(entries: EspnPoolEntry[] | undefined, year: number): RosterPlayer[] {
  return (entries ?? []).flatMap((entry) => {
    const player = catalogPlayer(entry, year);
    if (!player) return [];
    return [
      {
        ...player,
        streamable: entry.lineupSlotId === BENCH_SLOT && player.available,
        ir: entry.lineupSlotId === IR_SLOT,
      },
    ];
  });
}

export function parseLeagueSnapshot(
  leaguePayload: unknown,
  freeAgentPayload: unknown,
  swid: string,
  year: number,
): LeagueSnapshot {
  const league = leaguePayload as LeaguePayload;
  const sourceTeams = league.teams ?? [];
  const ownerId = swid.trim().toLowerCase();

  const catalog: CatalogPlayer[] = [];
  for (const team of sourceTeams) {
    for (const entry of team.roster?.entries ?? []) {
      const player = catalogPlayer(entry, year);
      if (player) catalog.push(player);
    }
  }

  const teams: FantasyTeam[] = sourceTeams.flatMap((team) => {
    if (team.id == null) return [];
    const yours = (team.owners ?? []).some(
      (owner) => owner.toLowerCase() === ownerId,
    );
    return [
      {
        id: String(team.id),
        name: fantasyTeamName(team),
        yours,
        roster: rosterFrom(team.roster?.entries, year),
      },
    ];
  });

  if (teams.length === 0) {
    throw new Error("ESPN did not return any teams for this league.");
  }

  const mine = teams.find((team) => team.yours) ?? teams[0];
  const roster = mine.roster;

  const freeAgents = ((freeAgentPayload as FreeAgentPayload).players ?? []).flatMap(
    (entry) => {
      if (entry.status !== "FREEAGENT") return [];
      const player = catalogPlayer(entry, year);
      if (!player || !player.available || player.avgPoints <= 0) return [];
      return [
        {
          id: player.id,
          name: player.name,
          team: player.team,
          avgPoints: player.avgPoints,
          positions: player.positions,
        } satisfies FreeAgent,
      ];
    },
  );

  return { teamName: mine.name, roster, teams, catalog, freeAgents };
}

export function applyCatalog(
  roster: RosterPlayer[],
  catalog: CatalogPlayer[],
): RosterPlayer[] {
  return roster.map((player) => {
    const match =
      catalog.find((item) => item.id === player.id) ??
      findByName(catalog, player);
    if (!match) return player;
    return {
      ...player,
      avgPoints: match.avgPoints,
      available: match.available,
    };
  });
}

export interface DraftPick {
  playerId: string;
  round: number;
  overall: number;
  bid: number;
}

export function parseDraftPicks(payload: unknown): DraftPick[] {
  const picks = (payload as { draftDetail?: { picks?: Array<{
    playerId?: number;
    roundId?: number;
    overallPickNumber?: number;
    bidAmount?: number;
  }> } }).draftDetail?.picks;
  if (!Array.isArray(picks)) return [];
  return picks.flatMap((pick) => {
    if (pick.playerId == null || pick.roundId == null || pick.overallPickNumber == null) {
      return [];
    }
    return [
      {
        playerId: String(pick.playerId),
        round: pick.roundId,
        overall: pick.overallPickNumber,
        bid: typeof pick.bidAmount === "number" ? pick.bidAmount : 0,
      },
    ];
  });
}

export function withDraftPicks(
  teams: FantasyTeam[],
  picks: DraftPick[],
): FantasyTeam[] {
  const byPlayer = new Map(picks.map((pick) => [pick.playerId, pick]));
  return teams.map((team) => ({
    ...team,
    roster: team.roster.map((player) => {
      const pick = byPlayer.get(player.id);
      if (!pick) return player;
      return {
        ...player,
        draftRound: pick.round,
        overallPick: pick.overall,
        auctionPrice: pick.bid > 0 ? pick.bid : null,
      };
    }),
  }));
}

function findByName(
  catalog: CatalogPlayer[],
  player: RosterPlayer,
): CatalogPlayer | undefined {
  const name = player.name.trim().toLowerCase();
  if (!name) return undefined;
  const matches = catalog.filter((item) => item.name.trim().toLowerCase() === name);
  return (
    matches.find((item) => item.team === player.team) ??
    (matches.length === 1 ? matches[0] : undefined)
  );
}
