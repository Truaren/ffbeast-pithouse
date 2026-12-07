import { useDeviceSettingsStore, useWheelStore } from "@/stores";

/** Assumed motor torque at a power limit of 100%. The wheel does not know it. */
const MOTOR_MAX_NM = 15;

/** Live torque. `raw` is signed, -10000 to 10000. */
export function useTorque() {
  const raw = useWheelStore((s) => s.deviceState?.torque ?? 0);
  const powerLimit = useDeviceSettingsStore(
    (s) => s.settings.hardware.powerLimit,
  );
  const percent = Math.min(100, Math.abs(raw) / 100);
  return {
    raw,
    percent,
    newtonMeters: (percent / 100) * (powerLimit / 100) * MOTOR_MAX_NM,
  };
}
