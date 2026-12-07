import { useRef, useState } from "react";

import { Icon, ToggleSwitch } from "@/components/ui";
import { ROUTES } from "@/routes";
import { moveItem, sidebarItems } from "@/sidebar-items";
import { useAppPreferencesStore } from "@/stores";

export const MenuEditor = () => {
  const config = useAppPreferencesStore((s) => s.preferences.sidebarConfig);
  const setConfig = useAppPreferencesStore((s) => s.setSidebarConfig);
  // Not outside of the component: the routes import this page.
  const items = sidebarItems(
    Object.keys(ROUTES).filter((id) => id !== "settings"),
    config,
  );
  const list = useRef<HTMLUListElement>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const move = (id: string, to: number) => {
    const from = items.findIndex((i) => i.id === id);
    if (from !== to) setConfig(moveItem(items, from, to));
  };

  /** The place in the list at this height of the window. */
  const placeAt = (y: number) => {
    const rows = [...(list.current?.children ?? [])];
    const below = rows.findIndex((r) => y < r.getBoundingClientRect().bottom);
    return below < 0 ? rows.length - 1 : below;
  };

  return (
    <>
      <p className="settings_hint">
        Drag to reorder. Pages you turn off disappear from the menu on the left.
      </p>
      {/* Not HTML drag and drop, because Tauri takes that for files. */}
      <ul
        ref={list}
        className={`menu_editor ${draggedId ? "dragging" : ""}`}
        onPointerDown={(e) => {
          const target = e.target as HTMLElement;
          const row = target.closest<HTMLElement>("li");
          if (!row || e.button !== 0 || target.closest(".toggle")) return;
          // The list keeps the pointer; rows move in the page while dragging.
          e.currentTarget.setPointerCapture(e.pointerId);
          setDraggedId(row.dataset.id ?? null);
        }}
        onPointerMove={(e) => {
          if (draggedId) move(draggedId, placeAt(e.clientY));
        }}
        onLostPointerCapture={() => setDraggedId(null)}
      >
        {items.map(({ id, visible }, index) => {
          const { icon, title } = ROUTES[id];
          return (
            <li
              key={id}
              data-id={id}
              className={`${visible ? "" : "hidden_page"} ${id === draggedId ? "dragged" : ""}`}
            >
              <button
                type="button"
                className="grip"
                aria-label={`Move ${title} with the arrow keys`}
                onKeyDown={(e) => {
                  const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
                  if (!step) return;
                  e.preventDefault();
                  move(
                    id,
                    Math.max(0, Math.min(items.length - 1, index + step)),
                  );
                }}
              />
              <Icon name={icon} />
              <b>{title}</b>
              <ToggleSwitch
                label={`Show ${title}`}
                hideLabel
                checked={visible}
                onToggle={(on) =>
                  setConfig(
                    items.map((i) => (i.id === id ? { ...i, visible: on } : i)),
                  )
                }
              />
            </li>
          );
        })}
      </ul>
    </>
  );
};
