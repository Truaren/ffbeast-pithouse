import "./style.scss";

import { useState } from "react";
import { NavLink } from "react-router-dom";

import { type RouteConfig, ROUTES } from "@/routes";
import { useAppPreferencesStore } from "@/stores";

export const Sidebar = () => {
  const config = useAppPreferencesStore((s) => s.preferences.sidebarConfig);
  const [tooltip, setTooltip] = useState<{ title: string; top: number } | null>(
    null,
  );

  const item = (id: string) => config?.find((c) => c.id === id);
  const routes = Object.entries(ROUTES)
    .filter(([id, r]) => r !== ROUTES.settings && (item(id)?.visible ?? true))
    .sort(([a], [b]) =>
      config?.length ? (item(a)?.order ?? 999) - (item(b)?.order ?? 999) : 0,
    )
    .map(([, route]) => route);

  const link = (route: RouteConfig, className: string) => {
    const show = (e: React.SyntheticEvent<HTMLElement>) => {
      const { top, height } = e.currentTarget.getBoundingClientRect();
      setTooltip({ title: route.title, top: top + height / 2 });
    };
    const hide = () => setTooltip(null);
    return (
      <NavLink
        key={route.path}
        to={route.path}
        aria-label={route.title}
        className={({ isActive }) => `${className} ${isActive ? "active" : ""}`}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && show(e)}
        onBlur={hide}
      >
        <i className={route.icon} />
      </NavLink>
    );
  };

  return (
    <nav className="sidebar" aria-label="Pages">
      <div className="bottom">
        <div className="buttons">
          {routes.map((r) => link(r, "navlink sidebar_button"))}
          {link(ROUTES.settings, "settings_button")}
        </div>
      </div>
      {tooltip && (
        <span className="nav_tooltip" style={{ top: tooltip.top }}>
          {tooltip.title}
        </span>
      )}
    </nav>
  );
};
