import { Button, Icon } from "@/components/ui";
import { native } from "@/native";

import { Group } from "./Row";

const Link = ({ url, children }: { url: string; children: string }) => (
  <button
    type="button"
    className="settings_link"
    onClick={() => void native.openUrl(url)}
  >
    {children}
  </button>
);

export const About = () => (
  <>
    <Group>
      <div className="settings_row banner">
        <Icon name="dashboard" />
        <span className="settings_text">
          <b>FFBeast Pit House {__APP_VERSION__}</b>
          <small>
            Made by <Link url="https://github.com/truaren">truaren</Link>. Some
            icons are{" "}
            <Link url="https://www.flaticon.com/uicons">
              UIcons by Flaticon
            </Link>
            .
          </small>
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            void native.openUrl("https://github.com/Truaren/ffbeast-pithouse")
          }
        >
          GitHub
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void native.openUrl("https://ffbeast.github.io/")}
        >
          Documentation
        </Button>
      </div>
    </Group>
    <section className="settings_legal">
      <h2>Safety and legal</h2>
      <p className="warning">
        <b>Force feedback devices can produce strong forces.</b> Start with a
        low strength and raise it step by step. Keep hands, clothing and other
        objects away from moving parts. Stop if you feel any discomfort.
      </p>
      <p>
        This software is provided &quot;as is&quot;, without warranty of any
        kind, either expressed or implied. The developers and contributors are
        not liable for any damages or losses arising from its use. It is
        licensed under the MIT License: you are free to use, modify and
        distribute it under its terms.
      </p>
      <p>
        Settings and profiles are stored on your computer. The app goes online
        to check for and download updates from GitHub, to load the game list and
        community presets (with a random ID that counts likes and installs), and
        to send the reports, reviews and presets you submit yourself. A report
        can include system details, the settings of the wheel and pedals and the
        app log, with your user folder replaced by ~; you can see it before
        sending.
      </p>
    </section>
  </>
);
