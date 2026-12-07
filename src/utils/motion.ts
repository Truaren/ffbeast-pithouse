/** The user wants less motion, in Windows or with Safe Mode. */
export const isCalm = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches ||
  document.body.classList.contains("safe-mode");
