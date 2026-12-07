import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useLiveSettings } from "@/hooks/use-live-settings";
import { errorText } from "@/native";
import {
  deleteProfile,
  exportProfiles,
  switchProfile,
} from "@/profile-actions";
import { useProfileStore } from "@/stores";
import type { Profile } from "@/types";

import { Badge, Card, Cover, Numbers } from "./Card";
import { ChangeGameDialog, PublishDialog } from "./dialogs";
import { celebrate, type Point } from "./effects";
import type { GameCovers } from "./games";

/** Where the menu of a profile is open. */
export interface MenuPlace extends Point {
  id: string;
}

const RenameField = ({
  profile,
  onDone,
}: {
  profile: Profile;
  onDone: () => void;
}) => {
  const [name, setName] = useState(profile.name);
  const isCancelled = useRef(false);

  const commit = () => {
    if (!isCancelled.current && name.trim() && name.trim() !== profile.name) {
      try {
        useProfileStore.getState().renameProfile(profile.id, name);
      } catch (e) {
        toast.error(errorText(e));
      }
    }
    onDone();
  };

  return (
    <input
      className="pcard_rename"
      aria-label="Profile name"
      autoFocus
      value={name}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setName(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        // Esc must not leave the page as well.
        e.stopPropagation();
        isCancelled.current = e.key === "Escape";
        if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
      }}
    />
  );
};

const ProfileMenu = ({
  profile,
  place,
  onClose,
  onRename,
  onChangeGame,
  onPublish,
}: {
  profile: Profile;
  place: Point;
  onClose: () => void;
  onRename: (id: string) => void;
  onChangeGame: () => void;
  onPublish: () => void;
}) => {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    if (!menu.matches(":popover-open")) menu.showPopover();
    const fit = (at: number, size: number, space: number) =>
      `${Math.max(8, Math.min(at, space - size - 8))}px`;
    menu.style.left = fit(place.x, menu.offsetWidth, window.innerWidth);
    menu.style.top = fit(place.y, menu.offsetHeight, window.innerHeight);
    menu.focus();
  }, [place]);

  const item = (label: string, action: () => void, className?: string) => (
    <button
      type="button"
      className={className}
      onClick={() => {
        onClose();
        action();
      }}
    >
      {label}
    </button>
  );
  const store = useProfileStore.getState();

  return (
    <div
      ref={ref}
      popover="auto"
      tabIndex={-1}
      className="profile_menu"
      onToggle={(e) => e.newState === "closed" && onClose()}
    >
      <p title={profile.name}>{profile.name}</p>
      {item("Rename", () => onRename(profile.id))}
      {item("Change game...", onChangeGame)}
      {item("Duplicate", () => onRename(store.duplicateProfile(profile.id).id))}
      {item(profile.isDefault ? "Do not load at start" : "Load at start", () =>
        store.toggleDefaultProfile(profile.id),
      )}
      <hr />
      {item("Export to file", () => void exportProfiles(profile.id))}
      {item("Publish...", onPublish)}
      <hr />
      {item("Delete", () => deleteProfile(profile.id), "danger")}
    </div>
  );
};

export const MyProfiles = ({
  covers,
  shownActiveIdRef,
  menu,
  onMenu,
}: {
  covers: GameCovers;
  /** The active profile the user has seen here; a new one gets an effect. */
  shownActiveIdRef: React.RefObject<string | null>;
  menu: MenuPlace | null;
  onMenu: (place: MenuPlace | null) => void;
}) => {
  const profiles = useProfileStore((s) => s.profiles);
  const activeId = useProfileStore((s) => s.activeProfile?.id ?? null);
  const live = useLiveSettings();
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{
    kind: "game" | "publish";
    id: string;
  } | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const click = useRef<Point | null>(null);

  useLayoutEffect(() => {
    if (shownActiveIdRef.current === activeId) return;
    shownActiveIdRef.current = activeId;
    const card =
      activeId &&
      grid.current?.querySelector<HTMLElement>(`[data-card="${activeId}"]`);
    if (card) {
      card.scrollIntoView({ block: "nearest" });
      celebrate(card, click.current);
    }
    click.current = null;
  }, [activeId, shownActiveIdRef]);

  const menuProfile = profiles.find((p) => p.id === menu?.id);
  const dialogProfile = profiles.find((p) => p.id === dialog?.id);
  const closeDialog = () => setDialog(null);

  return (
    <>
      <div className="pcards" ref={grid}>
        {profiles.map((p) => {
          const isActive = p.id === activeId;
          const isRenaming = p.id === renamingId;
          const { effects, hardware } =
            (isActive ? live : null) ?? p.deviceSettings;
          return (
            <Card
              key={p.id}
              id={p.id}
              isEditing={isRenaming}
              className={isActive ? "active" : ""}
              aria-pressed={isActive}
              title={p.name}
              onClick={(e) => {
                // Clicks with the keyboard have no position.
                click.current = e.detail
                  ? { x: e.clientX, y: e.clientY }
                  : null;
                switchProfile(p.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                onMenu({ id: p.id, x: e.clientX, y: e.clientY });
              }}
            >
              <Cover game={covers.ofProfile(p)} covers={covers} />
              {isActive && <Badge>In use</Badge>}
              <span className="pcard_text">
                {isRenaming ? (
                  <RenameField profile={p} onDone={() => setRenamingId(null)} />
                ) : (
                  <b>{p.name}</b>
                )}
                <Numbers
                  values={[
                    [effects.motionRange, "°", "rotation"],
                    [hardware.powerLimit, "%", "power"],
                  ]}
                />
              </span>
            </Card>
          );
        })}
        {profiles.length === 0 && (
          <p className="pcards_empty">
            No profiles yet. Create one from the settings of your wheel, or
            install a preset from Community.
          </p>
        )}
      </div>

      {menu && menuProfile && (
        <ProfileMenu
          profile={menuProfile}
          place={menu}
          onClose={() => onMenu(null)}
          onRename={setRenamingId}
          onChangeGame={() => setDialog({ kind: "game", id: menu.id })}
          onPublish={() => setDialog({ kind: "publish", id: menu.id })}
        />
      )}
      {dialogProfile && dialog?.kind === "game" && (
        <ChangeGameDialog
          profile={dialogProfile}
          covers={covers}
          onClose={closeDialog}
        />
      )}
      {dialogProfile && dialog?.kind === "publish" && (
        <PublishDialog
          profile={dialogProfile}
          covers={covers}
          onClose={closeDialog}
        />
      )}
    </>
  );
};
