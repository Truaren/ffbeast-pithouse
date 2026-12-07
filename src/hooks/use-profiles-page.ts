import { useLocation, useNavigate } from "react-router-dom";

import { PROFILES_PATH, ROUTES } from "@/routes";

/** The Profiles page opens from any page and leads back to it. */
export function useProfilesPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { pathname } = location;
  const from = (location.state as { from?: string } | null)?.from;
  const origin =
    Object.values(ROUTES).find((r) => r.path === from) ?? ROUTES.dashboard;
  return {
    isOpen: pathname === PROFILES_PATH,
    /** Title of the page it leads back to. */
    originTitle: origin.title,
    open: () => void navigate(PROFILES_PATH, { state: { from: pathname } }),
    close: () => void navigate(origin.path),
  };
}
