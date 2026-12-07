import "./style.scss";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Button, Select } from "@/components/ui";
import { useProfilesPage } from "@/hooks/use-profiles-page";
import { exportProfiles, importProfiles } from "@/profile-actions";
import { useProfileStore } from "@/stores";

import { Community } from "./Community";
import { NewProfileDialog } from "./dialogs";
import { travel } from "./effects";
import { useGameCovers } from "./games";
import { type MenuPlace, MyProfiles } from "./MyProfiles";
import { PresetPage } from "./PresetPage";
import { type Filter, type Sort, usePresetStore } from "./presets";

const coverIn = (selector: string) =>
  document.querySelector<HTMLElement>(`${selector} .cover`);

export const Profiles = () => {
  const covers = useGameCovers();
  const { close } = useProfilesPage();
  const profiles = useProfileStore((s) => s.profiles);
  const activeId = useProfileStore((s) => s.activeProfile?.id ?? null);
  const presets = usePresetStore((s) => s.presets);

  const [tab, setTab] = useState<"mine" | "community">("mine");
  const [filter, setFilter] = useState<Filter>({
    game: "",
    sort: "installs",
    search: "",
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuPlace | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const fileInput = useRef<HTMLInputElement>(null);
  const shownActiveIdRef = useRef(activeId);
  const scrollTopRef = useRef(0);
  const opening = useRef<DOMRect | null>(null);
  const returningRef = useRef<{ id: string; from: DOMRect } | null>(null);

  useEffect(() => {
    void usePresetStore.getState().load();
  }, []);

  const openPreset = (id: string) => {
    opening.current =
      coverIn(`[data-card="${CSS.escape(id)}"]`)?.getBoundingClientRect() ??
      null;
    setOpenId(id);
  };
  const closePreset = () => {
    const from = coverIn(".preset_hero")?.getBoundingClientRect();
    returningRef.current = openId && from ? { id: openId, from } : null;
    setOpenId(null);
  };

  // The cover grows from the card into the page of the preset.
  useLayoutEffect(() => {
    const cover = openId ? coverIn(".preset_hero") : null;
    if (cover && opening.current) travel(cover, opening.current);
    opening.current = null;
  }, [openId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // An open menu takes Esc for itself.
      if (e.key !== "Escape" || document.querySelector(":popover-open")) return;
      if (openId) closePreset();
      else close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const preset = presets?.find((p) => p.id === openId);
  if (preset)
    return (
      <div className="profiles_page">
        <PresetPage
          preset={preset}
          covers={covers}
          onBack={closePreset}
          onUsed={() => {
            setOpenId(null);
            setTab("mine");
          }}
        />
      </div>
    );

  const games = [
    ...new Set((presets ?? []).map((p) => covers.ofPreset(p)).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b));

  const tabButton = (id: typeof tab, title: string, note: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => {
        scrollTopRef.current = 0;
        setTab(id);
      }}
    >
      <b>{title}</b>
      <small>{note}</small>
    </button>
  );

  // A new filter starts at the top of the list.
  const changeFilter = (patch: Partial<Filter>) => {
    setFilter((f) => ({ ...f, ...patch }));
    document.querySelector(".pcards")?.scrollTo(0, 0);
  };

  return (
    <div className="profiles_page">
      <header className="profiles_bar">
        <div className="profiles_tabs" role="tablist">
          {tabButton(
            "mine",
            "My profiles",
            `${profiles.length} saved on this PC`,
          )}
          {tabButton(
            "community",
            "Community",
            presets
              ? `${presets.length} presets shared by other drivers`
              : "Presets shared by other drivers",
          )}
        </div>
        {tab === "mine" ? (
          <>
            <Button
              variant="secondary"
              disabled={!activeId}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                if (activeId)
                  setMenu({ id: activeId, x: r.left, y: r.bottom + 6 });
              }}
            >
              Edit current
              <i className="icon fi fi-rr-angle-small-down" />
            </Button>
            <Button
              variant="secondary"
              onClick={() => fileInput.current?.click()}
            >
              Import
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                const input = e.currentTarget;
                const file = input.files?.[0];
                if (file)
                  void importProfiles(file).then(() => {
                    input.value = "";
                  });
              }}
            />
            <Button
              variant="secondary"
              disabled={profiles.length === 0}
              onClick={() => void exportProfiles()}
            >
              Export all
            </Button>
            <Button variant="secondary" onClick={() => setIsCreating(true)}>
              New profile
            </Button>
          </>
        ) : (
          <>
            <Select
              label="Game"
              value={filter.game}
              options={[
                { value: "", label: "All games" },
                ...games.map((g) => ({ value: g, label: g })),
              ]}
              onChange={(game) => changeFilter({ game })}
            />
            <Select
              label="Sort by"
              value={filter.sort}
              options={[
                { value: "installs", label: "Most installed" },
                { value: "likes", label: "Most liked" },
                { value: "name", label: "By name" },
              ]}
              onChange={(sort) => changeFilter({ sort: sort as Sort })}
            />
            <input
              type="search"
              placeholder="Search presets"
              aria-label="Search presets"
              value={filter.search}
              onChange={(e) => changeFilter({ search: e.target.value })}
            />
          </>
        )}
      </header>

      {tab === "mine" ? (
        <MyProfiles
          covers={covers}
          shownActiveIdRef={shownActiveIdRef}
          menu={menu}
          onMenu={setMenu}
        />
      ) : (
        <Community
          covers={covers}
          filter={filter}
          scrollTopRef={scrollTopRef}
          returningRef={returningRef}
          onOpen={openPreset}
        />
      )}

      {isCreating && (
        <NewProfileDialog
          covers={covers}
          onClose={() => setIsCreating(false)}
        />
      )}
    </div>
  );
};
