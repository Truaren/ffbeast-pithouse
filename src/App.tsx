import { MainLayout, Sidebar, Topbar } from "@components/layout";
import { ScrollToTop } from "@components/utils";
import { ConnectionPage } from "@pages";
import { useEffect, useState } from "react";
import { HashRouter } from "react-router-dom";
import { toast, Toaster } from "sonner";

import { ReportDialog, useReportStore } from "@/components/report";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { UpdateModal } from "@/components/ui/UpdateModal/UpdateModal";
import { useAutoProfiles } from "@/hooks/use-auto-profiles";
import { errorText, native, onNative } from "@/native";
import { useAppPreferencesStore, useWheelStore } from "@/stores";
import { useUpdateStore } from "@/stores/updateStore";

const App = () => {
  const safeMode = useAppPreferencesStore(
    (s) => s.preferences.performance.safeMode,
  );
  const hotkey = useAppPreferencesStore(
    (s) => s.preferences.centerWheelKey ?? null,
  );

  const isConnected = useWheelStore((s) => s.isConnected);
  const [isSkipped, setIsSkipped] = useState(false);

  useAutoProfiles();

  // Check for updates once per start
  useEffect(() => {
    const { hasCheckedOnStartup, setHasCheckedOnStartup, checkForUpdate } =
      useUpdateStore.getState();
    if (hasCheckedOnStartup) return;
    setHasCheckedOnStartup(true);
    if (useAppPreferencesStore.getState().preferences.autoCheckUpdates)
      void checkForUpdate();
  }, []);

  // After an update, and after a crash of the last run.
  useEffect(() => {
    native
      .appInfo()
      .then(({ version, justUpdated }) => {
        if (justUpdated) toast.success(`Updated to version ${version}`);
      })
      .catch(() => undefined);
    native
      .crashPending()
      .then((crash) => {
        if (crash) useReportStore.getState().open({ crash });
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("safe-mode", safeMode);
  }, [safeMode]);

  // The hotkey works in games too, so the backend handles it.
  useEffect(() => {
    native.setRecenterHotkey(hotkey).catch((e: unknown) => {
      toast.error(`Cannot use ${hotkey} as hotkey`, {
        description: errorText(e),
      });
    });
  }, [hotkey]);

  useEffect(
    () =>
      onNative("wheel:recentered", (error) => {
        if (error) toast.error("Recentering failed", { description: error });
        else toast.info("Wheel centered via hotkey");
      }),
    [],
  );

  return (
    <>
      <UpdateModal />
      <ReportDialog />
      <Toaster
        position="top-center"
        toastOptions={{
          classNames: {
            toast: "toast",
            icon: "toast_icon",
            title: "toast_title",
            description: "toast_description",
            actionButton: "toast_action_button",
            cancelButton: "toast_cancel_button",
            closeButton: "toast_close_button",
          },
        }}
      />

      {isConnected || isSkipped ? (
        <ErrorBoundary>
          <HashRouter>
            <ScrollToTop />
            <div className="canvas">
              <Topbar />
              <div className="canvas_bottom">
                <Sidebar />
                <MainLayout />
              </div>
            </div>
          </HashRouter>
        </ErrorBoundary>
      ) : (
        <ConnectionPage onSkip={() => setIsSkipped(true)} />
      )}
    </>
  );
};

export default App;
