import { describe, expect, it } from "vitest";

import { pitchTrade } from "./trade-pitch";
import type { TradePlayerView, TradeSuggestion } from "./trades";
import type { TeamCode } from "./teams";

function player(
  name: string,
  avgPoints: number,
  extras: Partial<TradePlayerView> = {},
): TradePlayerView {
  return {
    id: name.toLowerCase().replace(/\s+/g, "-"),
    name,
    team: "BOS" as TeamCode,
    avgPoints,
    recentAverage: null,
    percentOwned: null,
    percentStarted: null,
    draftRound: null,
    overallPick: null,
    auctionPrice: null,
    nextThreeGames: 0,
    playoffGames: 0,
    restValue: 0,
    aboveReplacement: 0,
    ...extras,
  };
}

function trade(overrides: Partial<TradeSuggestion> = {}): TradeSuggestion {
  return {
    id: "them:a+b:star",
    partnerId: "them",
    partnerName: "Theirs",
    kind: "2-for-1",
    send: [player("Miles Bridges", 24), player("Jordan Clarkson", 22)],
    receive: [player("Jalen Johnson", 36)],
    yourGain: 12,
    theirGain: 8.4,
    longTermGain: 40,
    theirLongTermGain: 0,
    playerEdge: 20,
    perGameEdge: 8,
    packageBump: null,
    thisWeekGain: 2,
    theirThisWeekGain: 0,
    seasonGap: -13,
    playoffGameGap: 0,
    quiet: false,
    ...overrides,
  };
}

describe("pitchTrade", () => {
  it("opens with their lineup gain and the roster spot they open", () => {
    const pitch = pitchTrade(trade());

    expect(pitch.opener).toBe(
      "Send me Jalen Johnson for Miles Bridges and Jordan Clarkson. You come out ahead by 8.4 points over the next three matchups, and the extra body means you drop the player you were least likely to start.",
    );
    expect(pitch.reasons).toEqual([]);
    expect(pitch.message).toBe(pitch.opener);
  });

  it("keeps the lines that make their side look better and drops a down week", () => {
    const pitch = pitchTrade(
      trade({
        theirThisWeekGain: 3.2,
        seasonGap: -13,
        playoffGameGap: -4,
        send: [
          player("Miles Bridges", 24, {
            recentAverage: 31.2,
            nextThreeGames: 9,
            playoffGames: 12,
            percentStarted: 61.2,
          }),
          player("Jordan Clarkson", 22, {
            recentAverage: 23,
            nextThreeGames: 8,
            playoffGames: 11,
            percentStarted: 54,
          }),
        ],
        receive: [
          player("Jalen Johnson", 36, {
            recentAverage: 28.4,
            nextThreeGames: 6,
            playoffGames: 10,
            percentStarted: 90,
          }),
        ],
      }),
    );

    expect(pitch.reasons).toEqual([
      "It helps the rest of this matchup too, about 3.2 points.",
      "Jalen Johnson is at 28.4 over the last 15, under a 36 season average, so the name on the card is ahead of the recent run.",
      "Miles Bridges is at 31.2 over the last 15, above a 24 season average.",
      "Both match or beat Jalen Johnson's playoff schedule: Miles Bridges has 12 and Jordan Clarkson has 11.",
    ]);
    expect(pitch.message.startsWith(pitch.opener)).toBe(true);
    expect(pitch.reasons.join(" ")).not.toContain("season card");
  });

  it("leaves out a week that costs them points", () => {
    const pitch = pitchTrade(trade({ theirThisWeekGain: -6 }));

    expect(pitch.message).not.toContain("this matchup");
  });

  it("uses the season card and auction price when both favor them", () => {
    const pitch = pitchTrade(
      trade({
        quiet: true,
        seasonGap: 1,
        send: [
          player("Miles Bridges", 28, { auctionPrice: 18, nextThreeGames: 1 }),
          player("Jordan Clarkson", 26, { auctionPrice: 14, nextThreeGames: 1 }),
        ],
        receive: [player("Jalen Johnson", 26, { auctionPrice: 22, nextThreeGames: 4 })],
      }),
    );

    expect(pitch.reasons).toEqual([
      "On season average the two sit at 27 per game, against 26 for Jalen Johnson.",
      "The two went for $32 at auction, against $22 for Jalen Johnson.",
    ]);
  });

  it("does not claim a lineup win when their side loses the next three matchups", () => {
    const pitch = pitchTrade(
      trade({
        theirGain: -126.1,
        theirThisWeekGain: -40,
        packageBump: 112.4,
        seasonGap: -20,
        send: [player("Brandin Podziemski", 32), player("Jaren Jackson Jr.", 27.4)],
        receive: [player("Shai Gilgeous-Alexander", 50.2)],
      }),
    );

    expect(pitch.opener).toBe(
      "Send me Shai Gilgeous-Alexander for Brandin Podziemski and Jaren Jackson Jr. I want the one lineup spot, and you get two players instead of a one-for-one.",
    );
    expect(pitch.message).not.toContain("come out ahead");
    expect(pitch.reasons).toEqual([
      "Brandin Podziemski averages 32 and Jaren Jackson Jr. averages 27.4, so the extra player is a starter and not a throw-in.",
      "The one-for-one is thinner for you by about 112.4 points over these three matchups, which is why the second player is in the deal.",
    ]);
  });
});
