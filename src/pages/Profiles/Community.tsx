import { useLayoutEffect, useRef } from "react";

import { Button } from "@/components/ui";
import { useProfileStore } from "@/stores";

import { Badge, Card, Cover, Numbers } from "./Card";
import { travel } from "./effects";
import type { GameCovers } from "./games";
import { type Filter, filterPresets, usePresetStore } from "./presets";

/** The list. It is unmounted while a preset is open. */
export const Community = ({
  covers,
  filter,
  scrollTopRef,
  returningRef,
  onOpen,
}: {
  covers: GameCovers;
  filter: Filter;
  scrollTopRef: React.RefObject<number>;
  /** The preset that was just closed, and where its cover was. */
  returningRef: React.RefObject<{ id: string; from: DOMRect } | null>;
  onOpen: (id: string) => void;
}) => {
  const { presets, error, isLoading, load } = usePresetStore();
  const profiles = useProfileStore((s) => s.profiles);
  const installed = new Set(profiles.map((p) => p.presetId));
  const grid = useRef<HTMLDivElement>(null);
  const shown = filterPresets(presets ?? [], filter, covers);

  // Back to the same place in the list
  useLayoutEffect(() => {
    if (!grid.current) return;
    grid.current.scrollTop = scrollTopRef.current;
    const back = returningRef.current;
    returningRef.current = null;
    const cover =
      back &&
      grid.current.querySelector<HTMLElement>(
        `[data-card="${CSS.escape(back.id)}"] .cover`,
      );
    if (cover) travel(cover, back.from);
  }, [scrollTopRef, returningRef]);

  return (
    <div
      className="pcards small"
      ref={grid}
      onScroll={(e) => {
        scrollTopRef.current = e.currentTarget.scrollTop;
      }}
    >
      {shown.map((p) => {
        const { effects } = p.deviceSettings;
        return (
          <Card
            key={p.id}
            id={p.id}
            title={p.name}
            onClick={() => onOpen(p.id)}
          >
            <Cover game={covers.ofPreset(p)} covers={covers} />
            {installed.has(p.id) && <Badge isQuiet>Installed</Badge>}
            <span className="pcard_text">
              <b>{p.name}</b>
              <span>
                <Numbers
                  values={[
                    [effects.motionRange, "°", "rotation"],
                    [effects.totalEffectStrength, "%", "strength"],
                  ]}
                />
                <span className="pcard_author">
                  <span>by {p.author}</span>
                  <span>
                    {p.installs === 1 ? "1 install" : `${p.installs} installs`}
                  </span>
                </span>
              </span>
            </span>
          </Card>
        );
      })}
      {shown.length === 0 && (
        <div className="pcards_empty">
          {presets ? (
            <p>No presets found.</p>
          ) : error && !isLoading ? (
            <>
              <p>The presets could not be loaded: {error}</p>
              <Button variant="secondary" onClick={() => void load()}>
                Try again
              </Button>
            </>
          ) : (
            <p>Loading presets...</p>
          )}
        </div>
      )}
    </div>
  );
};
