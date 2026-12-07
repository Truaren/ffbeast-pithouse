import "./style.scss";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui";
import { useProfileSwitcher } from "@/hooks/use-profile-switcher";
import { errorText } from "@/native";
import {
  type CommunityPreset,
  fetchPresets,
  likePreset,
  matchesSearch,
  recordInstall,
  serverPost,
} from "@/server";
import {
  useAppPreferencesStore,
  useDeviceSettingsStore,
  useProfileStore,
  useWheelStore,
} from "@/stores";
import { type Profile } from "@/types";
import { adoptPreset, FIELD_LOCATION, PRO_FIELDS } from "@/wheel";

import { PresetDetailModal } from "./components/PresetDetailModal";

const POPULAR_GAMES = [
  "Assetto Corsa",
  "Assetto Corsa Competizione",
  "Automobilista 2",
  "BeamNG.drive",
  "DiRT Rally 2.0",
  "EA SPORTS WRC",
  "Euro Truck Simulator 2",
  "F1 23",
  "Forza Horizon 5",
  "iRacing",
  "Le Mans Ultimate",
  "rFactor 2",
  "Richard Burns Rally",
  "Other",
];

interface ProfilePanelProps {
  onClose: () => void;
}

export const ProfilePanel = ({ onClose }: ProfilePanelProps) => {
  const profileStore = useProfileStore();
  const { profiles, activeProfile } = profileStore;
  const { switchProfile } = useProfileSwitcher();

  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** Null until the first load finished. */
  const [presets, setPresets] = useState<CommunityPreset[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [publishForm, setPublishForm] = useState({
    username: "",
    game: "",
    otherGame: "",
    psuVolts: "",
    psuAmps: "",
    motorSize: "",
    windings: "",
    description: "",
  });

  // Inline rename state: id of profile being renamed + draft text
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  // Delete confirm state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadPresets = useCallback(async () => {
    try {
      setPresets(await fetchPresets());
      setLoadFailed(false);
      return true;
    } catch (e) {
      console.error("Failed to load presets:", e);
      setLoadFailed(true);
      return false;
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void loadPresets(), 0);
    return () => clearTimeout(timer);
  }, [loadPresets]);

  const updatePreset = (id: string, patch: Partial<CommunityPreset>) =>
    setPresets(
      (list) =>
        list?.map((p) => (p.id === id ? { ...p, ...patch } : p)) ?? null,
    );

  const handlePublishClick = () => {
    if (!activeProfile) {
      toast.error("Please select a profile to publish first.");
      return;
    }
    setIsPublishModalOpen(true);
  };

  const handlePublishSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile) return;

    setIsPublishing(true);

    try {
      const finalGame =
        publishForm.game === "Other" ? publishForm.otherGame : publishForm.game;

      const isUserPro = useAppPreferencesStore.getState().preferences.isPro;
      const profileDataToPublish = JSON.parse(
        JSON.stringify(activeProfile),
      ) as Profile;

      // If user is FREE, strip PRO settings from the published data
      if (!isUserPro) {
        for (const field of PRO_FIELDS) {
          const { scope, key } = FIELD_LOCATION[field];
          const section = profileDataToPublish.deviceSettings[
            scope
          ] as unknown as Record<string, unknown>;
          delete section[key];
        }
      }

      // Create a clean version for publishing
      const cleanProfile: Partial<Profile> & {
        appPreferences: Profile["appPreferences"];
      } = {
        name: profileDataToPublish.name,
        deviceSettings: profileDataToPublish.deviceSettings,
        appPreferences: {
          isPro: isUserPro,
          wheelName:
            finalGame ||
            (profileDataToPublish.appPreferences?.wheelName ?? "Generic"),
        },
      };

      const payload = {
        username: publishForm.username,
        psuVolts: publishForm.psuVolts,
        psuAmps: publishForm.psuAmps,
        motorSize: publishForm.motorSize,
        windings: publishForm.windings,
        description: publishForm.description,
        profileData: cleanProfile,
      };

      await serverPost("/publish", payload);
      toast.success("Preset published successfully!");
      setIsPublishModalOpen(false);
      setPublishForm({
        username: "",
        game: "",
        otherGame: "",
        psuVolts: "",
        psuAmps: "",
        motorSize: "",
        windings: "",
        description: "",
      });
    } catch (err) {
      toast.error("Publishing failed", { description: errorText(err) });
    } finally {
      setIsPublishing(false);
    }
  };

  const handleInstall = (preset: CommunityPreset) => {
    try {
      if (!useWheelStore.getState().isConnected)
        throw new Error("Connect the wheel before installing a preset.");

      const { preferences } = useAppPreferencesStore.getState();
      profileStore.createProfile(
        preset.name,
        adoptPreset(
          useDeviceSettingsStore.getState().settings,
          preset.deviceSettings,
          preferences.isPro,
        ),
        { ...preferences, wheelName: preset.appPreferences.wheelName },
      );
      setSelectedId(null);
      toast.success(`"${preset.name}" installed and applied!`);
    } catch (e) {
      toast.error(errorText(e));
      return;
    }
    // Only a counter; the preset is installed either way.
    recordInstall(preset.id)
      .then(() => updatePreset(preset.id, { installs: preset.installs + 1 }))
      .catch(console.error);
  };

  const handleLike = async (preset: CommunityPreset) => {
    try {
      const likes = await likePreset(preset.id);
      updatePreset(preset.id, {
        hasLiked: true,
        likes: likes ?? preset.likes + 1,
      });
    } catch (e) {
      toast.error("Failed to like preset", { description: errorText(e) });
    }
  };

  // --- Profile actions ---
  const createFromWheel = () => {
    if (!useWheelStore.getState().isConnected) {
      toast.error("Connect the wheel to create a profile from it.");
      return;
    }
    try {
      profileStore.createProfile(
        `Profile ${profiles.length + 1}`,
        useDeviceSettingsStore.getState().settings,
        useAppPreferencesStore.getState().preferences,
      );
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const count = profileStore.importProfiles(await file.text());
      toast.success(`Imported profiles: ${count}`);
    } catch (error) {
      toast.error(errorText(error));
    }
    input.value = "";
  };

  const handleExport = async () => {
    try {
      const path = await profileStore.exportProfiles();
      if (path) toast.success("Profiles exported", { description: path });
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const startRename = (p: Profile, e: React.MouseEvent) => {
    e.stopPropagation();
    setRenamingId(p.id);
    setRenameValue(p.name);
    setConfirmDeleteId(null);
  };

  const commitRename = (profileId: string) => {
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== profiles.find((p) => p.id === profileId)?.name) {
      try {
        profileStore.renameProfile(profileId, trimmed);
        toast.success("Profile renamed.");
      } catch (e) {
        toast.error((e as Error).message);
      }
    }
    setRenamingId(null);
  };

  const handleSetDefault = (profileId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    profileStore.toggleDefaultProfile(profileId);
    toast.success("Default profile updated.");
  };

  const askDelete = (profileId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmDeleteId(profileId);
    setRenamingId(null);
  };

  const confirmDelete = (profileId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      profileStore.deleteProfile(profileId);
      toast.success("Profile deleted.");
    } catch (err) {
      toast.error((err as Error).message);
    }
    setConfirmDeleteId(null);
  };

  const cancelDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmDeleteId(null);
  };

  const filteredLocal = profiles.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase()),
  );
  const filteredComm = (presets ?? []).filter((p) => matchesSearch(p, search));
  const selectedPreset = presets?.find((p) => p.id === selectedId) ?? null;

  return (
    <div
      className="profile_hub_overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="profile_hub_panel">
        {/* ====== SIDEBAR ====== */}
        <div className="hub_sidebar">
          <div className="sidebar_header">
            <span className="sidebar_title">Local Profiles</span>
            <Button
              variant="secondary"
              size="sm"
              title="Create new profile from current settings"
              onClick={createFromWheel}
              icon="fi fi-rr-plus"
            />
          </div>

          <div className="sidebar_list">
            {filteredLocal.map((p) => (
              <div
                key={p.id}
                className={`sidebar_item ${activeProfile?.id === p.id ? "active" : ""}`}
                onClick={() => {
                  if (renamingId !== p.id && confirmDeleteId !== p.id) {
                    void switchProfile(p.id);
                  }
                }}
              >
                {/* Delete confirm state */}
                {confirmDeleteId === p.id ? (
                  <div
                    className="delete_confirm_row"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="delete_confirm_text">Delete profile?</span>
                    <div className="delete_confirm_btns">
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={(e) => confirmDelete(p.id, e)}
                      >
                        <i className="fi fi-sr-check" /> Yes
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={cancelDelete}
                      >
                        <i className="fi fi-rr-cross" /> No
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="item_main">
                      {/* Inline rename input */}
                      {renamingId === p.id ? (
                        <input
                          className="rename_input"
                          value={renameValue}
                          autoFocus
                          onChange={(e) => setRenameValue(e.target.value)}
                          onBlur={() => commitRename(p.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitRename(p.id);
                            if (e.key === "Escape") setRenamingId(null);
                          }}
                          onClick={(e) => e.stopPropagation()}
                        />
                      ) : (
                        <span className="item_name" title={p.name}>
                          {p.name}
                        </span>
                      )}
                      {renamingId !== p.id && (
                        <div className="item_stats">
                          <span className="stat">
                            <i className="fi fi-sr-bolt" />
                            <b>
                              {p.deviceSettings?.hardware?.powerLimit ?? 0}%
                            </b>
                          </span>
                          <span className="stat">
                            <i className="fi fi-sr-rotate-right" />
                            <b>
                              {p.deviceSettings?.effects?.motionRange ?? 0}°
                            </b>
                          </span>
                          <i
                            className={`badge ${p.appPreferences?.isPro ? "pro" : "free"}`}
                          >
                            {p.appPreferences?.isPro ? "PRO" : "FREE"}
                          </i>
                          {p.isDefault && (
                            <i
                              className="fi fi-sr-star default_star"
                              title="Default profile"
                            />
                          )}
                        </div>
                      )}
                    </div>

                    {/* Action icons — visible on hover */}
                    {renamingId !== p.id && (
                      <div className="item_actions">
                        <Button
                          variant="ghost"
                          size="xs"
                          className={`item_act_btn ${p.isDefault ? "active_default" : ""}`}
                          title={
                            p.isDefault ? "Default profile" : "Set as default"
                          }
                          onClick={(e) => handleSetDefault(p.id, e)}
                        >
                          <i
                            className={
                              p.isDefault ? "fi fi-sr-star" : "fi fi-rr-star"
                            }
                          />
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          className="item_act_btn"
                          title="Rename profile"
                          onClick={(e) => startRename(p, e)}
                          icon="fi fi-rr-pencil"
                        />
                        <Button
                          variant="ghost"
                          size="xs"
                          className="item_act_btn"
                          title="Delete profile"
                          onClick={(e) => askDelete(p.id, e)}
                          icon="fi fi-rr-cross"
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>

          <div className="sidebar_new_btn" onClick={createFromWheel}>
            <i className="fi fi-rr-plus" /> Create New Slot
          </div>
          <div className="sidebar_file_btns">
            <label className="sidebar_new_btn">
              Import
              <input
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(e) => void handleImport(e)}
              />
            </label>
            <div
              className="sidebar_new_btn"
              onClick={() => void handleExport()}
            >
              Export All
            </div>
          </div>
        </div>

        {/* ====== MAIN ====== */}
        <div className="hub_main">
          <div className="hub_header">
            <div className="search_bar_wrapper">
              <i className="fi fi-rr-search" />
              <input
                type="text"
                placeholder="Search presets, games, authors..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="header_actions">
              <Button
                variant="secondary"
                className="hub_action_btn"
                onClick={() =>
                  void loadPresets().then((ok) =>
                    ok
                      ? toast.success("Presets updated")
                      : toast.error("Failed to load presets"),
                  )
                }
              >
                <i className="fi fi-rr-refresh" /> Update
              </Button>
              <Button
                variant="primary"
                className="hub_action_btn"
                onClick={handlePublishClick}
                disabled={isPublishing}
              >
                <i className="fi fi-sr-paper-plane" /> Publish
              </Button>
              <Button
                variant="ghost"
                title="Close"
                className="hub_close_btn"
                onClick={onClose}
                icon="fi fi-rr-cross"
              />
            </div>
          </div>

          <div className="hub_grid_container">
            <div className="grid_title">Community Hub</div>
            {filteredComm.length === 0 && (
              <p className="hub_empty">
                {loadFailed
                  ? "The presets could not be loaded."
                  : presets === null
                    ? "Loading presets..."
                    : "No presets found."}
              </p>
            )}
            <div className="preset_grid">
              {filteredComm.map((p) => (
                <div
                  key={p.id}
                  className="preset_tile"
                  onClick={() => setSelectedId(p.id)}
                >
                  <div className="tile_header">
                    <div className="tile_tags">
                      <span className="game_tag">
                        {p.appPreferences?.wheelName ?? "Generic"}
                      </span>
                      <i
                        className={`badge ${p.appPreferences?.isPro ? "pro" : "free"}`}
                      >
                        {p.appPreferences?.isPro ? "PRO" : "FREE"}
                      </i>
                    </div>
                  </div>
                  <div className="tile_content">
                    <span className="tile_name">{p.name}</span>
                    <span className="tile_author">by {p.author}</span>
                  </div>
                  <div className="tile_hw">
                    {(
                      [
                        ["fi-sr-bolt", "Power supply", p.rig.psu],
                        ["fi-sr-settings", "Motor", p.rig.motor],
                        ["fi-sr-layers", "Windings", p.rig.windings],
                      ] as const
                    ).map(([icon, label, value]) => (
                      <div key={label} className="hw_chip" title={label}>
                        <i className={`fi ${icon}`} />
                        {value ?? "Not given"}
                      </div>
                    ))}
                  </div>
                  <div className="tile_footer">
                    <div className="tile_stats">
                      <span title="Installs">
                        <i className="fi fi-rr-download" /> {p.installs}
                      </span>
                      <span title="Likes">
                        <i
                          className={`fi fi-sr-heart ${p.hasLiked ? "liked" : ""}`}
                        />{" "}
                        {p.likes}
                      </span>
                    </div>
                    <button
                      className="tile_hover"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(p.id);
                      }}
                    >
                      Install
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {selectedPreset && (
        <PresetDetailModal
          preset={selectedPreset}
          onClose={() => setSelectedId(null)}
          onInstall={handleInstall}
          onLike={handleLike}
        />
      )}

      {/* Publish Profile Modal */}
      {isPublishModalOpen && (
        <div
          className="modal-overlay"
          onClick={() => setIsPublishModalOpen(false)}
        >
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ width: "450px" }}
          >
            <h2>Publish Preset &quot;{activeProfile?.name}&quot;</h2>
            <form onSubmit={handlePublishSubmit}>
              <div className="form-group">
                <label>Your Name / Nickname</label>
                <input
                  type="text"
                  value={publishForm.username}
                  onChange={(e) =>
                    setPublishForm({ ...publishForm, username: e.target.value })
                  }
                  required
                  placeholder="e.g. SpeedRacer99"
                />
              </div>

              <div className="form-group">
                <label>Game</label>
                <select
                  value={publishForm.game}
                  onChange={(e) =>
                    setPublishForm({ ...publishForm, game: e.target.value })
                  }
                  required
                >
                  <option value="" disabled>
                    Select a game...
                  </option>
                  {POPULAR_GAMES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              {publishForm.game === "Other" && (
                <div className="form-group">
                  <label>Specify Game</label>
                  <input
                    type="text"
                    value={publishForm.otherGame}
                    onChange={(e) =>
                      setPublishForm({
                        ...publishForm,
                        otherGame: e.target.value,
                      })
                    }
                    required
                    placeholder="Enter game name"
                  />
                </div>
              )}

              <div style={{ display: "flex", gap: "1rem" }}>
                <div className="form-group" style={{ flex: 1 }}>
                  <label>PSU Volts (V)</label>
                  <input
                    type="number"
                    value={publishForm.psuVolts}
                    onChange={(e) =>
                      setPublishForm({
                        ...publishForm,
                        psuVolts: e.target.value,
                      })
                    }
                    required
                    placeholder="36"
                  />
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label>PSU Amps (A)</label>
                  <input
                    type="number"
                    value={publishForm.psuAmps}
                    onChange={(e) =>
                      setPublishForm({
                        ...publishForm,
                        psuAmps: e.target.value,
                      })
                    }
                    required
                    placeholder="10"
                  />
                </div>
              </div>

              <div style={{ display: "flex", gap: "1rem" }}>
                <div className="form-group" style={{ flex: 1 }}>
                  <label>Motor Size (inch)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={publishForm.motorSize}
                    onChange={(e) =>
                      setPublishForm({
                        ...publishForm,
                        motorSize: e.target.value,
                      })
                    }
                    required
                    placeholder="6.5"
                  />
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label>Winding Strands</label>
                  <input
                    type="number"
                    value={publishForm.windings}
                    onChange={(e) =>
                      setPublishForm({
                        ...publishForm,
                        windings: e.target.value,
                      })
                    }
                    required
                    placeholder="5"
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Description</label>
                <textarea
                  value={publishForm.description}
                  onChange={(e) =>
                    setPublishForm({
                      ...publishForm,
                      description: e.target.value,
                    })
                  }
                  rows={4}
                  maxLength={300}
                  placeholder="Describe your preset (max 300 characters). Example: Optimized for Drifting in Assetto Corsa."
                />
                <span
                  style={{
                    fontSize: "0.7rem",
                    color: "var(--text-secondary)",
                    alignSelf: "flex-end",
                    marginTop: "4px",
                  }}
                >
                  {publishForm.description.length}/300
                </span>
              </div>

              <div className="modal-actions">
                <Button
                  variant="secondary"
                  onClick={() => setIsPublishModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button variant="primary" type="submit" disabled={isPublishing}>
                  {isPublishing ? "Publishing..." : "Submit Preset"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
