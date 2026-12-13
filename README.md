<div align="center">
  <img src="public/logo.png" alt="FFBeast Pit House logo" width="96" />
  <h1>FFBeast Pit House</h1>
  <p>Set up your FFBeast wheel base and pedals on Windows.</p>

<table>
  <tr>
    <td align="center" width="50%">
      <h3>Stable</h3>
      <a href="https://github.com/Truaren/ffbeast-pithouse/releases/latest"><img src="https://img.shields.io/github/v/release/Truaren/ffbeast-pithouse?label=Pit%20House&style=for-the-badge&color=2e8b47" alt="Stable version" /></a>
      <p><sub>FFBeast API <b>RC.24.1.5</b></sub></p>
      <p>Finished releases, for everyone</p>
      <a href="https://github.com/Truaren/ffbeast-pithouse/releases/latest"><b>Download stable →</b></a>
    </td>
    <td align="center" width="50%">
      <h3>Preview</h3>
      <a href="https://github.com/Truaren/ffbeast-pithouse/releases"><img src="https://img.shields.io/github/v/release/Truaren/ffbeast-pithouse?include_prereleases&label=Pit%20House&style=for-the-badge&color=d4661c" alt="Preview version" /></a>
      <p><sub>FFBeast API <b>RC.26.1.1</b></sub></p>
      <p>Not released yet, for testers</p>
      <a href="https://github.com/Truaren/ffbeast-pithouse/releases"><b>Download preview →</b></a>
    </td>
  </tr>
</table>

**[Features](#what-it-does)** ·
**[Report a problem](#problems-and-ideas)** ·
**[Changelog](CHANGELOG.md)**

</div>

Pit House is the configuration app for steering wheels built on the
[FFBeast](https://ffbeast.github.io/) force feedback controller. Recenter the
wheel, set the rotation for each game, tune the force feedback, calibrate pedals,
and let profiles switch by themselves when a game starts.

## Download

Stable gets only finished releases from the `stable` branch. Preview gets what
is not released yet, from the `preview` branch, and can have bugs.

Take `FFBeast Pit House_x.y.z_x64-setup.exe` to install, or the `.zip` to run it
without installing. From 5.0 on, the app updates itself. Choose the channel in **Settings → General
→ Update channel**: Stable or Preview.

### Requirements

- Windows 10 or 11, 64-bit
- FFBeast firmware with the API of your channel: RC.24.1.5 for Stable 4.2,
  RC.26.1.1 for Preview
- Microsoft Edge WebView2, which is part of Windows 11. On Windows 10 the
  installer adds it if it is missing.

## What it does

- **Dashboard** with the live wheel position and torque, recenter in one click,
  rotation and pedal bars.
- **Recenter hotkey** that works inside games.
- **Profiles** for each game, with covers, undo, import and export. A default
  profile is applied when the wheel connects.
- **Auto profiles** switch when the `.exe` of a game starts, also while the app
  sits in the tray.
- **Community presets** and a **game compatibility list** with reports from other
  drivers.
- **Every firmware setting**: effects, base, axes, buttons and pins, each with a
  description.
- **Pedals**: set up nearly any USB pedals by pressing them, then adjust curves
  and dead zones.
- 16 themes, tray, start with Windows. Works offline except for presets, the
  game list and updates.

## Screenshots

<p align="center">
  <img src="docs/Main.png" alt="Dashboard" width="49%" />
  <img src="docs/Profiles.png" alt="Profiles" width="49%" />
</p>
<p align="center">
  <img src="docs/Pedals.png" alt="Pedals" width="49%" />
  <img src="docs/Effects.png" alt="Force effects" width="49%" />
</p>
<p align="center">
  <img src="docs/Compatibility.png" alt="Game compatibility" width="49%" />
  <img src="docs/Themes.png" alt="Themes" width="49%" />
</p>

## Problems and ideas

The fastest way is inside the app: **Settings → Report a problem → Send
report**. It sends your message together with what is needed to find the cause:
Windows version, wheel and pedal settings and the recent log. **Show what is
sent** shows all of it before sending; your user folder is replaced by `~`.

You can also [open an issue](https://github.com/Truaren/ffbeast-pithouse/issues/new/choose).
Please attach the log: **Settings → Report a problem → Log → Open folder**.

## Your data

| What                  | Where                                      |
| --------------------- | ------------------------------------------ |
| Profiles and settings | `%APPDATA%\com.ffbeast.pithouse`           |
| Log                   | `%LOCALAPPDATA%\com.ffbeast.pithouse\logs` |
| Program               | `%LOCALAPPDATA%\FFBeast Pit House`         |

Updates and uninstalling leave your profiles and settings in place. To keep a
backup, copy the first folder.

## Build from source

You need Node.js (version in `.nvmrc`), Rust and the Visual Studio Build Tools
with the C++ workload. The repository picks the MSVC toolchain by itself.

```bash
git clone https://github.com/Truaren/ffbeast-pithouse.git
cd ffbeast-pithouse
npm install

npm run app:dev        # start with hot reload
npm test               # interface tests
cargo test --manifest-path src-tauri/Cargo.toml

npm run app:build      # installer in src-tauri/target/release/bundle/nsis
npm run app:zip        # zip in src-tauri/target/release/bundle/zip
```

Without hardware, set `PITHOUSE_SIMULATE=1` before `npm run app:dev` to get a
simulated wheel and pedals.

| Folder                 | Content                                       |
| ---------------------- | --------------------------------------------- |
| `src-tauri/src/wheel`  | FFBeast USB protocol and the wheel connection |
| `src-tauri/src/pedals` | Pedal definitions, setup and calibration      |
| `src`                  | Interface (React and TypeScript)              |
| `pedals`               | Bundled pedal definitions (`pedal.json`)      |

Pull requests go to the `preview` branch.

## Changelog

Every change is listed in [CHANGELOG.md](CHANGELOG.md) and in the notes of each
release.

## Support the project

If Pit House is useful to you, the **Donate** button in the app helps to keep it
going.

## Acknowledgements

- [shubham0x13](https://github.com/shubham0x13) for
  [ffbeast-wheel-webhid-api](https://github.com/shubham0x13/ffbeast-wheel-webhid-api),
  which the app used up to version 4.
- [yaxraj-rajput](https://github.com/yaxraj-rajput) for the original repository
  and ideas for the interface.
- [osnipezzini](https://github.com/osnipezzini) for the
  [FFBeast](https://github.com/osnipezzini/FFBeast) project.
- Icons: [UIcons by Flaticon](https://www.flaticon.com/uicons).

## License

[MIT](LICENSE). Made for the FFBeast community.

<p>
  <a href="https://github.com/Truaren/ffbeast-pithouse/releases"><img src="https://img.shields.io/github/downloads/Truaren/ffbeast-pithouse/total?style=flat-square&color=6b7280" alt="Downloads" /></a>
  <a href="https://github.com/Truaren/ffbeast-pithouse/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Truaren/ffbeast-pithouse/ci.yml?branch=stable&style=flat-square&label=CI" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Truaren/ffbeast-pithouse?style=flat-square&color=6b7280" alt="License" /></a>
</p>
