import type { TradePlayerView, TradeSuggestion } from "./trades";

export interface TradePitch {
  opener: string;
  reasons: string[];
  message: string;
}

const FORM_GAP = 2;
const CLOSE_SEASON_GAP = 3;
const MAX_REASONS = 4;

function points(value: number): string {
  const rounded = Math.round(Math.abs(value) * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function pointPhrase(value: number): string {
  const text = points(value);
  return text === "1" ? "1 point" : `${text} points`;
}

function clause(text: string): string {
  return text.endsWith(".") ? text : `${text}.`;
}

function names(players: TradePlayerView[]): string {
  if (players.length <= 1) return players[0]?.name ?? "that player";
  if (players.length === 2) return `${players[0].name} and ${players[1].name}`;
  const lead = players
    .slice(0, -1)
    .map((player) => player.name)
    .join(", ");
  return `${lead}, and ${players[players.length - 1].name}`;
}

function average(players: TradePlayerView[]): number {
  if (players.length === 0) return 0;
  return players.reduce((total, player) => total + player.avgPoints, 0) / players.length;
}

function pushForm(reasons: string[], incoming: TradePlayerView[], outgoing: TradePlayerView[]) {
  for (const player of outgoing) {
    if (player.recentAverage == null) continue;
    if (player.recentAverage > player.avgPoints - FORM_GAP) continue;
    reasons.push(
      `${player.name} is at ${points(player.recentAverage)} over the last 15, under a ${points(player.avgPoints)} season average, so the name on the card is ahead of the recent run.`,
    );
  }
  for (const player of incoming) {
    if (player.recentAverage == null) continue;
    if (player.recentAverage < player.avgPoints + FORM_GAP) continue;
    reasons.push(
      `${player.name} is at ${points(player.recentAverage)} over the last 15, above a ${points(player.avgPoints)} season average.`,
    );
  }
}

function pushSchedule(reasons: string[], incoming: TradePlayerView[], outgoing: TradePlayerView[]) {
  const star = outgoing.length === 1 ? outgoing[0] : null;
  if (
    star &&
    star.playoffGames > 0 &&
    incoming.length === 2 &&
    incoming.every((player) => player.playoffGames >= star.playoffGames)
  ) {
    const verb = incoming.some((player) => player.playoffGames > star.playoffGames)
      ? "match or beat"
      : "match";
    const games = incoming
      .map((player) => `${player.name} has ${player.playoffGames}`)
      .join(" and ");
    reasons.push(`Both ${verb} ${star.name}'s playoff schedule: ${games}.`);
  }

  if (incoming.length === 2 && incoming.every((player) => player.nextThreeGames >= 2)) {
    reasons.push(
      `${incoming[0].name} plays ${incoming[0].nextThreeGames} games in this window and ${incoming[1].name} plays ${incoming[1].nextThreeGames}.`,
    );
  }
}

function pushValue(reasons: string[], trade: TradeSuggestion, incoming: TradePlayerView[], outgoing: TradePlayerView[]) {
  if (trade.quiet) {
    reasons.push(
      `On season average the two sit at ${points(average(incoming))} per game, against ${points(average(outgoing))} for ${names(outgoing)}.`,
    );
  } else if (trade.seasonGap > -CLOSE_SEASON_GAP) {
    reasons.push(
      `The season card only favors ${names(outgoing)} by ${pointPhrase(Math.abs(trade.seasonGap))} per game.`,
    );
  }

  if (incoming.every((player) => player.percentStarted != null && player.percentStarted >= 50)) {
    const started = incoming
      .map((player) => `${player.name} in ${Math.round(player.percentStarted ?? 0)}% of leagues`)
      .join(" and ");
    reasons.push(`Both get started often: ${started}.`);
  }

  if (
    incoming.every((player) => player.auctionPrice != null) &&
    outgoing.every((player) => player.auctionPrice != null)
  ) {
    const incomingPrice = incoming.reduce((total, player) => total + (player.auctionPrice ?? 0), 0);
    const outgoingPrice = outgoing.reduce((total, player) => total + (player.auctionPrice ?? 0), 0);
    if (incomingPrice > outgoingPrice) {
      reasons.push(
        `The two went for $${incomingPrice} at auction, against $${outgoingPrice} for ${names(outgoing)}.`,
      );
    }
  }
}

export function pitchTrade(trade: TradeSuggestion): TradePitch {
  const incoming = trade.send;
  const outgoing = trade.receive;
  const lineupHelps = trade.theirGain >= 1;
  const seasonHelps = trade.theirLongTermGain >= 1;
  const ask = clause(`Send me ${names(outgoing)} for ${names(incoming)}`);
  const spot =
    trade.kind === "2-for-1"
      ? ", and the extra body means you drop the player you were least likely to start"
      : "";
  const opener = lineupHelps
    ? `${ask} You come out ahead by ${pointPhrase(trade.theirGain)} over the next three matchups${spot}.`
    : seasonHelps
      ? `${ask} You come out ahead by ${pointPhrase(trade.theirLongTermGain)} the rest of the season${spot}.`
      : `${ask} I want the one lineup spot, and you get two players instead of a one-for-one.`;

  const reasons: string[] = [];
  if (
    !lineupHelps &&
    incoming.length === 2 &&
    incoming.every((player) => player.avgPoints >= 22)
  ) {
    reasons.push(
      `${incoming[0].name} averages ${points(incoming[0].avgPoints)} and ${incoming[1].name} averages ${points(incoming[1].avgPoints)}, so the extra player is a starter and not a throw-in.`,
    );
  }
  if (!lineupHelps && trade.packageBump != null && trade.packageBump >= 15) {
    reasons.push(
      `The one-for-one is thinner for you by about ${pointPhrase(trade.packageBump)} over these three matchups, which is why the second player is in the deal.`,
    );
  }
  if (trade.theirThisWeekGain >= 1) {
    reasons.push(
      `It helps the rest of this matchup too, about ${pointPhrase(trade.theirThisWeekGain)}.`,
    );
  }
  pushForm(reasons, incoming, outgoing);
  if (trade.kind === "2-for-1") {
    pushSchedule(reasons, incoming, outgoing);
    pushValue(reasons, trade, incoming, outgoing);
  } else if (trade.playoffGameGap < 0) {
    const extra = -trade.playoffGameGap;
    const games = extra === 1 ? "has 1 more playoff game" : `have ${extra} more playoff games`;
    reasons.push(`${names(incoming)} ${games} than ${names(outgoing)}.`);
  }

  const kept = reasons.slice(0, MAX_REASONS);
  return {
    opener,
    reasons: kept,
    message: [opener, ...kept].join(" "),
  };
}
