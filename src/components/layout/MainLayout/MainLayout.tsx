import "./style.scss";

import { useEffect, useRef } from "react";
import { Route, Routes, useLocation } from "react-router-dom";

import { ROUTES } from "@/routes";

import { useTitleBar } from "../TitleBarContext";

export const MainLayout = () => {
  const { extraContent } = useTitleBar();
  const scrollerRef = useRef<HTMLDivElement>(null);

  const location = useLocation();
  const activeRoute =
    Object.values(ROUTES).find((r) => r.path === location.pathname) ??
    ROUTES.effects;

  useEffect(() => {
    if (scrollerRef.current) {
      scrollerRef.current.scrollTop = 0;
    }
  }, [location.pathname]);

  if (activeRoute?.fullWidth) {
    const FullWidthComponent = activeRoute.component;
    return (
      <div className="main_screen full-width">
        <FullWidthComponent />
      </div>
    );
  }

  return (
    <div className="main_screen">
      <div className="settings_panel">
        <div className="title">
          <h1>{activeRoute.title}</h1>
          <div className="buttons">{extraContent}</div>
        </div>

        <div className="scroller" ref={scrollerRef}>
          <Routes>
            {Object.values(ROUTES).map(({ path, component: Component }) =>
              path === ROUTES.settings.path ? null : (
                <Route key={path} path={path} element={<Component />} />
              ),
            )}
          </Routes>
        </div>
      </div>
    </div>
  );
};
