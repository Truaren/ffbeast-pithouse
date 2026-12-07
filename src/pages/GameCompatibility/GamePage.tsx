import { useState } from "react";

import { Button } from "@/components/ui";

import {
  type Game,
  instructions,
  reportResult,
  STATUS_NAMES,
} from "./compatibility";
import { ReportDialog } from "./ReportDialog";
import { GameStatus, StatusLabel } from "./StatusLabel";

/** Shows the first entries of a list and the rest on request. */
const Limited = ({
  limit,
  children,
}: {
  limit: number;
  children: React.ReactNode[];
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const hidden = children.length - limit;
  return (
    <>
      {isOpen ? children : children.slice(0, limit)}
      {hidden > 0 && (
        <Button
          variant="secondary"
          size="sm"
          className="compat_more"
          onClick={() => setIsOpen((v) => !v)}
        >
          {isOpen ? "Show fewer" : `Show ${hidden} more`}
        </Button>
      )}
    </>
  );
};

const COPIES: Record<string, string> = {
  Licensed: ", licensed copy",
  Pirated: ", repack",
};

function summary({ reports, counts, status, isSplit }: Game): string {
  if (reports.length === 0) return "Nobody has reported on this game yet";
  if (reports.length === 1) return "Based on 1 report";
  if (isSplit) return "The reports disagree";
  const agreeing = status === "tweak" || status === "none" ? "good" : status;
  return `${counts[agreeing]} of ${reports.length} reports agree`;
}

export const GamePage = ({
  game,
  onBack,
  onPrevious,
  onNext,
  onReported,
}: {
  game: Game;
  onBack: () => void;
  /** Undefined at the ends of the list. */
  onPrevious?: () => void;
  onNext?: () => void;
  onReported: () => void;
}) => {
  const [isReporting, setIsReporting] = useState(false);
  const fixes = game.reports.filter((r) => instructions(r) !== "");
  const results = (["good", "issue", "bad"] as const).filter(
    (k) => game.counts[k] > 0,
  );

  return (
    <div className="compat_page">
      <header className="compat_game_bar">
        <Button
          variant="secondary"
          size="sm"
          icon="icon fi fi-rr-angle-left"
          onClick={onBack}
        >
          All games
        </Button>
        {game.image && <img src={game.image} alt="" />}
        <div className="compat_game_title">
          <h1>{game.name}</h1>
          <GameStatus game={game} />
          <p>{summary(game)}</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={!onPrevious}
          onClick={onPrevious}
        >
          Previous
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={!onNext}
          onClick={onNext}
        >
          Next
        </Button>
        <Button size="sm" onClick={() => setIsReporting(true)}>
          Report your result
        </Button>
      </header>

      {game.reports.length === 0 ? (
        <section className="compat_panel">
          <h2>Have you played it with your wheel?</h2>
          <p>Your report tells others whether it works.</p>
        </section>
      ) : (
        <div className="compat_columns">
          <section className="compat_panel">
            <h2>How to make it work</h2>
            {fixes.length > 0 ? (
              <Limited limit={2}>
                {fixes.map((r) => (
                  <div key={r.id} className="compat_fix">
                    <p>{instructions(r)}</p>
                    <small>{r.user}</small>
                  </div>
                ))}
              </Limited>
            ) : (
              <p>
                {game.status === "good"
                  ? "Nothing to change. It works as installed."
                  : "Nobody has shared instructions yet."}
              </p>
            )}
            {game.devices.length > 0 && (
              <>
                <h2>Also tested with</h2>
                <p>{game.devices.join(", ")}</p>
              </>
            )}
          </section>

          <section className="compat_panel">
            <h2>
              {game.reports.length === 1
                ? "1 report"
                : `${game.reports.length} reports`}
            </h2>
            {results.length > 1 && (
              <div className="compat_counts">
                {results.map((k) => (
                  <StatusLabel key={k} status={k}>
                    {STATUS_NAMES[k]}: {game.counts[k]}
                  </StatusLabel>
                ))}
              </div>
            )}
            <Limited limit={3}>
              {game.reports.map((r) => (
                <article key={r.id} className="compat_report">
                  <header>
                    <StatusLabel status={reportResult(r)} />
                    <small>
                      {r.user}
                      {COPIES[r.version] ?? ""}
                    </small>
                  </header>
                  <p>{r.description}</p>
                </article>
              ))}
            </Limited>
          </section>
        </div>
      )}

      {isReporting && (
        <ReportDialog
          game={game.name}
          onClose={() => setIsReporting(false)}
          onSent={() => {
            setIsReporting(false);
            onReported();
          }}
        />
      )}
    </div>
  );
};
