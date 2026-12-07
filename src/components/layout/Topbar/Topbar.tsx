import "./style.scss";

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { Button } from "@/components/ui/Button/Button";
import { DonateModal } from "@/components/ui/DonateModal/DonateModal";
import { ProfilePanel } from "@/components/ui/ProfilePanel/ProfilePanel";
import { errorText, native } from "@/native";
import {
  useAppPreferencesStore,
  useDeviceSettingsStore,
  useProfileStore,
  useWheelStore,
} from "@/stores";
import { confirmToast } from "@/utils/toast";

export const Topbar = () => {
  const { activeProfile, isDirty } = useProfileStore();
  const [showProfiles, setShowProfiles] = useState(false);
  const [showDonate, setShowDonate] = useState(false);
  const navigate = useNavigate();

  const { preferences } = useAppPreferencesStore();
  const isPro = preferences.isPro ?? false;

  const activeStats = activeProfile
    ? {
        power: activeProfile.deviceSettings?.hardware?.powerLimit ?? 0,
        degrees: activeProfile.deviceSettings?.effects?.motionRange ?? 0,
        intensity:
          activeProfile.deviceSettings?.effects?.totalEffectStrength ?? 0,
      }
    : null;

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

  const handleSaveToProfile = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeProfile) return;

    try {
      const settings = useDeviceSettingsStore.getState().settings;
      const preferences = useAppPreferencesStore.getState().preferences;
      useProfileStore.getState().updateActiveProfile(settings, preferences);
      toast.success(`Profile "${activeProfile.name}" saved!`);
    } catch (err) {
      toast.error((err as Error).message);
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

      <div className="right" style={{ position: "relative" }}>
        <button
          className={`profile_toggle_btn ${showProfiles ? "open" : ""} ${isDirty ? "dirty" : ""}`}
          onClick={() => setShowProfiles((v) => !v)}
          title={activeProfile?.name ?? "Manage Profiles"}
        >
          <i className="icon fi fi-sr-user" />
          <span className="profile_name">
            {activeProfile ? activeProfile.name : "Select Profile"}
          </span>
          {activeStats && (
            <span className="profile_stats">
              <span className="pstat">
                <i className="icon fi fi-rr-bolt" />
                {activeStats.power}%
              </span>
              <span className="pstat">
                <i className="icon fi fi-rr-rotate-right" />
                {activeStats.degrees}°
              </span>
            </span>
          )}
          {isDirty && <span className="dirty_dot" />}
          <i
            className={`icon fi fi-rr-angle-${showProfiles ? "up" : "down"} chevron`}
          />
        </button>

        {activeProfile && (
          <Button
            variant={isDirty ? "tonal" : "secondary"}
            onClick={handleSaveToProfile}
            title={
              isDirty ? "Save changes to profile" : "Profile is up to date"
            }
            icon="fi fi-sr-disk"
          />
        )}

        {showProfiles && (
          <ProfilePanel onClose={() => setShowProfiles(false)} />
        )}
      </div>

      {showDonate && <DonateModal onClose={() => setShowDonate(false)} />}
    </div>
  );
};
