import "./style.scss";

import { useState } from "react";

import { Button } from "@/components/ui/Button/Button";
import type { CommunityPreset } from "@/server";
import { useAppPreferencesStore } from "@/stores";
import { PRO_FIELDS, profileWrites, SettingField } from "@/wheel";

interface PresetDetailModalProps {
  preset: CommunityPreset;
  onClose: () => void;
  onInstall: (preset: CommunityPreset) => void;
  onLike: (preset: CommunityPreset) => Promise<void>;
}

const SECTIONS: [
  title: string,
  [SettingField, label: string, unit: string][],
][] = [
  [
    "Effects",
    [
      [SettingField.MotionRange, "Motion Range", "°"],
      [SettingField.TotalEffectStrength, "Total Effect Strength", "%"],
      [SettingField.IntegratedSpringStrength, "Integrated Spring", "%"],
      [SettingField.StaticDampeningStrength, "Static Dampening", "%"],
      [SettingField.DynamicDampeningStrength, "Dynamic Dampening", "%"],
      [SettingField.SoftStopRange, "Soft Stop Range", "°"],
      [SettingField.SoftStopStrength, "Soft Stop Strength", "%"],
      [SettingField.SoftStopDampeningStrength, "Soft Stop Dampening", "%"],
    ],
  ],
  [
    "DirectX",
    [
      [SettingField.DirectXConstantDirection, "Invert Constant Force", ""],
      [SettingField.DirectXSpringStrength, "Spring Force", "%"],
      [SettingField.DirectXConstantStrength, "Constant Force", "%"],
      [SettingField.DirectXPeriodicStrength, "Periodic Force", "%"],
    ],
  ],
  [
    "Filters",
    [
      [SettingField.PositionSmoothing, "Position Smoothing", "%"],
      [SettingField.SpeedBufferSize, "Speed Sample Buffer", ""],
    ],
  ],
];

/** The values the preset really contains, nothing assumed. */
function buildSections(preset: CommunityPreset) {
  const values = new Map(
    profileWrites(preset.deviceSettings).map((w) => [w.field, w.value]),
  );
  return SECTIONS.map(([category, rows]) => ({
    category,
    params: rows.flatMap(([field, label, unit]) => {
      const value = values.get(field);
      if (value === undefined) return [];
      const text =
        field === SettingField.DirectXConstantDirection
          ? value === 1
            ? "ON"
            : "OFF"
          : `${value}${unit}`;
      return [{ label, value: text, isPro: PRO_FIELDS.includes(field) }];
    }),
  })).filter((s) => s.params.length > 0);
}

export const PresetDetailModal = ({
  onClose,
  preset,
  onInstall,
  onLike,
}: PresetDetailModalProps) => {
  const [isLiking, setIsLiking] = useState(false);
  const isUserPro = useAppPreferencesStore((s) => s.preferences.isPro);

  const isPresetPro = preset.appPreferences.isPro ?? false;
  const sections = buildSections(preset);
  const gameName = preset.appPreferences.wheelName ?? "Generic";

  const handleLike = async () => {
    if (preset.hasLiked || isLiking) return;
    setIsLiking(true);
    await onLike(preset);
    setIsLiking(false);
  };

  return (
    <div className="pdm_overlay" onClick={onClose}>
      <div className="pdm_popup_wrapper" onClick={(e) => e.stopPropagation()}>
        <div className="pdm_popup">
          {/* Header */}
          <div className="pdm_header">
            <div className="pdm_title_col">
              <div className="pdm_badges_row">
                <span className="pdm_game_tag">{gameName}</span>
                <span
                  className={`pdm_version_badge ${isPresetPro ? "pro" : "free"}`}
                >
                  {isPresetPro ? "PRO" : "FREE"}
                </span>
              </div>
              <h2 className="pdm_title">{preset.name}</h2>
              <span className="pdm_author">by {preset.author}</span>
            </div>
            <Button variant="ghost" onClick={onClose} icon="fi fi-rr-cross" />
          </div>

          {/* Body: 3-column settings grid */}
          <div className="pdm_body">
            {sections.map((section) => (
              <div key={section.category} className="pdm_section">
                <div className="pdm_section_header">{section.category}</div>
                <div className="pdm_param_list">
                  {section.params.map((p, idx) => {
                    const isLocked = p.isPro && !isUserPro;
                    return (
                      <div
                        key={idx}
                        className={`pdm_param_row${p.isPro ? " pro" : ""}${isLocked ? " locked" : ""}`}
                      >
                        <span className="pdm_param_label">
                          {p.label}
                          {p.isPro && (
                            <span className="pdm_pro_micro">PRO</span>
                          )}
                          {isLocked && (
                            <i
                              className="fi fi-sr-lock pdm_lock_icon"
                              title="Needs a PRO wheel, stays unchanged"
                            />
                          )}
                        </span>
                        <span className="pdm_param_value">{p.value}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="pdm_footer">
            <p className="pdm_note">
              Power limit, motor, encoder and wiring settings of your wheel stay
              as they are.
            </p>
            <Button
              variant="primary"
              style={{
                width: "100%",
                height: "45px",
                fontSize: "0.95rem",
                borderRadius: "6px",
              }}
              onClick={() => onInstall(preset)}
            >
              <i className="fi fi-sr-download" style={{ marginRight: "8px" }} />
              Install &amp; Apply Preset
            </Button>
          </div>
        </div>

        {/* Right Sidebar: Interaction & Info */}
        <div className="pdm_sidebar">
          <div className="pdm_sidebar_section stretch">
            <div className="pdm_sidebar_title">Description</div>
            <div className="pdm_description_bubble">
              {preset.description || "No description provided for this preset."}
            </div>
          </div>

          <div className="pdm_bottom_group">
            <div className="pdm_sidebar_stats">
              <div className="pdm_stat_item">
                <i className="fi fi-rr-download" />
                <div className="pdm_stat_info">
                  <span className="pdm_stat_val">{preset.installs}</span>
                  <span className="pdm_stat_label">Installs</span>
                </div>
              </div>
              <div className="pdm_stat_item">
                <i
                  className={`fi fi-sr-heart${preset.hasLiked ? " active" : ""}`}
                />
                <div className="pdm_stat_info">
                  <span className="pdm_stat_val">{preset.likes}</span>
                  <span className="pdm_stat_label">Likes</span>
                </div>
              </div>
            </div>

            <div className="pdm_sidebar_actions">
              <Button
                variant="secondary"
                className={`pdm_like_btn${preset.hasLiked ? " liked" : ""}`}
                onClick={handleLike}
                disabled={isLiking || preset.hasLiked}
              >
                <i className="fi fi-sr-heart" />
                {isLiking
                  ? "Sending..."
                  : preset.hasLiked
                    ? "Liked"
                    : "Like This Preset"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
