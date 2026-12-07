import { useLayoutEffect, useRef, useState } from "react";

import { Icon } from "@/components/ui";
import { useLiveSettings } from "@/hooks/use-live-settings";
import { useProfilesPage } from "@/hooks/use-profiles-page";
import { useProfileStore } from "@/stores";

/**
 * Shows the profile in use and opens the Profiles page. There, the same button
 * turns into the way back.
 */
export const ProfileButton = () => {
  const profile = useProfileStore((s) => s.activeProfile);
  const live = useLiveSettings();
  const { isOpen, originTitle, open, close } = useProfilesPage();

  const profileFace = useRef<HTMLSpanElement>(null);
  const backFace = useRef<HTMLSpanElement>(null);
  const [widths, setWidths] = useState<{ profile: number; back: number }>();

  // The width changes smoothly, so it has to be a number.
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => {
      if (profileFace.current && backFace.current)
        setWidths({
          profile: profileFace.current.offsetWidth + 2,
          back: backFace.current.offsetWidth + 2,
        });
    });
    if (profileFace.current) observer.observe(profileFace.current);
    if (backFace.current) observer.observe(backFace.current);
    return () => observer.disconnect();
  }, []);

  const settings = live ?? profile?.deviceSettings;
  const rotation = settings?.effects.motionRange;
  const power = settings?.hardware.powerLimit;
  const name = profile?.name ?? "Select profile";
  // The icons need no words, but the tooltip and screen readers have them.
  const details = [
    name,
    rotation !== undefined && `rotation ${rotation}°`,
    power !== undefined && rotation !== undefined && `power ${power}%`,
  ]
    .filter(Boolean)
    .join(", ");
  const label = isOpen ? `Back to ${originTitle}` : `Profiles. ${details}`;

  return (
    // Keeps its size while the button changes, so nothing next to it moves.
    <div
      className="profile_button_place"
      style={{ width: widths && Math.max(widths.profile, widths.back) }}
    >
      <button
        type="button"
        className={`profile_button ${isOpen ? "back" : ""}`}
        style={{ width: widths?.[isOpen ? "back" : "profile"] }}
        aria-label={label}
        title={isOpen ? undefined : details}
        onClick={isOpen ? close : open}
      >
        <span className="face profile_face" ref={profileFace}>
          <b>{name}</b>
          {rotation !== undefined && (
            <span className="numbers">
              <span>
                <Icon name="rotation" />
                <strong>{rotation}°</strong>
              </span>
              {power !== undefined && (
                <span>
                  <Icon name="power" />
                  <strong>{power}%</strong>
                </span>
              )}
            </span>
          )}
        </span>
        <span className="face back_face" ref={backFace}>
          <i className="icon fi fi-rr-angle-left" />
          <b>Back to {originTitle}</b>
        </span>
      </button>
    </div>
  );
};
