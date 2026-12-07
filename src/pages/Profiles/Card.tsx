import { useState } from "react";

import defaultWheel from "@/assets/default_wheel.png";
import { useAppPreferencesStore } from "@/stores";

import { lean, straighten } from "./effects";
import type { GameCovers } from "./games";

/** The cover of a game, its name without one, or the wheel for any game. */
export const Cover = ({
  game,
  covers,
}: {
  game: string;
  covers: GameCovers;
}) => {
  const wheel = useAppPreferencesStore((s) => s.preferences.wheelImageUrl);
  const [failed, setFailed] = useState<string | null>(null);
  if (!game)
    return <img className="cover wheel" src={wheel || defaultWheel} alt="" />;
  const image = covers.image(game);
  // Without internet there are no covers.
  if (!image || image === failed)
    return <span className="cover text">{game}</span>;
  return (
    <img
      className="cover"
      src={image}
      alt=""
      onError={() => setFailed(image)}
    />
  );
};

/** Values the profile does not contain are left out. */
export const Numbers = ({
  values,
}: {
  values: [value: number | undefined, unit: string, label: string][];
}) => (
  <span className="numbers">
    {values.map(
      ([value, unit, label]) =>
        value !== undefined && (
          <span key={label}>
            <strong>
              {value}
              {unit}
            </strong>
            {label}
          </span>
        ),
    )}
  </span>
);

export const Badge = ({
  isQuiet = false,
  children,
}: {
  isQuiet?: boolean;
  children: string;
}) => (
  <span className={`pcard_badge ${isQuiet ? "quiet" : ""}`}>
    <i className="icon fi fi-rr-check" />
    {children}
  </span>
);

interface CardProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "id"
> {
  id: string;
  /** Someone types in it, so it must not be a button. */
  isEditing?: boolean;
}

export const Card = ({
  id,
  isEditing = false,
  className = "",
  children,
  ...props
}: CardProps) => (
  <div className="pcard_place">
    {isEditing ? (
      <div className={`pcard ${className}`} data-card={id}>
        {children}
      </div>
    ) : (
      <button
        type="button"
        className={`pcard ${className}`}
        data-card={id}
        onPointerMove={lean}
        onPointerLeave={straighten}
        {...props}
      >
        {children}
        <span className="pcard_effects" aria-hidden="true" />
      </button>
    )}
  </div>
);
