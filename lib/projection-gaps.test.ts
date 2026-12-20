import { describe, expect, it } from "vitest";

import type { FantasyTeam } from "./espn-fantasy";
import type { RosterPlayer } from "./optimizer";
import { rankProjectionGaps } from "./projection-gaps";

function player(
  id: string,
  name: string,
  season: number | null,
  last30: number | null,
  ros: number | null,
): RosterPlayer {
  return {
    id,
    name,
    team: "BOS",
    streamable: false,
    available: true,
    avgPoints: season,
    positions: ["SF"],
    last30Average: last30,
    rosAverage: ros,
  };
}

function team(
  id: string,
  name: string,
  yours: boolean,
  roster: RosterPlayer[],
): FantasyTeam {
  return { id, name, yours, roster };
}

describe("rankProjectionGaps", () => {
  const teams = [
    team("1", "Mine", true, [
      player("hot", "Hot Streak", 30, 50, 28),
      player("keep", "Quiet Star", 22, 24, 46),
    ]),
    team("2", "Theirs", false, [
      player("cheap", "Cold Name", 20, 21, 45),
      player("fair", "Steady", 35, 36, 36),
    ]),
  ];

  it("buys a player whose projection ranks well ahead of the season and last 30", () => {
    const cheap = rankProjectionGaps(teams, 1).find((gap) => gap.name === "Cold Name");
    expect(cheap).toMatchObject({
      signal: "buy",
      fantasyTeamName: "Theirs",
      rosRank: 2,
      seasonRank: 4,
      last30Rank: 4,
      seasonGap: 2,
      last30Gap: 2,
    });
    expect(cheap?.note).toContain("above the season rank");
    expect(cheap?.note).toContain("above the last 30");
  });

  it("sells a player on your roster whose last 30 ranks ahead of the projection", () => {
    const hot = rankProjectionGaps(teams, 1).find((gap) => gap.name === "Hot Streak");
    expect(hot).toMatchObject({
      signal: "sell",
      yours: true,
      rosRank: 4,
      last30Rank: 1,
      last30Gap: -3,
    });
    expect(hot?.note).toContain("Last 30 is 3 spots above the projection");
  });

  it("holds your player when the projection ranks him ahead of the current lines", () => {
    const keep = rankProjectionGaps(teams, 1).find((gap) => gap.name === "Quiet Star");
    expect(keep?.signal).toBe("hold");
    expect(keep?.seasonGap).toBeGreaterThan(0);
  });

  it("leaves a player off the board when the ranks agree", () => {
    expect(rankProjectionGaps(teams, 1).some((gap) => gap.name === "Steady")).toBe(false);
  });

  it("shares a rank when two averages match", () => {
    const tied = rankProjectionGaps(
      [
        team("1", "Mine", true, [
          player("a", "Alpha", 40, 40, 20),
          player("b", "Beta", 40, 30, 30),
        ]),
      ],
      1,
    );
    expect(tied.find((gap) => gap.name === "Alpha")?.seasonRank).toBe(1);
    expect(tied.find((gap) => gap.name === "Beta")?.seasonRank).toBe(1);
  });

  it("ignores a gap smaller than the cutoff", () => {
    expect(rankProjectionGaps(teams, 10)).toEqual([]);
  });

  it("skips a player whose hot last 30 outruns the projection by more than the season discount", () => {
    const roster = Array.from({ length: 30 }, (_, index) => {
      const value = 60 - index;
      return player(`p${index}`, `P${index}`, value, value, value);
    });
    roster[10] = player("hot", "Recent Heater", 20, 58, 40);
    const gaps = rankProjectionGaps(
      [
        team("1", "Mine", true, [roster[0]]),
        team("2", "Theirs", false, roster.slice(1)),
      ],
      8,
    );
    expect(gaps.some((gap) => gap.name === "Recent Heater")).toBe(false);
  });
});
