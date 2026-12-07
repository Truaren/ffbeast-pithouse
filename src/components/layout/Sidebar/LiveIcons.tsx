import { useEffect, useRef } from "react";

import { Icon } from "@/components/ui";
import { findPedalPad, type Pedal, pedalTravel } from "@/pedal-input";
import { useAppPreferencesStore, useWheelStore } from "@/stores";
import { isCalm } from "@/utils/motion";

// Both write to the icon directly. Rendering on every input would be wasteful.

/** Turns with the real wheel. */
export const WheelIcon = () => {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    let shown: number | null = null;
    const show = () => {
      const { isConnected, deviceState } = useWheelStore.getState();
      const angle =
        isConnected && deviceState && !isCalm()
          ? Math.round(deviceState.positionDegrees)
          : null;
      if (angle === shown || !ref.current) return;
      shown = angle;
      ref.current.classList.toggle("live", angle !== null);
      ref.current.style.setProperty("--steering", `${angle ?? 0}deg`);
    };
    show();
    return useWheelStore.subscribe(show);
  }, []);

  return <Icon name="dashboard" ref={ref} />;
};

const PARTS: [Pedal, selector: string][] = [
  ["Throttle", ".throttle"],
  ["Brake", ".brake"],
  ["Clutch", ".clutch"],
];

/** Presses the pedals that are pressed. */
export const PedalsIcon = () => {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const icon = ref.current;
    if (!icon) return;
    const parts = PARTS.map(([pedal, selector]) => ({
      pedal,
      element: icon.querySelector<SVGElement>(selector),
      shown: 0,
    }));
    let frame = 0;

    const update = () => {
      const pads = navigator.getGamepads().filter((p) => p !== null);
      const { preferences } = useAppPreferencesStore.getState();
      const pad = isCalm()
        ? undefined
        : findPedalPad(pads, preferences.pedalDeviceId);
      icon.classList.toggle("live", pad !== undefined);
      for (const part of parts) {
        const travel = Math.round(pedalTravel(pad, part.pedal, preferences));
        if (travel === part.shown) continue;
        part.shown = travel;
        part.element?.style.setProperty("--travel", String(travel / 100));
      }
      // Without a controller there is nothing to ask for.
      frame = pads.length > 0 ? requestAnimationFrame(update) : 0;
    };
    const start = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    start();
    window.addEventListener("gamepadconnected", start);
    return () => {
      window.removeEventListener("gamepadconnected", start);
      cancelAnimationFrame(frame);
    };
  }, []);

  return <Icon name="pedals" ref={ref} />;
};
