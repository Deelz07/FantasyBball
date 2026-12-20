import { describe, expect, it } from "vitest";

import {
  activeRosterLimit,
  inferWeekLength,
  matchupSpansFromSchedule,
  playoffMatchupIds,
  projectSpans,
  remainingMatchupIds,
} from "./matchup-calendar";

const known = [
  { matchupPeriod: 2, periods: [7, 8, 9, 10, 11, 12, 13] },
  { matchupPeriod: 4, periods: [21, 22, 23, 24, 25, 26, 27] },
  { matchupPeriod: 5, periods: [28, 29, 30, 31, 32, 33] },
];

describe("matchup calendar", () => {
  it("projects a full week from the latest scored matchup", () => {
    expect(inferWeekLength(known)).toBe(7);
    expect(projectSpans(known, [5, 6, 20]).map((span) => span.scoringPeriods)).toEqual([
      [28, 29, 30, 31, 32, 33, 34],
      [35, 36, 37, 38, 39, 40, 41],
      [133, 134, 135, 136, 137, 138, 139],
    ]);
  });

  it("reads played scoring periods and the playoff weeks from the league", () => {
    const payload = {
      schedule: [
        { matchupPeriodId: 5, home: { pointsByScoringPeriod: { "28": 10, "29": 4 } } },
        { matchupPeriodId: 5, away: { pointsByScoringPeriod: { "30": 8 } } },
      ],
      settings: {
        scheduleSettings: {
          matchupPeriodCount: 19,
          playoffMatchupPeriodLength: 2,
          playoffTeamCount: 4,
          matchupPeriods: {
            "19": [19],
            "20": [20, 21],
            "21": [22, 23],
          },
        },
        rosterSettings: {
          lineupSlotCounts: { "0": 1, "12": 3, "13": 1 },
        },
      },
    };

    expect(matchupSpansFromSchedule(payload)).toEqual([
      { matchupPeriod: 5, periods: [28, 29, 30] },
    ]);
    expect(playoffMatchupIds(payload)).toEqual([20, 21, 22, 23]);
    expect(activeRosterLimit(payload)).toBe(4);
    expect(remainingMatchupIds(payload, 5, [20, 21, 22, 23])).toEqual([
      5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
    ]);
    expect(remainingMatchupIds({}, 8, [20])).toEqual([8, 9, 10, 11, 20]);
  });
});
