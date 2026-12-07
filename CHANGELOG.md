# Changelog

## 5.0.0 (unreleased)

The native part of the app is rewritten in Rust (Tauri 2) and replaces Electron.

### Measurements: 4.2.0 compared to 5.0.0

|                                      | 4.2.0    | 5.0.0    | 4.2.0 relative to 5.0.0  |
| ------------------------------------ | -------- | -------- | ------------------------ |
| Installer                            | 94.1 MB  | 4.8 MB   | 19.6x                    |
| Files on disk                        | 361.9 MB | 13.2 MB  | 27.4x                    |
| Start until the window shows content | 750 ms   | 406 ms   | 185%                     |
| Memory                               | 136.8 MB | 116.0 MB | 118%                     |
| CPU, share of one core               | 24.9%    | 20.2%    | 123%                     |
| UI request to the backend and back   | 0.29 ms  | 1.16 ms  | **4.1x slower in 5.0.0** |

The last column is the old value divided by the new one, as a percentage below
200% and as a factor above.

How it was measured: release builds on the same PC (Ryzen 9 5900X, 32 GB,
Windows 10), no wheel connected, connection screen visible.

- Start: median of 10 starts each, after one warm-up start.
- Memory and CPU: median of 3 runs each. Memory is the private working set of
  all processes of the app. CPU is the average over 60 seconds, starting 30
  seconds after launch.
- UI request: mean of 1500 requests that read the preferences file.
- Files on disk: 5.0.0 uses the WebView2 runtime of Windows, which is not
  counted. 4.2.0 brings its own browser.

Start, memory, CPU and UI requests were measured before the last interface
changes. A single 10 second sample of the final build showed 15.7% CPU.

Not measured: input latency of a real wheel and real pedals.

### Breaking changes

- Pedal plugins are now data files (`pedal.json`) instead of JavaScript
  (`index.js`). The three bundled plugins are converted. Custom `index.js`
  plugins have to be rewritten; "How to add" on the Pedals page explains it.
- Profiles no longer change settings that describe the rig: motor, encoder,
  directions, gains, calibration, braking, pins, buttons and analog axes. They
  change the effects, power limit, position smoothing and speed buffer size.
- Pedal curves, names and dead zone sliders of 4.x are not imported.
- The browser version (GitHub Pages) is discontinued.

### Added

- "Continue without wheel" on the connection screen. Before, it existed in
  development builds only.
- The wheel connects and reconnects on its own, without a Connect button.
- Import and export of profiles.
- Current sense gain on the Base page, firmware version on the License page.
- Dynamic dampening is read from the wheel. Before, it was only written.
- Custom pedal definitions in the app data folder, which updates do not touch.
- Profiles, preferences and settings of 4.x are imported on first start. The
  original files are left untouched.
- Community presets can be searched by game and author, not only by name, and
  the list shows when it is loading, empty or not reachable.
- A page that crashes shows an error with a way back instead of an empty window.
- The Compatibility page shows all games with cover pictures, filters by result
  and a page for each game: instructions on one side, reports on the other. New
  reports are sent from the page of the game.
- Profiles have their own page instead of a window above the app. The profile in
  the top bar opens it and turns into a button that leads back to the page you
  came from.
- My profiles shows every profile with the cover of its game, rotation and power.
  One click applies it. Right click or "Edit current" to rename, duplicate,
  export, publish or delete a profile, or to change its game.
- Switching, installing and deleting profiles can be undone, including unsaved
  changes.
- Community presets open on a page of their own that compares them with the
  current settings of the wheel. "Only install" adds a preset without applying
  it, and installed presets are marked. The list can be filtered by game and
  sorted.
- Presets can be installed without a connected wheel.
- New sidebar icons that show what each page is about, in the colors of the
  theme. The wheel turns with the real one and the pedals move when they are
  pressed; the others move when pointed at or clicked.
- The Settings page has six sections in a list instead of seven tabs, and each one
  fits into the window. Themes are shown as small pictures of the app, and the
  sidebar pages are reordered by dragging.
- The device ID can be copied with a button.
- The window can be resized and maximized. The sidebar and the top bar stay in
  place, and all sidebar icons fit at the smallest size.
- Page names appear when pointing at an icon in the sidebar.
- Log file, automated tests, and a simulated wheel and pedals for development
  (debug builds, `PITHOUSE_SIMULATE=1`).

### Changed

- Protocol checked against the official RC.26.1.1 API.
- Connecting shows the settings of the wheel. Only a profile marked as default
  is applied, once per app start. The star can be cleared again.
- Deleting the active profile no longer applies another one.
- Community presets keep your power limit and pedal bindings.
- Publishing a preset no longer sends your images, auto profile rules and other
  preferences.
- The details of a preset list only the values that installing it changes.
- There is no limit of 10 profiles anymore.
- Switching profiles no longer asks about unsaved changes. Undo brings them back.
- The top bar shows the current rotation and power, not those last saved in the
  profile, and "Save changes" appears only if there is something to save.
- Any profile can be published, not only the active one.
- The game list refreshes itself once a day. Before, it stayed the same until
  "Update" was pressed.
- The interface is tidied up following Apple's Human Interface Guidelines, with
  the same layout: visible panels on the dashboard, device buttons in one row
  with Save & Reboot first, neutral sidebar icons with the accent color only for
  the current page, equal margins and titles on all pages, and pages that use the
  full width.
- Buttons, sliders, switches and drop-down lists look and work the same on every
  page. Before, there were about 35 kinds of buttons and three kinds of sliders.
  Setting names are brighter, values line up, slider tracks are clearly visible,
  and no label is smaller than 10px.
- Setting descriptions close with Esc and always stay inside the window. They also
  open for PRO settings without a license.
- Text is easier to read in all 16 themes, with at least 4.5:1 contrast for
  secondary text. Animations follow the Windows setting for reduced motion.
- PRO status comes from the wheel.
- The recenter hotkey needs Ctrl or Alt, except for keys such as F1 to F24 and
  the numpad, because a global hotkey blocks the key in other programs.
- Icons and font are part of the app and work offline.
- The privacy text describes what the app really sends.

### Fixed

- Motion Range on the Effects page changed Position Smoothing, and Soft Stop
  Range changed the Speed Buffer Size.
- Connecting a wheel could overwrite its motor and encoder settings with those
  of the first profile in the list.
- Renaming a profile discarded unsaved changes.
- Auto profiles undid a manual profile change while the game was running.
- Activation reported success for any key with a valid format.
- "Start with System" did nothing.
- Clearing the recenter hotkey did not release the key.
- Values could not be typed into many number fields, and sliders moved with the
  keyboard were not applied.
- The default pedal plugin was never loaded, and the selection was forgotten.
- The Logitech G920 adapter and Moza pedals could not save a calibration.
- Pedal dead zones were applied to the wrong end on non-inverted throttles, and
  calibrating one pedal made the dead zones of the others permanent.
- Button presses on the Monitoring page only showed up when an axis moved.
- The Axes page showed the wrong live axes, treated raw dead zones as percent
  and cut off the button trigger settings.
- Community presets showed an invented power supply, motor and windings if the
  author had not given them, and "30mm Mag" for everyone. Their details showed
  made-up values for missing settings and always "OFF" for Invert Joystick.
- Long profile names were cut off without a hint and could not be told apart.
  They now use two lines on the Profiles page, and the device buttons make room
  for them in the top bar.
- After switching profiles quickly, the wheel could end up with a different one
  than the app showed.
- The details of messages were hard to read.
- The OLED Blue theme had a grey background instead of a black one.
- The link to the author on the About page could not be read.
- A game got the best rating when equally many reports disagreed. It now says
  "Mixed reports".
- Broken entries from the community server could crash the profile window.
- The connection screen kept the whole dashboard running behind it and redrew a
  blur effect in every frame.
- The bar in the pedal calibration jumped from empty to full. It now shows how much
  of the travel was reached.
- Pin descriptions and pin numbers did not match the firmware.
- The built-in wheel image could disappear after an update.
- A crash while saving could damage the profile file.
- `npm run build` failed with type errors.

### Security

- The UI no longer has access to Node.js. It can only call the app's own
  commands.
- Pedal plugins can no longer run code.

### Removed

- "Reset to Default" in the settings, which only reset the theme.
- Performance switches, protocol modes, the Pulse button mode and the "set max"
  and "Reset" buttons, which had no effect on the wheel.
- Electron, `node-hid` and the WebHID library.
- Pages and components that were not reachable from the app.
