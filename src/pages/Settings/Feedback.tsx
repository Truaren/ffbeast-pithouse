import { toast } from "sonner";

import { useReportStore } from "@/components/report";
import { Button } from "@/components/ui";
import { errorText, native } from "@/native";

import { Group, Row } from "./Row";

const openFolder = (folder: "data" | "logs") =>
  native.openAppFolder(folder).catch((e: unknown) => {
    toast.error("Cannot open the folder", { description: errorText(e) });
  });

export const Feedback = () => {
  const open = useReportStore((s) => s.open);

  return (
    <>
      <Group>
        <Row
          title="Report a problem or an idea"
          note="Goes straight to the developer, with the log if you allow it"
        >
          <Button size="sm" onClick={() => open()}>
            Send report
          </Button>
        </Row>
      </Group>
      <Group title="Files">
        <Row title="Log" note="What the app did recently. Attached to reports">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void openFolder("logs")}
          >
            Open folder
          </Button>
        </Row>
        <Row
          title="Profiles and settings"
          note="Copy this folder to keep a backup"
        >
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void openFolder("data")}
          >
            Open folder
          </Button>
        </Row>
      </Group>
    </>
  );
};
