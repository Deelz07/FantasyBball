"use client";

import { useState } from "react";

import type { GapSignal, ProjectionGap } from "@/lib/projection-gaps";

const TABS: Array<{ id: GapSignal; label: string }> = [
  { id: "buy", label: "Buy" },
  { id: "sell", label: "Sell" },
  { id: "hold", label: "Hold" },
];

function points(value: number | null) {
  return value == null ? "—" : value.toFixed(1);
}

function rankLabel(rank: number | null) {
  return rank == null ? "Unranked" : `#${rank}`;
}

function signedSpots(value: number | null) {
  if (value == null || value === 0) return "Even";
  const spots = Math.abs(value) === 1 ? "1 spot" : `${Math.abs(value)} spots`;
  return value > 0 ? `+${spots}` : `−${spots}`;
}

function sortGaps(gaps: ProjectionGap[], signal: GapSignal) {
  return gaps
    .filter((gap) => gap.signal === signal)
    .sort((a, b) => {
      const score = (gap: ProjectionGap) =>
        signal === "sell"
          ? Math.min(gap.seasonGap ?? 0, gap.last30Gap ?? 0)
          : Math.max(gap.seasonGap ?? 0, gap.last30Gap ?? 0);
      const order = signal === "sell" ? score(a) - score(b) : score(b) - score(a);
      return order || a.name.localeCompare(b.name);
    });
}

export function ProjectionGaps({ gaps }: { gaps: ProjectionGap[] }) {
  const [signal, setSignal] = useState<GapSignal>("buy");
  const counts = {
    buy: gaps.filter((gap) => gap.signal === "buy").length,
    sell: gaps.filter((gap) => gap.signal === "sell").length,
    hold: gaps.filter((gap) => gap.signal === "hold").length,
  };
  const shown = sortGaps(gaps, signal);

  return (
    <section className="card trade-results gap-board" aria-live="polite">
      <div className="trade-heading">
        <div>
          <p className="eyebrow">Rank gaps</p>
          <h2>
            {signal === "buy"
              ? "Buy where the projection is ahead of the line"
              : signal === "sell"
                ? "Sell where the average is ahead of the projection"
                : "Hold the players the projection still likes"}
          </h2>
        </div>
        <div className="team-filter-actions" role="group" aria-label="Rank gap">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              className="team-chip"
              type="button"
              aria-pressed={signal === tab.id}
              onClick={() => setSignal(tab.id)}
            >
              {tab.label} ({counts[tab.id]})
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="empty-plan">
          <strong>No {signal} gaps of 10 spots or more.</strong>
          <p>
            {signal === "buy"
              ? "A buy shows up on another roster when ESPN’s rest-of-season rank is at least 10 spots better than the season rank or the last 30."
              : signal === "sell"
                ? "A sell shows up on your roster when the season rank or the last 30 is at least 10 spots better than the rest-of-season rank."
                : "A hold is a player on your roster whose rest-of-season rank is at least 10 spots better than the season line or the last 30."}
          </p>
        </div>
      ) : (
        <div className="gap-list">
          {shown.map((gap) => (
            <article className="gap-card" key={gap.id}>
              <div className="gap-card-title">
                <div>
                  <h3>{gap.name}</h3>
                  <p>
                    {gap.team}
                    {!gap.available ? " · Out" : ""}
                    {" · "}
                    {gap.yours ? "Your roster" : gap.fantasyTeamName}
                  </p>
                </div>
                <p className="gap-note">{gap.note}</p>
              </div>
              <dl className="gap-ranks">
                <div className="edge">
                  <dt>Rest of season</dt>
                  <dd>
                    {points(gap.rosAverage)}
                    <small>{rankLabel(gap.rosRank)}</small>
                  </dd>
                </div>
                <div>
                  <dt>Season average</dt>
                  <dd>
                    {points(gap.seasonAverage)}
                    <small>{rankLabel(gap.seasonRank)}</small>
                  </dd>
                  <span className={gap.seasonGap != null && gap.seasonGap < 0 ? "down" : "up"}>
                    {signedSpots(gap.seasonGap)}
                  </span>
                </div>
                <div>
                  <dt>Last 30</dt>
                  <dd>
                    {points(gap.last30Average)}
                    <small>{rankLabel(gap.last30Rank)}</small>
                  </dd>
                  <span className={gap.last30Gap != null && gap.last30Gap < 0 ? "down" : "up"}>
                    {signedSpots(gap.last30Gap)}
                  </span>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}

      <p className="assumption-note">
        Ranks are among players rostered in the league. A lower rank is the better player.
        The rest-of-season number is ESPN’s projection, already scored in this league’s points.
        A positive gap means that projection ranks him higher than the column beside it.
        Ten spots is the cutoff.
      </p>
    </section>
  );
}
