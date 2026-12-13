import "./style.scss";

import type { ComponentType } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { Icon, type IconName } from "@/components/ui";

import { About } from "./About";
import { Appearance } from "./Appearance";
import { Feedback } from "./Feedback";
import { General } from "./General";
import { License } from "./License";
import { MenuEditor } from "./MenuEditor";

const SECTIONS: {
  id: string;
  title: string;
  icon: IconName;
  component: ComponentType;
}[] = [
  { id: "general", title: "General", icon: "settings", component: General },
  {
    id: "appearance",
    title: "Appearance",
    icon: "appearance",
    component: Appearance,
  },
  { id: "menu", title: "Menu", icon: "menu", component: MenuEditor },
  { id: "license", title: "License", icon: "license", component: License },
  {
    id: "feedback",
    title: "Report a problem",
    icon: "feedback",
    component: Feedback,
  },
  { id: "about", title: "About", icon: "about", component: About },
];

export const Settings = () => {
  // Other pages open a section with `state: { tab }`.
  const location = useLocation();
  const navigate = useNavigate();
  const tab = (location.state as { tab?: string } | null)?.tab;
  const section = SECTIONS.find((s) => s.id === tab) ?? SECTIONS[0];
  const Content = section.component;

  return (
    <div className="settings_page">
      <nav aria-label="Settings">
        <h1>Settings</h1>
        {SECTIONS.map(({ id, title, icon }) => (
          <button
            key={id}
            type="button"
            aria-current={id === section.id ? "page" : undefined}
            onClick={() =>
              void navigate(location.pathname, {
                state: { tab: id },
                replace: true,
              })
            }
          >
            <Icon name={icon} />
            {title}
          </button>
        ))}
      </nav>
      <div key={section.id} className="settings_section">
        <h1>{section.title}</h1>
        <Content />
      </div>
    </div>
  );
};
