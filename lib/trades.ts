import { clampOpponentFactor } from "./opponent";
import { DAILY_CAP } from "./optimizer";
import type { TeamCode } from "./teams";

const THEIR_MIN_GAIN = 1;
const THEIR_PACKAGE_BUMP = 5;
const MIN_PLAYER_EDGE = 1;
const PLAYOFF_DAY_WEIGHT = 2;
const QUALITY_GAMES = 10;
const SEASON_WEIGHT = 0.8;
const REPLACEMENT_PPG = 28;
const CONSOLIDATION_MIN_GAIN = 20;
const CONSOLIDATION_MIN_BUMP = 15;
const ONE_FOR_ONE_LIMIT = 20;
const TWO_FOR_ONE_LIMIT = 12;
const CONSOLIDATION_LIMIT = 8;

export interface TradeAsset {
  id: string;
  name: string;
  team: TeamCode;
  avgPoints: number | null;
  available: boolean;
  ir?: boolean;
  recentAverage?: number | null;
  percentOwned?: number | null;
  percentStarted?: number | null;
  draftRound?: number | null;
  overallPick?: number | null;
  auctionPrice?: number | null;
}

export interface TradeTeam {
  id: string;
  name: string;
  yours: boolean;
  roster: TradeAsset[];
}

export interface TradeCalendar {
  dates: string[];
  thisWeek: number[];
  nextThree: number[];
  playoff: number[];
  rest: number[];
}

export interface TradePlayerView {
  id: string;
  name: string;
  team: TeamCode;
  avgPoints: number;
  recentAverage: number | null;
  percentOwned: number | null;
  percentStarted: number | null;
  draftRound: number | null;
  overallPick: number | null;
  auctionPrice: number | null;
  nextThreeGames: number;
  playoffGames: number;
  restValue: number;
  aboveReplacement: number;
}

export interface TradeSuggestion {
  id: string;
  partnerId: string;
  partnerName: string;
  kind: "1-for-1" | "2-for-1";
  send: TradePlayerView[];
  receive: TradePlayerView[];
  yourGain: number;
  theirGain: number;
  longTermGain: number;
  theirLongTermGain: number;
  playerEdge: number;
  perGameEdge: number;
  packageBump: number | null;
  thisWeekGain: number;
  theirThisWeekGain: number;
  seasonGap: number;
  playoffGameGap: number;
  quiet: boolean;
}

function roundPoints(value: number): number {
  return Math.round(value * 10) / 10;
}

function perGameSurplus(player: TradeAsset): number {
  return production(player) - REPLACEMENT_PPG;
}

function perGamePackageEdge(send: TradeAsset[], receive: TradeAsset[]): number {
  const incoming = receive.reduce((total, player) => total + perGameSurplus(player), 0);
  const outgoing = send.reduce((total, player) => total + perGameSurplus(player), 0);
  return incoming - outgoing;
}

function tradable(player: TradeAsset): player is TradeAsset & { avgPoints: number } {
  return Boolean(
    player.available &&
      !player.ir &&
      player.avgPoints != null &&
      player.avgPoints > 0,
  );
}

function production(player: TradeAsset): number {
  const season = player.avgPoints ?? 0;
  if (season <= 0) return 0;
  if (player.recentAverage == null || player.recentAverage <= 0) return season;
  return season * SEASON_WEIGHT + player.recentAverage * (1 - SEASON_WEIGHT);
}

function dayScore(
  player: TradeAsset,
  day: number,
  opponents: Record<TeamCode, (TeamCode | null)[]>,
  factors: Partial<Record<TeamCode, number>>,
): number {
  const rate = production(player);
  if (!player.available || player.ir || rate <= 0) return 0;
  const opponent = opponents[player.team]?.[day];
  if (!opponent) return 0;
  return rate * clampOpponentFactor(factors[opponent]);
}

function restDays(calendar: TradeCalendar): number[] {
  if (calendar.rest.length > 0) return calendar.rest;
  return [...new Set([...calendar.nextThree, ...calendar.playoff])];
}

function daySurplus(player: TradeAsset, raw: number): number | null {
  if (raw <= 0) return null;
  const rate = production(player);
  if (rate <= 0) return null;
  return raw - REPLACEMENT_PPG * (raw / rate);
}

function surplusLineup(
  roster: TradeAsset[],
  day: number,
  scores: Map<string, number[]>,
  dailyCap: number,
): number {
  return roster
    .map((player) => daySurplus(player, scores.get(player.id)?.[day] ?? 0))
    .filter((value): value is number => value != null)
    .sort((a, b) => b - a)
    .slice(0, dailyCap)
    .reduce((total, value) => total + value, 0);
}

function weightedValueOver(
  roster: TradeAsset[],
  days: number[],
  scores: Map<string, number[]>,
  dailyCap: number,
  playoff: number[],
): number {
  const playoffDays = new Set(playoff);
  return days.reduce((total, day) => {
    const weight = playoffDays.has(day) ? PLAYOFF_DAY_WEIGHT : 1;
    return total + surplusLineup(roster, day, scores, dailyCap) * weight;
  }, 0);
}

function playerValue(
  player: TradeAsset,
  scores: Map<string, number[]>,
  calendar: TradeCalendar,
): number {
  const rate = production(player);
  if (rate <= 0) return 0;
  const playerScores = scores.get(player.id);
  const playoffDays = new Set(calendar.playoff);
  let equivalents = QUALITY_GAMES;
  const surplus = rate - REPLACEMENT_PPG;
  if (!playerScores) return surplus * equivalents;
  for (const day of calendar.rest) {
    const score = playerScores[day] ?? 0;
    if (score <= 0) continue;
    const weight = playoffDays.has(day) ? PLAYOFF_DAY_WEIGHT : 1;
    equivalents += (score / rate) * weight;
  }
  return surplus * equivalents;
}

function valueOver(
  roster: TradeAsset[],
  days: number[],
  scores: Map<string, number[]>,
  dailyCap: number,
): number {
  return days.reduce(
    (total, day) => total + surplusLineup(roster, day, scores, dailyCap),
    0,
  );
}

function gamesOn(playerId: string, days: number[], scores: Map<string, number[]>): number {
  const playerScores = scores.get(playerId);
  if (!playerScores) return 0;
  return days.filter((day) => playerScores[day] > 0).length;
}

function average(players: Array<{ avgPoints: number }>): number {
  if (players.length === 0) return 0;
  return players.reduce((total, player) => total + player.avgPoints, 0) / players.length;
}

function viewPlayer(
  player: TradeAsset,
  scores: Map<string, number[]>,
  calendar: TradeCalendar,
): TradePlayerView {
  return {
    id: player.id,
    name: player.name,
    team: player.team,
    avgPoints: player.avgPoints ?? 0,
    recentAverage: player.recentAverage ?? null,
    percentOwned: player.percentOwned ?? null,
    percentStarted: player.percentStarted ?? null,
    draftRound: player.draftRound ?? null,
    overallPick: player.overallPick ?? null,
    auctionPrice: player.auctionPrice ?? null,
    nextThreeGames: gamesOn(player.id, calendar.nextThree, scores),
    playoffGames: gamesOn(player.id, calendar.playoff, scores),
    restValue: roundPoints(playerValue(player, scores, calendar)),
    aboveReplacement: roundPoints(perGameSurplus(player)),
  };
}

function receiveWithinLimit(
  roster: TradeAsset[],
  send: TradeAsset[],
  receive: TradeAsset[],
  rosterLimit: number,
  worth: (player: TradeAsset) => number,
): TradeAsset[] | null {
  const sendIds = new Set(send.map((player) => player.id));
  let next = [...roster.filter((player) => !sendIds.has(player.id)), ...receive];
  const overflow = next.filter((player) => !player.ir).length - rosterLimit;
  if (overflow <= 0) return next;

  const incoming = new Set(receive.map((player) => player.id));
  const droppable = next
    .filter((player) => !player.ir && player.available && !incoming.has(player.id))
    .map((player) => ({ player, value: worth(player) }))
    .sort((a, b) => a.value - b.value || a.player.name.localeCompare(b.player.name));
  if (droppable.length < overflow) return null;
  const dropping = new Set(droppable.slice(0, overflow).map((item) => item.player.id));
  next = next.filter((player) => !dropping.has(player.id));
  return next;
}

function pairsOf<T>(items: T[]): Array<[T, T]> {
  const pairs: Array<[T, T]> = [];
  for (let index = 0; index < items.length; index += 1) {
    for (let inner = index + 1; inner < items.length; inner += 1) {
      pairs.push([items[index], items[inner]]);
    }
  }
  return pairs;
}

function pickConsolidations(packages: TradeSuggestion[]): TradeSuggestion[] {
  const best = new Map<string, TradeSuggestion>();
  for (const trade of packages) {
    const key = `${trade.partnerId}:${trade.receive[0]?.id ?? ""}`;
    const current = best.get(key);
    const score = trade.playerEdge + trade.longTermGain;
    const currentScore = current
      ? current.playerEdge + current.longTermGain
      : Number.NEGATIVE_INFINITY;
    if (!current || score > currentScore) best.set(key, trade);
  }
  return [...best.values()]
    .sort(compareTwoForOnes)
    .slice(0, CONSOLIDATION_LIMIT);
}

function compareSuggestions(a: TradeSuggestion, b: TradeSuggestion): number {
  if (a.playerEdge !== b.playerEdge) return b.playerEdge - a.playerEdge;
  if (a.longTermGain !== b.longTermGain) return b.longTermGain - a.longTermGain;
  if (a.playoffGameGap !== b.playoffGameGap) return b.playoffGameGap - a.playoffGameGap;
  return a.partnerName.localeCompare(b.partnerName);
}

function compareTwoForOnes(a: TradeSuggestion, b: TradeSuggestion): number {
  if (a.perGameEdge !== b.perGameEdge) return b.perGameEdge - a.perGameEdge;
  if (a.playerEdge !== b.playerEdge) return b.playerEdge - a.playerEdge;
  return a.partnerName.localeCompare(b.partnerName);
}

function dominatedByOneForOne(trade: TradeSuggestion, singles: TradeSuggestion[]): boolean {
  if (trade.send.length < 2) return false;
  return singles.some(
    (single) =>
      single.partnerId === trade.partnerId &&
      single.receive.length === trade.receive.length &&
      single.receive.every((player) => trade.receive.some((item) => item.id === player.id)) &&
      single.send.every((player) => trade.send.some((item) => item.id === player.id)) &&
      single.longTermGain >= trade.longTermGain - 0.05 &&
      trade.theirGain < single.theirGain + THEIR_PACKAGE_BUMP &&
      trade.theirLongTermGain < single.theirLongTermGain + THEIR_PACKAGE_BUMP,
  );
}

export function findTrades(
  teams: TradeTeam[],
  calendar: TradeCalendar,
  opponents: Record<TeamCode, (TeamCode | null)[]>,
  factors: Partial<Record<TeamCode, number>> = {},
  rosterLimit = 13,
  dailyCap = DAILY_CAP,
): TradeSuggestion[] {
  const mine = teams.find((team) => team.yours);
  const horizon = restDays(calendar);
  if (!mine || horizon.length === 0) return [];
  const priced: TradeCalendar = { ...calendar, rest: horizon };

  const scores = new Map<string, number[]>();
  for (const team of teams) {
    for (const player of team.roster) {
      scores.set(
        player.id,
        priced.dates.map((_, day) => dayScore(player, day, opponents, factors)),
      );
    }
  }

  const myBaseline = valueOver(mine.roster, priced.nextThree, scores, dailyCap);
  const myLongBaseline = weightedValueOver(
    mine.roster,
    priced.rest,
    scores,
    dailyCap,
    priced.playoff,
  );
  const myThisWeek = valueOver(mine.roster, priced.thisWeek, scores, dailyCap);
  const myEligible = mine.roster.filter(tradable);
  const worth = new Map<string, number>();
  for (const team of teams) {
    for (const player of team.roster) {
      worth.set(player.id, playerValue(player, scores, priced));
    }
  }
  const worthOf = (player: TradeAsset) => worth.get(player.id) ?? 0;
  const suggestions: TradeSuggestion[] = [];
  const oneForOne = new Map<string, { them: number; longThem: number }>();
  const packages: TradeSuggestion[] = [];

  function toSuggestion(
    partner: TradeTeam,
    sendAssets: TradeAsset[],
    receiveAssets: TradeAsset[],
    yourGain: number,
    theirGain: number,
    longTermGain: number,
    theirLongTermGain: number,
    playerEdge: number,
    packageBump: number | null,
    myNext: TradeAsset[],
    theirNext: TradeAsset[],
    theirThisWeek: number,
  ): TradeSuggestion {
    const send = sendAssets.map((player) => viewPlayer(player, scores, priced));
    const receive = receiveAssets.map((player) => viewPlayer(player, scores, priced));
    const seasonGap = roundPoints(average(send) - average(receive));
    return {
      id: `${partner.id}:${send.map((player) => player.id).join("+")}:${receive.map((player) => player.id).join("+")}`,
      partnerId: partner.id,
      partnerName: partner.name,
      kind: send.length > 1 ? "2-for-1" : "1-for-1",
      send,
      receive,
      yourGain,
      theirGain,
      longTermGain,
      theirLongTermGain,
      playerEdge,
      perGameEdge: roundPoints(perGamePackageEdge(sendAssets, receiveAssets)),
      packageBump,
      thisWeekGain: roundPoints(
        valueOver(myNext, priced.thisWeek, scores, dailyCap) - myThisWeek,
      ),
      theirThisWeekGain: roundPoints(
        valueOver(theirNext, priced.thisWeek, scores, dailyCap) - theirThisWeek,
      ),
      seasonGap,
      playoffGameGap:
        receive.reduce((total, player) => total + player.playoffGames, 0) -
        send.reduce((total, player) => total + player.playoffGames, 0),
      quiet: seasonGap >= 0,
    };
  }

  for (const partner of teams) {
    if (partner.yours || partner.id === mine.id) continue;
    const theirEligible = partner.roster.filter(tradable);
    if (theirEligible.length === 0 || myEligible.length === 0) continue;
    const theirBaseline = valueOver(partner.roster, priced.nextThree, scores, dailyCap);
    const theirLongBaseline = weightedValueOver(
      partner.roster,
      priced.rest,
      scores,
      dailyCap,
      priced.playoff,
    );
    const theirThisWeek = valueOver(partner.roster, priced.thisWeek, scores, dailyCap);

    const offers: Array<{ send: TradeAsset[]; receive: TradeAsset[] }> = [];
    for (const send of myEligible) {
      for (const receive of theirEligible) {
        offers.push({ send: [send], receive: [receive] });
      }
    }
    for (const [first, second] of pairsOf(myEligible)) {
      for (const receive of theirEligible) {
        offers.push({ send: [first, second], receive: [receive] });
      }
    }

    for (const offer of offers) {
      const incomingWorth = offer.receive.reduce((total, player) => total + worthOf(player), 0);
      const sentWorth = offer.send.reduce((total, player) => total + worthOf(player), 0);
      const playerEdge = roundPoints(incomingWorth - sentWorth);
      const perGameEdge = roundPoints(perGamePackageEdge(offer.send, offer.receive));
      if (offer.send.length > 1 ? perGameEdge < MIN_PLAYER_EDGE : playerEdge < MIN_PLAYER_EDGE) {
        continue;
      }

      const myNext = mine.roster
        .filter((player) => !offer.send.some((sent) => sent.id === player.id))
        .concat(offer.receive);
      const theirNext = receiveWithinLimit(
        partner.roster,
        offer.receive,
        offer.send,
        rosterLimit,
        worthOf,
      );
      if (!theirNext) continue;

      const yourGain = roundPoints(
        valueOver(myNext, priced.nextThree, scores, dailyCap) - myBaseline,
      );
      const theirGain = roundPoints(
        valueOver(theirNext, priced.nextThree, scores, dailyCap) - theirBaseline,
      );
      const longTermGain = roundPoints(
        weightedValueOver(myNext, priced.rest, scores, dailyCap, priced.playoff) - myLongBaseline,
      );
      const theirLongTermGain = roundPoints(
        weightedValueOver(theirNext, priced.rest, scores, dailyCap, priced.playoff) -
          theirLongBaseline,
      );
      let packageBump: number | null = null;
      let longTermBump = 0;
      if (offer.send.length === 1) {
        oneForOne.set(`${partner.id}:${offer.receive[0].id}:${offer.send[0].id}`, {
          them: theirGain,
          longThem: theirLongTermGain,
        });
      } else {
        const subset = offer.send.map(
          (player) => oneForOne.get(`${partner.id}:${offer.receive[0].id}:${player.id}`),
        );
        const subsetGain = Math.max(...subset.map((item) => item?.them ?? -999));
        const subsetLong = Math.max(...subset.map((item) => item?.longThem ?? -999));
        packageBump = roundPoints(theirGain - subsetGain);
        longTermBump = roundPoints(theirLongTermGain - subsetLong);
        if (
          perGameEdge >= MIN_PLAYER_EDGE &&
          longTermGain >= CONSOLIDATION_MIN_GAIN &&
          longTermBump >= CONSOLIDATION_MIN_BUMP
        ) {
          packages.push(
            toSuggestion(
              partner,
              offer.send,
              offer.receive,
              yourGain,
              theirGain,
              longTermGain,
              theirLongTermGain,
              playerEdge,
              packageBump,
              myNext,
              theirNext,
              theirThisWeek,
            ),
          );
        }
      }

      const theyBenefit = theirGain >= THEIR_MIN_GAIN || theirLongTermGain >= THEIR_MIN_GAIN;
      const packageHelps =
        offer.send.length > 1 &&
        (theirGain >= THEIR_PACKAGE_BUMP || theirLongTermGain >= THEIR_PACKAGE_BUMP);
      if (playerEdge < MIN_PLAYER_EDGE || longTermGain < 0 || !theyBenefit) continue;
      if (offer.send.length > 1 && !packageHelps) continue;

      suggestions.push(
        toSuggestion(
          partner,
          offer.send,
          offer.receive,
          yourGain,
          theirGain,
          longTermGain,
          theirLongTermGain,
          playerEdge,
          packageBump,
          myNext,
          theirNext,
          theirThisWeek,
        ),
      );
    }
  }

  const singles = suggestions.filter((trade) => trade.kind === "1-for-1");
  const kept = suggestions.filter(
    (trade) => trade.kind === "1-for-1" || !dominatedByOneForOne(trade, singles),
  );
  const oneForOnes = kept
    .filter((trade) => trade.kind === "1-for-1")
    .sort(compareSuggestions)
    .slice(0, ONE_FOR_ONE_LIMIT);
  const fairTwos = kept.filter((trade) => trade.kind === "2-for-1");
  const shown = new Set(fairTwos.map((trade) => trade.id));
  const consolidations = pickConsolidations(packages).filter((trade) => !shown.has(trade.id));
  const twoForOnes = [...fairTwos, ...consolidations]
    .sort(compareTwoForOnes)
    .slice(0, TWO_FOR_ONE_LIMIT);
  return [...oneForOnes, ...twoForOnes];
}
