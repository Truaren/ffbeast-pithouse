/** How cards react to the pointer and to being chosen. */
import type { PointerEvent } from "react";

const TILT_DEGREES = 5;
const EASE_OUT = "cubic-bezier(0.2, 0.8, 0.2, 1)";

const isCalm = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches ||
  document.body.classList.contains("safe-mode");

/** Leans the card towards the pointer. Its parent must not move with it. */
export function lean(e: PointerEvent<HTMLElement>) {
  const card = e.currentTarget;
  if (e.pointerType === "touch" || !card.parentElement) return;
  const r = card.parentElement.getBoundingClientRect();
  const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
  card.style.setProperty("--light-x", `${x * 100}%`);
  card.style.setProperty("--light-y", `${y * 100}%`);
  if (isCalm()) return;
  card.style.setProperty("--turn-x", `${(0.5 - y) * 2 * TILT_DEGREES}deg`);
  card.style.setProperty("--turn-y", `${(x - 0.5) * 2 * TILT_DEGREES}deg`);
}

export function straighten(e: PointerEvent<HTMLElement>) {
  e.currentTarget.style.removeProperty("--turn-x");
  e.currentTarget.style.removeProperty("--turn-y");
}

export interface Point {
  x: number;
  y: number;
}

/** A wave from the click, a frame drawn around the card, and the badge pops. */
export function celebrate(card: HTMLElement, click: Point | null) {
  const layer = card.querySelector(".pcard_effects");
  if (!layer || !card.parentElement || isCalm()) return;
  const r = card.parentElement.getBoundingClientRect();
  const x = click ? click.x - r.left : r.width / 2;
  const y = click ? click.y - r.top : r.height / 2;
  const radius = Math.hypot(
    Math.max(x, r.width - x),
    Math.max(y, r.height - y),
  );

  const wave = document.createElement("span");
  wave.className = "pcard_wave";
  wave.style.left = `${x - radius}px`;
  wave.style.top = `${y - radius}px`;
  wave.style.width = wave.style.height = `${2 * radius}px`;

  const ns = "http://www.w3.org/2000/svg";
  const frame = document.createElementNS(ns, "svg");
  const rect = document.createElementNS(ns, "rect");
  for (const [name, value] of Object.entries({
    x: "1.5",
    y: "1.5",
    rx: "12.5",
    pathLength: "1",
    "stroke-dasharray": "1 1",
  }))
    rect.setAttribute(name, value);
  frame.append(rect);

  layer.replaceChildren(wave, frame);
  wave.animate(
    [
      { transform: "scale(0)", opacity: 0.55 },
      { transform: "scale(1)", opacity: 0 },
    ],
    { duration: 620, easing: EASE_OUT, fill: "both" },
  ).onfinish = () => {
    wave.remove();
    frame.remove();
  };
  rect.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
    duration: 520,
    easing: "cubic-bezier(0.5, 0, 0.2, 1)",
    fill: "both",
  });
  // The normal frame takes over when the drawn one is complete.
  card.animate([{ opacity: 0 }, { opacity: 0 }], {
    duration: 520,
    pseudoElement: "::after",
  });
  card.querySelector(".pcard_badge")?.animate(
    [
      { transform: "scale(0.4)", opacity: 0 },
      { transform: "scale(1.1)", opacity: 1, offset: 0.65 },
      { transform: "none", opacity: 1 },
    ],
    { duration: 320, delay: 180, easing: EASE_OUT, fill: "backwards" },
  );
}

/**
 * Moves a cover from where it was to where it is now. A copy above the page
 * does it, because lists and cards would clip the cover itself.
 */
export function travel(cover: HTMLElement, from: DOMRect) {
  const to = cover.getBoundingClientRect();
  if (!to.width || !from.width || isCalm()) return;
  const style = getComputedStyle(cover);
  const copy = cover.cloneNode(true) as HTMLElement;
  copy.classList.add("cover_travelling");
  Object.assign(copy.style, {
    left: `${to.left}px`,
    top: `${to.top}px`,
    width: `${to.width}px`,
    height: `${to.height}px`,
    padding: style.padding,
    fontSize: style.fontSize,
    objectPosition: style.objectPosition,
  });
  document.body.append(copy);
  cover.style.visibility = "hidden";
  copy.animate(
    [
      {
        transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`,
      },
      { transform: "none" },
    ],
    { duration: 380, easing: EASE_OUT },
  ).onfinish = () => {
    copy.remove();
    cover.style.visibility = "";
  };
}
