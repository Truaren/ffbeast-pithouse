import { useEffect } from "react";
import { useLocation } from "react-router-dom";

import { logInfo } from "@/ui-log";

let loggedPage = "";

export const ScrollToTop = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
    // Which page the user was on is the first question about any problem.
    if (pathname !== loggedPage) logInfo(`page ${pathname}`);
    loggedPage = pathname;
  }, [pathname]);

  return null;
};
