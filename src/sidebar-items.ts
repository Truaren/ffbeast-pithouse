/** Order and visibility of the pages in the sidebar. */
import type { SidebarConfigItem } from "@/types";

/** All pages in the order of the user. Pages they do not know yet come last. */
export function sidebarItems(
  ids: string[],
  config: SidebarConfigItem[] = [],
): SidebarConfigItem[] {
  return ids
    .map(
      (id, i) =>
        config.find((c) => c.id === id) ?? {
          id,
          visible: true,
          order: config.length + i,
        },
    )
    .sort((a, b) => a.order - b.order)
    .map((item, order) => ({ ...item, order }));
}

export function moveItem(
  items: SidebarConfigItem[],
  from: number,
  to: number,
): SidebarConfigItem[] {
  const target = Math.max(0, Math.min(items.length - 1, to));
  const rest = items.filter((_, i) => i !== from);
  return [...rest.slice(0, target), items[from], ...rest.slice(target)].map(
    (item, order) => ({ ...item, order }),
  );
}
