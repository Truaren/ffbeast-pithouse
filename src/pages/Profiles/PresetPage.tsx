import { Button } from "@/components/ui";
import { useLiveSettings } from "@/hooks/use-live-settings";
import { installPreset, switchProfile } from "@/profile-actions";
import type { CommunityPreset } from "@/server";
import { useAppPreferencesStore, useProfileStore } from "@/stores";
import {
  getSetting,
  presetWrites,
  PRO_FIELDS,
  profileWrites,
  SettingField,
} from "@/wheel";

import { Cover, Numbers } from "./Card";
import type { GameCovers } from "./games";
import { usePresetStore } from "./presets";

const FIELDS: [SettingField, label: string, unit: string][] = [
  [SettingField.MotionRange, "Motion range", "°"],
  [SettingField.TotalEffectStrength, "Total effect strength", "%"],
  [SettingField.IntegratedSpringStrength, "Integrated spring", "%"],
  [SettingField.StaticDampeningStrength, "Static dampening", "%"],
  [SettingField.DynamicDampeningStrength, "Dynamic dampening", "%"],
  [SettingField.SoftStopRange, "Soft stop range", "°"],
  [SettingField.SoftStopStrength, "Soft stop strength", "%"],
  [SettingField.SoftStopDampeningStrength, "Soft stop dampening", "%"],
  [SettingField.DirectXConstantDirection, "Invert constant force", ""],
  [SettingField.DirectXSpringStrength, "Spring force", "%"],
  [SettingField.DirectXConstantStrength, "Constant force", "%"],
  [SettingField.DirectXPeriodicStrength, "Periodic force", "%"],
  [SettingField.PositionSmoothing, "Position smoothing", "%"],
  [SettingField.SpeedBufferSize, "Speed sample buffer", ""],
];

const valueText = (field: SettingField, value: number, unit: string) =>
  field === SettingField.DirectXConstantDirection
    ? value === 1
      ? "On"
      : "Off"
    : `${value}${unit}`;

/** What installing changes, compared with the wheel if it is connected. */
const Changes = ({ preset }: { preset: CommunityPreset }) => {
  const live = useLiveSettings();
  const isPro = useAppPreferencesStore((s) => s.preferences.isPro);
  const writes = new Map(
    presetWrites(preset.deviceSettings, isPro).map((w) => [w.field, w.value]),
  );
  const rows = FIELDS.flatMap(([field, label, unit]) => {
    const value = writes.get(field);
    if (value === undefined) return [];
    const now = live ? getSetting(live, field) : undefined;
    return [{ field, label, unit, value, now }];
  });
  const changes = rows.filter((r) => r.now !== r.value);
  const same = rows.length - changes.length;
  const locked = isPro
    ? 0
    : profileWrites(preset.deviceSettings).filter((w) =>
        PRO_FIELDS.includes(w.field as SettingField),
      ).length;

  return (
    <section className="profiles_panel">
      <h2>{live ? "What changes on your wheel" : "Settings"}</h2>
      <dl>
        {changes.map(({ field, label, unit, value, now }) => (
          <div key={field}>
            <dt>{label}</dt>
            <dd>
              {typeof now === "number" && (
                <span>now {valueText(field, now, unit)}</span>
              )}
              {valueText(field, value, unit)}
            </dd>
          </div>
        ))}
        <div>
          <dt>Power limit</dt>
          <dd>{live ? `stays ${live.hardware.powerLimit}%` : "stays yours"}</dd>
        </div>
      </dl>
      {same > 0 && (
        <p className="quiet">
          {same === 1
            ? "1 setting is the same already."
            : `${same} settings are the same already.`}
        </p>
      )}
      {locked > 0 && (
        <p className="quiet">
          {locked === 1 ? "1 setting needs" : `${locked} settings need`} a PRO
          license and will not change.
        </p>
      )}
    </section>
  );
};

export const PresetPage = ({
  preset,
  covers,
  onBack,
  onUsed,
}: {
  preset: CommunityPreset;
  covers: GameCovers;
  onBack: () => void;
  /** The preset is in use now. */
  onUsed: () => void;
}) => {
  const own = useProfileStore((s) =>
    s.profiles.find((p) => p.presetId === preset.id),
  );
  const activeId = useProfileStore((s) => s.activeProfile?.id);
  const isInUse = own !== undefined && own.id === activeId;
  const like = usePresetStore((s) => s.like);
  const countInstall = usePresetStore((s) => s.countInstall);
  const game = covers.ofPreset(preset);
  const { effects } = preset.deviceSettings;
  const rig = (
    [
      ["Power supply", preset.rig.psu],
      ["Motor", preset.rig.motor],
      ["Windings", preset.rig.windings],
    ] as const
  ).filter(([, value]) => value !== undefined);

  const install = (use: boolean) => {
    installPreset(preset, game, use);
    countInstall(preset);
    if (use) onUsed();
  };

  return (
    <>
      <header className="preset_bar">
        <Button
          variant="secondary"
          size="sm"
          icon="icon fi fi-rr-angle-left"
          onClick={onBack}
        >
          All presets
        </Button>
      </header>
      <div className="preset_body">
        <section className="preset_hero">
          <Cover game={game} covers={covers} />
          <div className="preset_info">
            <div>
              <h1>{preset.name}</h1>
              <p className="quiet">
                {game || "Any game"}, by {preset.author}
              </p>
            </div>
            <Numbers
              values={[
                [effects.motionRange, "°", "rotation"],
                [effects.totalEffectStrength, "%", "strength"],
              ]}
            />
            <div className="preset_actions">
              {own ? (
                <Button
                  disabled={isInUse}
                  onClick={() => {
                    switchProfile(own.id);
                    onUsed();
                  }}
                >
                  {isInUse ? "In use" : "Use"}
                </Button>
              ) : (
                <>
                  <Button onClick={() => install(true)}>Install and use</Button>
                  <Button variant="secondary" onClick={() => install(false)}>
                    Only install
                  </Button>
                </>
              )}
              <Button
                variant="secondary"
                className={`preset_like ${preset.hasLiked ? "liked" : ""}`}
                icon={`icon fi ${preset.hasLiked ? "fi-sr-heart" : "fi-rr-heart"}`}
                title={preset.hasLiked ? "You like this preset" : "Like"}
                aria-pressed={preset.hasLiked}
                onClick={() => void like(preset)}
              >
                {preset.likes}
              </Button>
              <span className="quiet">
                {preset.installs === 1
                  ? "1 install"
                  : `${preset.installs} installs`}
              </span>
            </div>
          </div>
        </section>
        <div className="preset_columns">
          <Changes preset={preset} />
          <section className="profiles_panel">
            <h2>From the author</h2>
            <p className={preset.description ? "" : "quiet"}>
              {preset.description || "No description."}
            </p>
            {rig.length > 0 && (
              <>
                <h2>Made with</h2>
                <dl>
                  {rig.map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </section>
        </div>
      </div>
    </>
  );
};
