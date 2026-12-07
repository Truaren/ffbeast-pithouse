import { type Game, type Status, STATUS_NAMES } from "./compatibility";

/** Every status has its own shape, so it does not depend on the colour. */
const SHAPES: Record<Status, React.ReactNode> = {
  good: (
    <>
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      <path d="M4.6 8.3l2.3 2.3 4.5-4.8" className="cut" />
    </>
  ),
  tweak: (
    <>
      <rect x="1.5" y="1.5" width="13" height="13" rx="3" fill="currentColor" />
      <path d="M8 4.5v7M4.5 8h7" className="cut" />
    </>
  ),
  issue: (
    <>
      <path d="M8 1l7.2 13H.8z" fill="currentColor" />
      <path d="M8 6v4M8 11.2v1.4" className="cut" />
    </>
  ),
  bad: (
    <>
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      <path d="M5.2 5.2l5.6 5.6M10.8 5.2l-5.6 5.6" className="cut" />
    </>
  ),
  none: (
    <circle
      cx="8"
      cy="8"
      r="6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeDasharray="2.6 2.4"
    />
  ),
};

export const StatusLabel = ({
  status,
  children = STATUS_NAMES[status],
}: {
  status: Status;
  children?: React.ReactNode;
}) => (
  <span className={`compat_status ${status}`}>
    <svg viewBox="0 0 16 16" aria-hidden="true">
      {SHAPES[status]}
    </svg>
    {children}
  </span>
);

export const GameStatus = ({ game }: { game: Game }) => (
  <StatusLabel status={game.status}>
    {game.isSplit ? "Mixed reports" : undefined}
  </StatusLabel>
);
