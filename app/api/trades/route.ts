import { NextResponse } from "next/server";

import { parseDraftPicks, parseLeagueSnapshot, withDraftPicks } from "@/lib/espn-fantasy";
import {
  activeRosterLimit,
  playoffMatchupIds,
  projectSpans,
  matchupSpansFromSchedule,
  remainingMatchupIds,
} from "@/lib/matchup-calendar";
import { parseOpponentFactors } from "@/lib/opponent";
import { datesForPeriods, parseProSchedule } from "@/lib/pro-schedule";
import { buildOpponents } from "@/lib/schedule";
import { rankProjectionGaps } from "@/lib/projection-gaps";
import { findTrades, type TradeCalendar } from "@/lib/trades";

export const dynamic = "force-dynamic";

const LEAGUE_URL = "https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba";
const STANDINGS_URL =
  "https://site.api.espn.com/apis/v2/sports/basketball/nba/standings";

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Add ${name} to .env.local. League id, season year, SWID, and espn_s2 are all required.`,
    );
  }
  return value;
}

async function readJson(response: Response, label: string): Promise<unknown> {
  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("ESPN refused these cookies. Copy a fresh SWID and espn_s2.");
    }
    throw new Error(`${label} returned HTTP ${response.status}.`);
  }
  return response.json();
}

function windowRange(dates: string[], matchups: number[]) {
  return {
    matchups,
    start: dates[0] ?? null,
    end: dates.at(-1) ?? null,
  };
}

export async function GET() {
  try {
    const leagueId = requiredEnv("ESPN_LEAGUE_ID");
    const year = Number(requiredEnv("ESPN_YEAR"));
    const swid = requiredEnv("ESPN_SWID");
    const espnS2 = requiredEnv("ESPN_S2");
    if (!Number.isInteger(year)) {
      throw new Error("ESPN_YEAR must be the season's ending year, such as 2027.");
    }

    const cookie = `SWID=${swid}; espn_s2=${espnS2}`;
    const headers = { Cookie: cookie, Accept: "application/json" };
    const [leagueResponse, scheduleResponse, standingsResponse] = await Promise.all([
      fetch(
        `${LEAGUE_URL}/seasons/${year}/segments/0/leagues/${leagueId}?view=mTeam&view=mRoster&view=mSettings&view=mDraftDetail&view=mMatchup`,
        { headers, cache: "no-store" },
      ),
      fetch(`${LEAGUE_URL}/seasons/${year}?view=proTeamSchedules_wl`, {
        headers,
        next: { revalidate: 21_600 },
      }),
      fetch(STANDINGS_URL, {
        headers: { Accept: "application/json" },
        next: { revalidate: 21_600 },
      }),
    ]);

    const league = (await readJson(leagueResponse, "ESPN league")) as {
      status?: { currentMatchupPeriod?: number; latestScoringPeriod?: number };
    };
    const current = league.status?.currentMatchupPeriod;
    const latest = league.status?.latestScoringPeriod ?? 1;
    if (!current) {
      throw new Error("ESPN did not include the current matchup period.");
    }

    const known = matchupSpansFromSchedule(league);
    const playoffIds = playoffMatchupIds(league);
    const nextIds = [current + 1, current + 2, current + 3];
    const restIds = remainingMatchupIds(league, current, playoffIds);
    const spans = new Map(
      projectSpans(known, [...new Set([current, ...nextIds, ...restIds])]).map((span) => [
        span.matchupPeriod,
        span.scoringPeriods,
      ]),
    );
    const schedule = parseProSchedule(await readJson(scheduleResponse, "ESPN schedule"));
    const thisDates = datesForPeriods(
      (spans.get(current) ?? []).filter((period) => period >= latest),
      schedule.periodDates,
    );
    const nextDates = datesForPeriods(
      nextIds.flatMap((id) => spans.get(id) ?? []),
      schedule.periodDates,
    );
    const playoffDates = datesForPeriods(
      playoffIds.flatMap((id) => spans.get(id) ?? []),
      schedule.periodDates,
    );
    const restDates = datesForPeriods(
      restIds.flatMap((id) => spans.get(id) ?? []),
      schedule.periodDates,
    );
    if (nextDates.length === 0 || restDates.length === 0) {
      throw new Error("ESPN did not include enough upcoming games to price trades.");
    }

    const dates = [...new Set([...thisDates, ...nextDates, ...playoffDates, ...restDates])].sort();
    const indexOf = new Map(dates.map((date, index) => [date, index]));
    const calendar: TradeCalendar = {
      dates,
      thisWeek: thisDates.flatMap((date) => {
        const index = indexOf.get(date);
        return index == null ? [] : [index];
      }),
      nextThree: nextDates.flatMap((date) => {
        const index = indexOf.get(date);
        return index == null ? [] : [index];
      }),
      playoff: playoffDates.flatMap((date) => {
        const index = indexOf.get(date);
        return index == null ? [] : [index];
      }),
      rest: restDates.flatMap((date) => {
        const index = indexOf.get(date);
        return index == null ? [] : [index];
      }),
    };

    const snapshot = parseLeagueSnapshot(league, { players: [] }, swid, year);
    const teams = withDraftPicks(snapshot.teams, parseDraftPicks(league));
    const yours = teams.find((team) => team.yours);
    if (!yours) {
      throw new Error("ESPN did not match ESPN_SWID to a team in this league.");
    }

    const standings = await readJson(standingsResponse, "ESPN standings");
    const suggestions = findTrades(
      teams,
      calendar,
      buildOpponents(schedule.games, dates),
      parseOpponentFactors(standings),
      activeRosterLimit(league),
    );

    return NextResponse.json({
      yourTeamId: yours.id,
      yourTeamName: yours.name,
      windows: {
        thisWeek: windowRange(thisDates, [current]),
        nextThree: windowRange(nextDates, nextIds),
        playoff: windowRange(playoffDates, playoffIds),
        rest: windowRange(restDates, restIds),
      },
      suggestions,
      gaps: rankProjectionGaps(teams),
    });
  } catch (error) {
    console.error("Unable to price trades", error);
    const message =
      error instanceof Error ? error.message : "Trade suggestions are temporarily unavailable.";
    const status = message.startsWith("Add ESPN_") ? 500 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
