import { useAppPreferencesStore } from "@/stores";
import { THEMES } from "@/theme";

const GROUPS = [
  { title: "Dark", themes: THEMES.filter((t) => !t.id.startsWith("light")) },
  { title: "Light", themes: THEMES.filter((t) => t.id.startsWith("light")) },
];

/** Each theme is a small picture of the app in its own colors. */
export const Appearance = () => {
  const current = useAppPreferencesStore((s) => s.preferences.theme);
  const setTheme = useAppPreferencesStore((s) => s.setTheme);

  return GROUPS.map(({ title, themes }) => (
    <section key={title} className="settings_themes">
      <h2>{title}</h2>
      <div>
        {themes.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={t.id === current}
            onClick={() => setTheme(t.id)}
          >
            <span className="theme_picture" data-theme={t.id}>
              <i className="bar" />
              <i className="side" />
              <i className="panel" />
            </span>
            {t.name}
          </button>
        ))}
      </div>
    </section>
  ));
};
