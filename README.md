<div align="center">
  <img src="public/logo.png" alt="FFBeast Pit House Logo" width="120" />
  <h1>FFBeast Pit House</h1>
  <p><strong>Powerful configuration tool for racing simulators</strong></p>
</div>

<p align="center">
  <a href="https://github.com/Truaren/ffbeast-pithouse/releases/latest">
    <img src="https://img.shields.io/github/v/release/Truaren/ffbeast-pithouse?display_name=tag&style=for-the-badge&color=success" />
  </a>
  <img src="https://img.shields.io/badge/Platform-Windows-blue?style=for-the-badge&logo=windows" alt="Platform" />
  <img src="https://img.shields.io/badge/Tech-Rust_%7C_Tauri_%7C_React-informational?style=for-the-badge" alt="Tech Stack" />
</p>

---

## 🏁 About

**FFBeast Pit House** is the ultimate companion software for your sim-racing hardware. Completely reimagined and rebuilt from the ground up, this sleek configuration hub allows you to seamlessly manage, tweak, and perfect your custom wheelbases and racing accessories.

## ✨ Key Features

- **Modern UI/UX:** A beautifully redesigned, dark-mode interface inspired by premium sim-racing ecosystem software.
- **Smart Auto-Profiles:** The app intelligently detects running games (`.exe` processes) and automatically switches to your pre-configured hardware profiles on the fly.
- **Persistent Local Settings:** All your tweaks, custom profiles, and system preferences are instantly saved locally and persist between restarts.
- **Real-time Telemetry:** Interactive dashboards, torque visualizers, and raw data monitors to tune your hardware to perfection.
- **Zero Bloat:** Rust backend with a native window, no bundled browser. See the measurements in the [changelog](CHANGELOG.md).

## 📸 Gallery

<p align="center">
  <img src="docs/Main.png" alt="Main Dashboard" width="49%" />
  <img src="docs/Themes.png" alt="Themes Customization" width="49%" />
</p>
<p align="center">
  <img src="docs/Base.png" alt="Base Configuration" width="49%" />
  <img src="docs/Axes.png" alt="Axes Settings" width="49%" />
</p>
<p align="center">
  <img src="docs/Effects.png" alt="Force Feedback Effects" width="49%" />
  <img src="docs/Buttons.png" alt="Button Mapping" width="49%" />
</p>
<p align="center">
  <img src="docs/AutoProfiler.png" alt="Auto-Profiler" width="49%" />
  <img src="docs/Monitoring.png" alt="Real-time Monitoring" width="49%" />
</p>
<p align="center">
  <img src="docs/Pins.png" alt="Pins Configuration" width="49%" />
  <img src="docs/Protocols.png" alt="Supported Protocols" width="49%" />
</p>

## 🚀 Installation

1. Go to the [Releases page](https://github.com/Truaren/ffbeast-pithouse/releases/latest).
2. Download the latest `FFBeast Pit House_X.X.X_x64-setup.exe` installer.
3. Run the installer and launch the app.
4. Enjoy!

## 🛠️ Development & Build

Want to build FFBeast Pit House from source or contribute?

### Prerequisites

- Node.js (version in `.nvmrc`) and Git
- Rust with the MSVC toolchain (`stable-x86_64-pc-windows-msvc`)
- Visual Studio Build Tools with the C++ workload

### Quick Start

```bash
# Clone the repository
git clone https://github.com/Truaren/ffbeast-pithouse.git

# Navigate into the directory
cd ffbeast-pithouse

# Install dependencies
npm install

# Start the app with hot reload
npm run app:dev

# Run the tests
npm test
cargo test --manifest-path src-tauri/Cargo.toml

# Build the Windows installer (src-tauri/target/release/bundle/nsis)
npm run app:build
```

If your default Rust toolchain is not MSVC, set
`RUSTUP_TOOLCHAIN=stable-x86_64-pc-windows-msvc` first.

Without hardware, set `PITHOUSE_SIMULATE=1` before `npm run app:dev` to get a
simulated wheel and pedals.

## 💖 Support the Project

If you enjoy using FFBeast Pit House and want to support its continuous development, consider using the **Donate** button inside the app. Every contribution helps improve the project!

## 🗺️ Roadmap

Here is a glimpse of what's planned for the future of FFBeast Pit House:

- **Global User Preset Repository:** A centralized, cloud-based hub where users can share, rate, and download community-made game configurations and FFBeast profiles.
- **Third-party Accessory Support:** Native integration for standalone Logitech, Fanatec, Moza, and other popular USB pedals, shifters, and handbrakes.
- **DIY Hardware Integration:** Direct support for Arduino Nano and similar microcontrollers (via USB/DirectInput) to natively visualize and calibrate your custom DIY pedals and shifters right inside Pit House.
- **Advanced Telemetry Overlay:** In-game visual overlays for real-time wheelbase clipping and torque output monitoring.

## 🙏 Acknowledgements

Icons: [UIcons by Flaticon](https://www.flaticon.com/uicons).

FFBeast Pit House wouldn't be possible without the incredible work and foundation laid by the open-source sim-racing community. A massive thank you to:

- **[shubham0x13](https://github.com/shubham0x13)** for [ffbeast-wheel-webhid-api](https://github.com/shubham0x13/ffbeast-wheel-webhid-api), which the app used up to version 4 and which documents the protocol.
- **[yaxraj-rajput](https://github.com/yaxraj-rajput)** for the original repository foundation and UI inspirations: [yaxraj-rajput repositories](https://github.com/yaxraj-rajput?tab=repositories).
- **[osnipezzini](https://github.com/osnipezzini)** for the FFBeast UI ecosystem: [FFBeast Project](https://github.com/osnipezzini/FFBeast).

---

<div align="center">
  <i>Created for the FFBeast community with ❤️</i>
</div>
