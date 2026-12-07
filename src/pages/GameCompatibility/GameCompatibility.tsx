import "./style.scss";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui";
import { errorText } from "@/native";

import {
  cachedGames,
  fetchGames,
  type GameList,
  type Status,
  STATUS_NAMES,
  STATUSES,
} from "./compatibility";
import { GamePage } from "./GamePage";
import { GameStatus } from "./StatusLabel";

export const GameCompatibility = () => {
  const [list, setList] = useState<GameList | null>(cachedGames);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Status | "all">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollTop = useRef(0);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      setList(await fetchGames());
      setError(null);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const cached = cachedGames();
    if (cached && !cached.isStale) return;
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const games = list?.games ?? [];
  const needle = search.trim().toLowerCase();
  const shown = games.filter(
    (g) =>
      (filter === "all" || g.status === filter) &&
      g.name.toLowerCase().includes(needle),
  );
  const openGame = games.find((g) => g.id === openId);
  const isOpen = openGame !== undefined;

  // Back to the same place in the list
  useLayoutEffect(() => {
    if (!isOpen && gridRef.current)
      gridRef.current.scrollTop = scrollTop.current;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);

  if (openGame) {
    const index = shown.indexOf(openGame);
    const goTo = (i: number) => {
      const target = index >= 0 ? shown[i] : undefined;
      return target && (() => setOpenId(target.id));
    };
    return (
      <GamePage
        key={openGame.id}
        game={openGame}
        onBack={() => setOpenId(null)}
        onPrevious={goTo(index - 1)}
        onNext={goTo(index + 1)}
        onReported={() => void load()}
      />
    );
  }

  return (
    <div className="compat_page">
      <header className="compat_bar">
        <h1>Compatibility</h1>
        {list && (
          <small>Updated {new Date(list.updatedAt).toLocaleString()}</small>
        )}
        <Button
          variant="secondary"
          disabled={isLoading}
          onClick={() =>
            void load().then((ok) =>
              ok
                ? toast.success("Game list updated")
                : toast.error("The game list could not be updated"),
            )
          }
        >
          {isLoading ? "Updating..." : "Update"}
        </Button>
        <input
          type="search"
          placeholder="Search games"
          aria-label="Search games"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </header>

      <div className="compat_filters">
        {(["all", ...STATUSES] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={filter === s}
            onClick={() => setFilter(s)}
          >
            {s === "all"
              ? "All"
              : s === "issue"
                ? "Issues or mixed"
                : STATUS_NAMES[s]}{" "}
            <span>
              {s === "all"
                ? games.length
                : games.filter((g) => g.status === s).length}
            </span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="compat_empty">
          {list
            ? "No games found."
            : error
              ? `The game list could not be loaded: ${error}`
              : "Loading games..."}
        </p>
      ) : (
        <div
          className="compat_grid"
          ref={gridRef}
          onScroll={(e) => {
            scrollTop.current = e.currentTarget.scrollTop;
          }}
        >
          {shown.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`compat_tile ${g.status}`}
              title={g.name}
              onClick={() => setOpenId(g.id)}
            >
              {g.image ? (
                <img src={g.image} alt="" loading="lazy" />
              ) : (
                <span className="compat_no_image" />
              )}
              <strong>{g.name}</strong>
              <GameStatus game={g} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
