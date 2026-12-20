import { describe, expect, it } from "vitest";

import { buildOpponents } from "./schedule";
import type { TeamCode } from "./teams";
import { findTrades, type TradeAsset, type TradeCalendar, type TradeTeam } from "./trades";

const dates = [
  "2026-11-22",
  "2026-11-24",
  "2026-11-25",
  "2026-11-26",
  "2027-03-20",
  "2027-03-21",
];

const calendar: TradeCalendar = {
  dates,
  thisWeek: [0],
  nextThree: [1, 2, 3],
  playoff: [4, 5],
  rest: [1, 2, 3, 4, 5],
};

function asset(
  id: string,
  name: string,
  team: TeamCode,
  avgPoints: number,
): TradeAsset {
  return { id, name, team, avgPoints, available: true };
}

function team(
  id: string,
  name: string,
  yours: boolean,
  roster: TradeAsset[],
): TradeTeam {
  return { id, name, yours, roster };
}

describe("findTrades", () => {
  const opponents = buildOpponents(
    [
      { id: "1", date: "2026-11-24", home: "BOS", away: "DEN" },
      { id: "2", date: "2026-11-24", home: "LAL", away: "MIA" },
      { id: "3", date: "2026-11-25", home: "BOS", away: "DEN" },
      { id: "4", date: "2026-11-25", home: "LAL", away: "MIA" },
      { id: "5", date: "2026-11-26", home: "NYK", away: "ATL" },
      { id: "6", date: "2027-03-20", home: "BOS", away: "CHI" },
      { id: "7", date: "2027-03-21", home: "BOS", away: "CHI" },
    ],
    dates,
  );
  const stars = Array.from({ length: 10 }, (_, index) =>
    asset(`star-${index}`, `Star ${index}`, "NYK", 40),
  );
  const theirs = Array.from({ length: 10 }, (_, index) =>
    asset(`lal-${index}`, `Laker ${index}`, "LAL", 40),
  );

  it("keeps the better rest-of-season player and drops a short-window downgrade", () => {
    const suggestions = findTrades(
      [
        team("me", "Mine", true, [...stars, asset("famous", "Famous", "ATL", 30)]),
        team("them", "Theirs", false, [
          ...theirs,
          asset("role", "Role", "BOS", 34),
          asset("stream", "Stream", "BOS", 18),
        ]),
      ],
      calendar,
      opponents,
    );

    const trade = suggestions.find((item) => item.receive.some((player) => player.id === "role"));
    expect(trade).toMatchObject({
      partnerName: "Theirs",
      kind: "1-for-1",
      yourGain: 12,
      theirGain: 2,
      longTermGain: 36,
      theirLongTermGain: -22,
      playerEdge: 74,
      thisWeekGain: 0,
      seasonGap: -4,
      playoffGameGap: 2,
      quiet: false,
    });
    expect(trade?.send[0]).toMatchObject({ id: "famous", restValue: 22 });
    expect(trade?.receive[0]).toMatchObject({
      name: "Role",
      restValue: 96,
      nextThreeGames: 2,
      playoffGames: 2,
    });
    expect(suggestions.some((item) => item.receive.some((player) => player.id === "stream"))).toBe(
      false,
    );
  });

  it("drops a two-for-one that gives away an extra player for the same gain", () => {
    const thin = buildOpponents(
      [
        { id: "a", date: "2026-11-24", home: "ATL", away: "MIA" },
        { id: "b", date: "2026-11-25", home: "BOS", away: "DEN" },
      ],
      dates,
    );
    const suggestions = findTrades(
      [
        team("me", "Mine", true, [
          asset("anchor", "Anchor", "ATL", 50),
          asset("famous", "Famous", "ATL", 30),
          asset("extra", "Extra", "ATL", 20),
        ]),
        team("them", "Theirs", false, [
          asset("anchor-2", "Anchor 2", "BOS", 50),
          asset("role", "Role", "BOS", 18),
        ]),
      ],
      calendar,
      thin,
      {},
      13,
      1,
    );

    expect(suggestions).toEqual([]);
  });

  it("keeps a two-for-one when the second player is what moves their lineup", () => {
    const split = buildOpponents(
      [
        { id: "d1a", date: "2026-11-24", home: "BOS", away: "CHI" },
        { id: "d1b", date: "2026-11-24", home: "NYK", away: "ORL" },
        { id: "d2", date: "2026-11-25", home: "ATL", away: "MIA" },
      ],
      dates,
    );
    const suggestions = findTrades(
      [
        team("me", "Mine", true, [
          asset("anchor", "Anchor", "BOS", 40),
          asset("piece-a", "Piece A", "ATL", 36),
          asset("piece-b", "Piece B", "MIA", 34),
        ]),
        team("them", "Theirs", false, [
          asset("better-1", "Better 1", "CHI", 60),
          asset("better-2", "Better 2", "NYK", 55),
          asset("star", "Star", "BOS", 50),
        ]),
      ],
      calendar,
      split,
      {},
      13,
      2,
    );

    expect(suggestions).toContainEqual(
      expect.objectContaining({
        kind: "2-for-1",
        yourGain: 8,
        theirGain: 14,
        longTermGain: 8,
        playerEdge: 88,
        perGameEdge: 8,
        quiet: false,
      }),
    );
    expect(
      suggestions.find((trade) => trade.kind === "2-for-1" && trade.yourGain === 8)?.send.map(
        (player) => player.id,
      ),
    ).toEqual(["piece-a", "piece-b"]);
  });

  it("drops a 2-for-1 when the star does not beat both players above the waiver line", () => {
    const split = buildOpponents(
      [
        { id: "day-1", date: "2026-11-24", home: "BOS", away: "CHI" },
        { id: "day-2", date: "2026-11-25", home: "ATL", away: "MIA" },
        { id: "day-3", date: "2026-11-26", home: "BOS", away: "NYK" },
      ],
      dates,
    );
    const suggestions = findTrades(
      [
        team("me", "Mine", true, [
          asset("piece-a", "Piece A", "ATL", 46),
          asset("piece-b", "Piece B", "MIA", 44),
        ]),
        team("them", "Theirs", false, [asset("star", "Star", "BOS", 60)]),
      ],
      calendar,
      split,
      {},
      13,
      2,
    );

    expect(
      suggestions.some(
        (trade) => trade.kind === "2-for-1" && trade.receive.some((player) => player.id === "star"),
      ),
    ).toBe(false);
  });

  it("keeps the second 32-point player instead of throwing him into a 2-for-1", () => {
    const nights = buildOpponents(
      [
        { id: "role-game", date: "2026-11-24", home: "BOS", away: "ATL" },
        { id: "star-game", date: "2026-11-25", home: "MIA", away: "CHI" },
      ],
      dates,
    );
    const suggestions = findTrades(
      [
        team("me", "Mine", true, [
          asset("role-a", "Role A", "BOS", 32),
          asset("role-b", "Role B", "ATL", 32),
        ]),
        team("them", "Theirs", false, [
          asset("keep-1", "Keep 1", "CHI", 70),
          asset("keep-2", "Keep 2", "CHI", 70),
          asset("star", "Star", "MIA", 60),
        ]),
      ],
      calendar,
      nights,
      {},
      13,
      2,
    );

    expect(suggestions.some((trade) => trade.kind === "2-for-1")).toBe(false);
    expect(suggestions).toContainEqual(
      expect.objectContaining({
        kind: "1-for-1",
        yourGain: 28,
        theirGain: 4,
        longTermGain: 28,
        playerEdge: 308,
      }),
    );
  });

  it("skips a swap that only helps one roster", () => {
    const everyNight = buildOpponents(
      [1, 2, 3].flatMap((day) => [
        { id: `atl-${day}`, date: dates[day], home: "ATL" as const, away: "MIA" as const },
        { id: `bos-${day}`, date: dates[day], home: "BOS" as const, away: "DEN" as const },
      ]),
      dates,
    );

    expect(
      findTrades(
        [
          team("me", "Mine", true, [asset("ace", "Ace", "ATL", 30)]),
          team("them", "Theirs", false, [asset("bench", "Bench", "BOS", 10)]),
        ],
        calendar,
        everyNight,
      ),
    ).toEqual([]);
  });
});
