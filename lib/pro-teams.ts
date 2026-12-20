import { normalizeEspnAbbreviation, type TeamCode } from "./teams";

const PRO_TEAM_BY_ID: Record<number, string> = {
  1: "ATL",
  2: "BOS",
  3: "NOP",
  4: "CHI",
  5: "CLE",
  6: "DAL",
  7: "DEN",
  8: "DET",
  9: "GSW",
  10: "HOU",
  11: "IND",
  12: "LAC",
  13: "LAL",
  14: "MIA",
  15: "MIL",
  16: "MIN",
  17: "BKN",
  18: "NYK",
  19: "ORL",
  20: "PHL",
  21: "PHO",
  22: "POR",
  23: "SAC",
  24: "SAS",
  25: "OKC",
  26: "UTA",
  27: "WAS",
  28: "TOR",
  29: "MEM",
  30: "CHA",
};

export function teamCodeFromProId(proTeamId: number | undefined): TeamCode | null {
  if (proTeamId == null) return null;
  return normalizeEspnAbbreviation(PRO_TEAM_BY_ID[proTeamId] ?? "");
}
