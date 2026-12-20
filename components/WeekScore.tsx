"use client";

import { useState } from "react";

import type { TeamWeekScore } from "@/lib/week-score";

interface WeekScoreProps {
  ranking: TeamWeekScore[];
  selectedTeamId: string | null;
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
}

export function WeekScore({ ranking, selectedTeamId }: WeekScoreProps) {
  const [openTeamId, setOpenTeamId] = useState(
    selectedTeamId && ranking.some((team) => team.id === selectedTeamId)
      ? selectedTeamId
      : ranking[0]?.id ?? null,
  );
  const [estimator, setEstimator] = useState<"season" | "last30">("season");
  const ordered = [...ranking].sort((a, b) => {
    const gap =
      estimator === "season"
        ? b.total - a.total
        : b.last30Total - a.last30Total;
    return gap || a.name.localeCompare(b.name);
  });
  const open = ranking.find((team) => team.id === openTeamId) ?? ordered[0];
  const seasonLeader = [...ranking].sort((a, b) => a.seasonRank - b.seasonRank)[0];
  const recentLeader = [...ranking].sort((a, b) => a.last30Rank - b.last30Rank)[0];
  const yours = ranking.find((team) => team.yours);

  return (
    <section className="results" aria-live="polite">
      <div className="summary-grid">
        <article className="metric-card accent">
          <span>Season leader</span>
          <strong>{seasonLeader ? seasonLeader.total.toFixed(1) : "—"}</strong>
          <small>{seasonLeader?.name ?? "No teams"}</small>
        </article>
        <article className="metric-card">
          <span>Last 30 leader</span>
          <strong>{recentLeader ? recentLeader.last30Total.toFixed(1) : "—"}</strong>
          <small>{recentLeader?.name ?? "No teams"}</small>
        </article>
        <article className="metric-card">
          <span>Your ranks</span>
          <strong>
            {yours ? `${yours.seasonRank} · ${yours.last30Rank}` : "—"}
          </strong>
          <small>{yours ? "season · last 30" : "not in league"}</small>
        </article>
      </div>

      <article className="card">
        <div className="trade-heading">
          <div>
            <p className="eyebrow">League</p>
            <h2>Week scores from both averages</h2>
          </div>
          <div className="team-filter-actions" role="group" aria-label="Sort week scores">
            <button
              className="team-chip"
              type="button"
              aria-pressed={estimator === "season"}
              onClick={() => setEstimator("season")}
            >
              Season
            </button>
            <button
              className="team-chip"
              type="button"
              aria-pressed={estimator === "last30"}
              onClick={() => setEstimator("last30")}
            >
              Last 30
            </button>
          </div>
        </div>
        <div className="score-table" role="table" aria-label="Fantasy teams ranked by weekly average">
          <div className="score-row score-rank score-head" role="row">
            <span role="columnheader">Team</span>
            <span role="columnheader">Games</span>
            <span role="columnheader">Season</span>
            <span role="columnheader">Pts</span>
            <span role="columnheader">Last 30</span>
            <span role="columnheader">Pts</span>
          </div>
          {ordered.map((team) => (
            <button
              className="score-row score-rank score-team"
              type="button"
              role="row"
              key={team.id}
              aria-pressed={team.id === open?.id}
              onClick={() => setOpenTeamId(team.id)}
            >
              <span role="cell">
                <strong>{team.name}</strong>
                <small>
                  {team.yours ? "Your team" : ""}
                  {team.id === selectedTeamId && !team.yours ? "Selected" : ""}
                </small>
              </span>
              <span role="cell">{team.games}</span>
              <span role="cell">{team.seasonRank}</span>
              <span role="cell">
                <strong>{team.total.toFixed(1)}</strong>
                <small>{team.totalWithoutIr.toFixed(1)} no IR</small>
              </span>
              <span role="cell">{team.last30Rank}</span>
              <span role="cell">
                <strong>{team.last30Total.toFixed(1)}</strong>
                <small>{team.last30WithoutIr.toFixed(1)} no IR</small>
              </span>
            </button>
          ))}
        </div>
        <p className="assumption-note">
          Season uses each player&apos;s season fantasy average. Last 30 uses
          the last 30 games. On a day with more than 10 players, only the 10
          highest rates for that estimator count, so the lineup can change.
          Opponent strength is not included. The small totals drop
          injured-reserve players. Select a row to see that roster.
        </p>
      </article>

      {open && (
        <article className="card">
          <p className="eyebrow">{open.name}</p>
          <h2>Expected points by player</h2>
          <div className="score-table" role="table" aria-label={`${open.name} weekly averages`}>
            <div className="score-row score-player score-head" role="row">
              <span role="columnheader">Player</span>
              <span role="columnheader">Season</span>
              <span role="columnheader">Last 30</span>
              <span role="columnheader">Season pts</span>
              <span role="columnheader">Last 30 pts</span>
            </div>
            {open.score.players.map((player) => {
              const recent = open.last30.players.find((item) => item.id === player.id);
              return (
                <div className="score-row score-player" role="row" key={player.id}>
                  <span role="cell">
                    <strong>{player.name}</strong>
                    <small>
                      {player.team}
                      {player.ir ? " · IR" : ""}
                      {player.available ? "" : " · Out"}
                      {player.games > player.countedGames
                        ? ` · ${player.games - player.countedGames} sat on season`
                        : ""}
                      {recent && recent.games > recent.countedGames
                        ? ` · ${recent.games - recent.countedGames} sat on last 30`
                        : ""}
                    </small>
                  </span>
                  <span role="cell">
                    {player.avgPoints == null ? "—" : player.avgPoints.toFixed(1)}
                  </span>
                  <span role="cell">
                    {recent?.avgPoints == null ? "—" : recent.avgPoints.toFixed(1)}
                  </span>
                  <span role="cell">
                    <strong>{player.expected.toFixed(1)}</strong>
                  </span>
                  <span role="cell">
                    <strong>{(recent?.expected ?? 0).toFixed(1)}</strong>
                  </span>
                </div>
              );
            })}
          </div>
        </article>
      )}

      {open && (
        <article className="card capacity-card">
          <div>
            <p className="eyebrow">{open.name}</p>
            <h2>If everyone hits their average</h2>
          </div>
          <div className="score-days">
            {open.score.days.map((day, index) => {
              const recent = open.last30.days[index];
              return (
                <div className="score-day score-day-both" key={day.date}>
                  <time dateTime={day.date}>{formatDate(day.date)}</time>
                  <span>
                    <strong>{day.expected.toFixed(1)}</strong>
                    <small>season · {day.playing} playing</small>
                  </span>
                  <span>
                    <strong>{(recent?.expected ?? 0).toFixed(1)}</strong>
                    <small>last 30 · {recent?.playing ?? 0} playing</small>
                  </span>
                </div>
              );
            })}
          </div>
        </article>
      )}
    </section>
  );
}
