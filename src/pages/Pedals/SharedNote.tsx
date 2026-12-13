import type { PedalName } from "@/pedals";

export const SharedNote = ({
  pedals,
  labels,
}: {
  pedals: PedalName[];
  labels: Record<PedalName, string>;
}) =>
  pedals.length > 1 && (
    <p className="pedals_warning">
      <b>
        {labels[pedals[0]]} and {labels[pedals[1]].toLowerCase()} share one
        axis.
      </b>{" "}
      They work, but pressed together they cancel each other out. Look for
      &quot;separate pedals&quot; in the driver of your pedals.
    </p>
  );
