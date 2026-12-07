import type { Ref } from "react";

import { SHAPES } from "./shapes";

export type IconName = keyof typeof SHAPES;

/** Moves while the link or button around it is pointed at. */
export const Icon = ({
  name,
  className = "",
  ref,
}: {
  name: IconName;
  className?: string;
  ref?: Ref<SVGSVGElement>;
}) => (
  <svg
    ref={ref}
    className={`icon_comp ${className}`}
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    {SHAPES[name]}
  </svg>
);
