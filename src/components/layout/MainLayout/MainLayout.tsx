import "./style.scss";

import { Navigate, Route, Routes } from "react-router-dom";

import { Profiles } from "@/pages/Profiles";
import { PROFILES_PATH, ROUTES } from "@/routes";

export const MainLayout = () => (
  <main className="main_screen">
    <Routes>
      {Object.values(ROUTES).map(({ path, component: Component }) => (
        <Route key={path} path={path} element={<Component />} />
      ))}
      <Route path={PROFILES_PATH} element={<Profiles />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </main>
);
