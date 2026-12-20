"use client";

import { useEffect, useState } from "react";

import { ProjectionGaps } from "@/components/ProjectionGaps";
import { pitchTrade } from "@/lib/trade-pitch";
import type { ProjectionGap } from "@/lib/projection-gaps";
import type { TradePlayerView, TradeSuggestion } from "@/lib/trades";

interface TradeWindow {
  matchups: number[];
  start: string | null;
  end: string | null;
}

interface TradeResponse {
  yourTeamName?: string;
  windows?: {
    thisWeek: TradeWindow;
    nextThree: TradeWindow;
    playoff: TradeWindow;
    rest: TradeWindow;
  };
  suggestions?: TradeSuggestion[];
  gaps?: ProjectionGap[];
  error?: string;
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
}

function formatWindow(window: TradeWindow) {
  if (!window.start || !window.end) return "No games on the schedule";
  if (window.start === window.end) return formatDate(window.start);
  return `${formatDate(window.start)} – ${formatDate(window.end)}`;
}

function matchupLabel(matchups: number[]) {
  if (matchups.length === 0) return "";
  if (matchups.length === 1) return `Matchup ${matchups[0]}`;
  return `Matchups ${matchups[0]}–${matchups[matchups.length - 1]}`;
}

function signed(value: number) {
  const text = value.toFixed(1);
  return value > 0 ? `+${text}` : text;
}

function signedGames(value: number) {
  return value > 0 ? `+${value}` : String(value);
}

function TradePitch({ trade }: { trade: TradeSuggestion }) {
  const pitch = pitchTrade(trade);
  const [copied, setCopied] = useState(false);

  return (
    <div className="trade-pitch">
      <div className="trade-pitch-head">
        <span>What to tell {trade.partnerName}</span>
        <button
          className="trade-copy"
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(pitch.message).then(
              () => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 2000);
              },
              () => setCopied(false),
            );
          }}
        >
          {copied ? "Copied" : "Copy pitch"}
        </button>
      </div>
      <p>{pitch.opener}</p>
      {pitch.reasons.length > 0 && (
        <ul>
          {pitch.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function playerMeta(player: TradePlayerView) {
  const name =
    player.auctionPrice != null
      ? `$${player.auctionPrice}`
      : player.draftRound != null
        ? `Rd ${player.draftRound}`
        : null;
  return [
    player.team,
    `${player.avgPoints.toFixed(1)} avg`,
    `${player.aboveReplacement > 0 ? "+" : ""}${player.aboveReplacement.toFixed(1)} vs waiver`,
    player.recentAverage != null ? `${player.recentAverage.toFixed(1)} last 15` : null,
    name,
    player.percentOwned != null ? `${Math.round(player.percentOwned)}% owned` : null,
    `${player.nextThreeGames} in window`,
    `${player.playoffGames} playoff`,
  ]
    .filter((part) => part != null)
    .join(" · ");
}

export function TradeBoard() {
  const [board, setBoard] = useState<TradeResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState<"1-for-1" | "2-for-1">("1-for-1");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch("/api/trades", { cache: "no-store" });
        const data = (await response.json()) as TradeResponse;
        if (!response.ok) throw new Error(data.error ?? "Unable to price trades.");
        if (!cancelled) setBoard(data);
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Unable to price trades.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const suggestions = board?.suggestions ?? [];
  const oneForOne = suggestions.filter((trade) => trade.kind === "1-for-1");
  const twoForOne = suggestions.filter((trade) => trade.kind === "2-for-1");
  const shown = kind === "1-for-1" ? oneForOne : twoForOne;

  return (
    <>
      <header className="hero">
        <div className="hero-mark" aria-hidden="true">
          T
        </div>
        <div>
          <p className="eyebrow">Trade finder</p>
          <h1>Get the better player for the rest of the season.</h1>
          <p className="hero-copy">
            Rest-of-season projection ranks sit next to the season average and
            the last 30. Buy the player whose projection is ahead of the line
            his manager sees, and sell the one whose average is ahead of the
            projection. The offers below still have to work on the schedule.
          </p>
        </div>
      </header>

      {loading && <p className="trade-status">Pricing both sides of the league…</p>}

      {error && (
        <div className="error-message" role="alert">
          {error}
        </div>
      )}

      {board?.windows && (
        <section className="summary-grid" aria-label="Windows used to price trades">
          <article className="metric-card window accent">
            <span>{matchupLabel(board.windows.rest.matchups)}</span>
            <strong>{formatWindow(board.windows.rest)}</strong>
            <small>Rest of season, playoffs included</small>
          </article>
          <article className="metric-card window">
            <span>{matchupLabel(board.windows.playoff.matchups)}</span>
            <strong>{formatWindow(board.windows.playoff)}</strong>
            <small>Playoff games count double</small>
          </article>
          <article className="metric-card window">
            <span>{matchupLabel(board.windows.nextThree.matchups)}</span>
            <strong>{formatWindow(board.windows.nextThree)}</strong>
            <small>What the other manager feels first</small>
          </article>
        </section>
      )}

      {board && <ProjectionGaps gaps={board.gaps ?? []} />}

      {board && (
        <section className="card trade-results" aria-live="polite">
          <div className="trade-heading">
            <div>
              <p className="eyebrow">{board.yourTeamName}</p>
              <h2>
                {kind === "1-for-1"
                  ? "1:1s that bring back the better player"
                  : "2:1s that consolidate into a better player"}
              </h2>
            </div>
            <div className="team-filter-actions" role="group" aria-label="Trade shape">
              <button
                className="team-chip"
                type="button"
                aria-pressed={kind === "1-for-1"}
                onClick={() => setKind("1-for-1")}
              >
                1:1 ({oneForOne.length})
              </button>
              <button
                className="team-chip"
                type="button"
                aria-pressed={kind === "2-for-1"}
                onClick={() => setKind("2-for-1")}
              >
                2:1 ({twoForOne.length})
              </button>
            </div>
          </div>

          {shown.length === 0 ? (
            <div className="empty-plan">
              <strong>
                {kind === "1-for-1" ? "No 1:1 clears the bar." : "No 2:1 clears the bar."}
              </strong>
              <p>
                {kind === "1-for-1"
                  ? "A 1:1 shows up when the player you receive is worth more for the rest of the season than the player you send, your lineup does not get worse, and the other roster still gains on the next three matchups or the rest of the season."
                  : "A 2:1 shows up when the player you receive is worth more, above a 28-point free agent, than both players you send. The open roster spot is filled at that 28-point level."}
              </p>
              {(kind === "1-for-1" ? twoForOne : oneForOne).length > 0 && (
                <button
                  className="filter-clear"
                  type="button"
                  onClick={() => setKind(kind === "1-for-1" ? "2-for-1" : "1-for-1")}
                >
                  {kind === "1-for-1" ? "Show 2:1 offers" : "Show 1:1 offers"}
                </button>
              )}
            </div>
          ) : (
            <div className="trade-list">
              {shown.map((trade) => (
                <article className="trade-card" key={trade.id}>
                  <div className="trade-card-title">
                    <h3>
                      {trade.kind} with {trade.partnerName}
                    </h3>
                    {trade.quiet && <span className="quiet-flag">Season card favors them</span>}
                  </div>
                  <div className="trade-sides">
                    <div>
                      <span>You send</span>
                      {trade.send.map((player) => (
                        <p key={player.id}>
                          <strong>{player.name}</strong>
                          <small>{playerMeta(player)}</small>
                        </p>
                      ))}
                    </div>
                    <div>
                      <span>You receive</span>
                      {trade.receive.map((player) => (
                        <p key={player.id}>
                          <strong>{player.name}</strong>
                          <small>{playerMeta(player)}</small>
                        </p>
                      ))}
                    </div>
                  </div>
                  <dl className="trade-metrics">
                    <div className="edge">
                      <dt>{trade.kind === "2-for-1" ? "Per game vs waiver" : "Per game"}</dt>
                      <dd>{signed(trade.perGameEdge)}</dd>
                    </div>
                    <div>
                      <dt>Your rest of season</dt>
                      <dd className={trade.longTermGain < 0 ? "down" : undefined}>
                        {signed(trade.longTermGain)}
                      </dd>
                    </div>
                    <div>
                      <dt>Their rest of season</dt>
                      <dd className={trade.theirLongTermGain < 0 ? "down" : undefined}>
                        {signed(trade.theirLongTermGain)}
                      </dd>
                    </div>
                    <div>
                      <dt>Their 3 weeks</dt>
                      <dd className={trade.theirGain < 0 ? "down" : undefined}>
                        {signed(trade.theirGain)}
                      </dd>
                    </div>
                    <div>
                      <dt>Playoff games</dt>
                      <dd>{signedGames(trade.playoffGameGap)}</dd>
                    </div>
                  </dl>
                  {trade.kind === "2-for-1" && <TradePitch trade={trade} />}
                </article>
              ))}
            </div>
          )}

          <p className="assumption-note">
            Every player is measured against a 28-point free agent, so a
            32-point scorer is worth about 4 points a game and a 60-point
            scorer about 32. A 2:1 spends both players you send and fills the
            open roster spot with that 28-point scorer. Value uses season
            average, a small share of the last 15 games, and the opponent&apos;s
            points allowed. Playoff games count double. The same 10-player
            daily cap as the week tool decides whether the lineup actually
            improves. A 2:1 assumes they drop their least valuable healthy
            player if the roster would go over the limit. Confirm they have a
            roster spot before you send it.
          </p>
        </section>
      )}
    </>
  );
}
