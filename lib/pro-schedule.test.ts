import { describe, expect, it } from "vitest";

import { datesForPeriods, easternDate, parseProSchedule } from "./pro-schedule";

describe("parseProSchedule", () => {
  it("dates a tipoff in Eastern time and keeps one copy of each game", () => {
    expect(easternDate(1795395600000)).toBe("2026-11-22");

    const schedule = parseProSchedule({
      settings: {
        proTeams: [
          {
            proGamesByScoringPeriod: {
              "34": [
                {
                  id: 9,
                  date: 1795395600000,
                  homeProTeamId: 18,
                  awayProTeamId: 11,
                  scoringPeriodId: 34,
                },
              ],
            },
          },
          {
            proGamesByScoringPeriod: {
              "34": [
                {
                  id: 9,
                  date: 1795395600000,
                  homeProTeamId: 18,
                  awayProTeamId: 11,
                  scoringPeriodId: 34,
                },
              ],
            },
          },
        ],
      },
    });

    expect(schedule.games).toEqual([
      { id: "9", date: "2026-11-22", home: "NYK", away: "IND" },
    ]);
    expect(datesForPeriods([34, 35], schedule.periodDates)).toEqual(["2026-11-22"]);
  });
});
