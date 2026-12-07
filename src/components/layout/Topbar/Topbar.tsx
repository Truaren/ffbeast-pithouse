import "./style.scss";

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { Button } from "@/components/ui/Button/Button";
import { DonateModal } from "@/components/ui/DonateModal/DonateModal";
import { useProfilesPage } from "@/hooks/use-profiles-page";
import { errorText, native } from "@/native";
import { saveActiveProfile } from "@/profile-actions";
import {
  useAppPreferencesStore,
  useProfileStore,
  useWheelStore,
} from "@/stores";
import { confirmToast } from "@/utils/toast";

import { ProfileButton } from "./ProfileButton";

export const Topbar = () => {
  const isDirty = useProfileStore((s) => s.isDirty);
  const { isOpen: isOnProfiles } = useProfilesPage();
  const [showDonate, setShowDonate] = useState(false);
  const navigate = useNavigate();

  const { preferences } = useAppPreferencesStore();
  const isPro = preferences.isPro ?? false;

  const isConnected = useWheelStore((s) => s.isConnected);

  const handleReboot = () => {
    native
      .wheelCommand("reboot")
      .catch((e: unknown) => toast.error("Reboot failed: " + errorText(e)));
  };

  const handleSaveAndReboot = () => {
    native
      .wheelCommand("saveAndReboot")
      .then(() => toast.success("Settings saved. Rebooting..."))
      .catch((e: unknown) =>
        toast.error("Save & Reboot failed: " + errorText(e)),
      );
  };

  const handleSwitchToDfu = async () => {
    const ok = await confirmToast(
      "Switch to DFU mode for firmware flashing?",
      undefined,
      "dfu-mode",
      "warning",
    );
    if (!ok) return;
    native
      .wheelCommand("dfu")
      .catch((e: unknown) => toast.error("DFU switch failed: " + errorText(e)));
  };

  const handleBadgeClick = () => {
    if (!isPro) {
      void navigate("/settings", { state: { tab: "license" } });
    }
  };

  return (
    <div className="topbar">
      <div className="left">
        <div className="title">
          <h1>FFBeast Pit House</h1>
        </div>
        <div className="info">
          <span className="version">v{__APP_VERSION__}</span>
          <button
            className={`badge ${isPro ? "pro" : "free"}`}
            onClick={handleBadgeClick}
            title={
              isPro ? "PRO License Active" : "Click to activate PRO license"
            }
          >
            {isPro ? "PRO" : "FREE"}
          </button>
        </div>
      </div>

      <div className="device_actions">
        <div className="action_pair">
          <Button
            variant="tonal"
            size="sm"
            onClick={handleSaveAndReboot}
            disabled={!isConnected}
            title="Store the current settings in the wheel and reboot it"
          >
            <i className="icon fi fi-sr-floppy-disks" />
            Save &amp; Reboot
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleReboot}
            disabled={!isConnected}
            title="Reboot the wheel without saving"
          >
            <i className="icon fi fi-sr-rotate-right" />
            Reboot
          </Button>
        </div>
        <div className="action_pair">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleSwitchToDfu()}
            disabled={!isConnected}
            title="Prepare the wheel for a firmware update"
          >
            <i className="icon fi fi-sr-bolt dfu_icon" />
            Switch to DFU…
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowDonate(true)}
            title="Support the developer"
          >
            <i className="icon fi fi-sr-heart donate_icon" />
            Donate
          </Button>
        </div>
      </div>

      <div className="right">
        {isDirty && (
          <Button
            // On the Profiles page, the way back is the main button.
            variant={isOnProfiles ? "secondary" : "primary"}
            onClick={saveActiveProfile}
            title="Store the current settings in the profile"
          >
            Save changes
          </Button>
        )}
        <ProfileButton />
      </div>

      {showDonate && <DonateModal onClose={() => setShowDonate(false)} />}
    </div>
  );
};
