<div align="center">
  <img src="./src-tauri/icons/app-icon.svg" alt="VisionHealth Logo" width="88" height="88" />

  <h1>VisionHealth (舒目)</h1>

  <p><strong>Gentle desk-side eye-strain relief & break-reminder desktop/web app for heavy screen workers</strong></p>

  <p>
    <a href="./README.md">简体中文</a> ·
    <a href="./README.en.md"><strong>English</strong></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/version-0.2.0-1F5C4E?style=flat-square" alt="Version 0.2.0" />
    <img src="https://img.shields.io/badge/license-MIT-2E7D6B?style=flat-square" alt="License MIT" />
    <img src="https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&logo=tauri&logoColor=white" alt="Tauri 2" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=1F2E28" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Web-4E6159?style=flat-square" alt="Platform Windows | macOS | Web" />
  </p>
</div>

---

## Why VisionHealth?

Most eye-care tools fall into two frustrating extremes: either a passive notification you dismiss immediately, or an aggressive **full-screen lock** that hijacks your workflow during coding, writing, or meetings.

**VisionHealth** is built around three principles: **scientifically honest eye-strain relief**, **gentle non-intrusive reminders**, and **100% local privacy**:

- **Six structured visual relief exercises**: Covering tear-film restoration (complete blinking), extraocular muscle mobility (smooth pursuit & saccades), ciliary muscle relaxation (near-far dual-focus), binocular vergence flexibility (advanced stereogram), and dark closed-eye rest.
- **Gentle reminders, never forced lock-screens**: On desktop, a lightweight frameless transparent floating card appears when a break is due **without waking the main window**. Start immediately, snooze 5 minutes, or skip—plus automatic fullscreen/presentation DND deferral and idle-away auto-reset.
- **Ophthalmic-friendly palette & pure synthesized audio**: Low-glare warm ivory (`#F4F2EB`) for daytime, warm charcoal (`#242725`) for night, and cinema-dimmed (`#161816`) for closed-eye rest—strictly avoiding harsh `#FFFFFF` glare and `#000000` astigmatism halation. Warm 260–520 Hz Web Audio chimes and optional voice prompts let you look away or close your eyes without staring at the screen.
- **100% local-first & private**: Zero backend, zero accounts, zero telemetry. All plans, preferences, and effectiveness statistics live strictly in local storage.

---

## Key Features

- **Six Visual Exercises with Unified Center-Dot Lifecycle**: Every module anchors precisely at `(50vw, 50vh)` with smooth morphing transitions (configurable 1–10 s, default 5 s) and static SVG + GPU `translate3d` targets for silky 2K/4K rendering.
- **Multi-Plan Orchestration (`PlanStudio`)**: Ships with 3 science-grounded default plans (`Micro Break` / `Office Relax` / `Full Recovery`). Create, duplicate, rename, set custom minute/hour intervals, repeat exercises, reorder via pointer drag-and-drop, and tune individual step durations.
- **Immersive Fullscreen Training Stage**: Auto-hiding translucent HUD (fades after 2.5 s of cursor inactivity), smooth cinema-dimming veil when transitioning to closed-eye rest, and instant pause/skip/`ESC` exit.
- **Native Desktop Integration (Tauri 2)**: System tray / macOS menu bar template icon, close-to-tray, Dock reopen support, autostart on login, single-instance protection, standalone floating reminder window, global keyboard/mouse idle auto-reset (Win32 `GetLastInputInfo` & macOS CoreGraphics), and fullscreen/presentation auto-DND (Win32 `SHQueryUserNotificationState` & macOS CoreGraphics).
- **Local Effectiveness Tracking**: Optional 1-second post-session feedback (`Helpful / Neutral / None / Skip`) builds daily totals and per-exercise effectiveness rankings to show which exercises actually relieve your eye fatigue.
- **Dual-Mode Architecture**: A single `PlatformAdapter` seamlessly runs both as a zero-install Web SPA and as a native Tauri 2 desktop app with 100% shared UI and exercise modules.

---

## Six Visual Relief Exercises

| Exercise | Default Duration | Cadence & Visuals | Primary Physiological Target |
| --- | --- | --- | --- |
| **Deep Complete Blink** (`blink`) | 40 s (15–120 s) | 10 s calm 3-beat cycle (close 3 s → gentle squeeze 2.5 s → slow open 4.5 s) | Express meibomian lipids & stabilize tear film against dry eye |
| **Smooth Pursuit** (`pursuit`) | 60 s (20–120 s) | Constant-speed horizontal `∞`, soft ellipse, or cross sweep adapted to ultrawide displays | Loosen stiff extraocular muscles from prolonged center fixation |
| **4-Way / Diagonal Saccades** (`saccade`) | 40 s (15–90 s) | 8 perimeter anchors alternating every 2.0 s with a subtle glide cue | Restore gaze agility & break tunnel-vision fixation |
| **Desk Dual-Focus** (`dual-focus`) | 60 s (20–180 s) | 15 s cycle (5 s screen center ↔ 10 s look 3–6 m away) guided by distinct audio cues | Trigger ciliary accommodation relaxation right at your desk |
| **Stereogram / Two-Dot Fusion** (`stereogram`) | 60 s (20–120 s) | Parallel-eye two-dot trainer (100–480 px remembered spacing) + low-glare SIRDS | Advanced auxiliary exercise for binocular vergence relaxation |
| **Closed-Eye Dark Rest** (`closed-rest`) | 50 s (15–180 s) | Smoothly dims to `#161816` with 4-6 resonance breathing (4 s inhale / 6 s exhale) & audio beats | Cut visual light & accommodation load completely—100% eyes closed |

---

## Medical Boundaries & Safety Notice

> **Scientific Honesty**: VisionHealth makes **no** medical claims to cure myopia or eliminate astigmatism.
>
> - **What it helps**: Relieving desk-work eye-strain symptoms (dryness, extraocular muscle stiffness, near-work fatigue) and building consistent micro-break habits.
> - **Ciliary relaxation requires looking away**: On-screen animation alone cannot fully relax the ciliary muscle; that is why **looking into the distance (`dual-focus`)** and **closing your eyes (`closed-rest`)** are core parts of the workflow.
> - **Not a medical treatment**: This tool cannot cure or reverse structural astigmatism, true myopia, or ocular disease, and does not replace professional optometric/ophthalmic care.
> - **Advanced exercise safety**: Stop immediately and switch to Closed-Eye Rest if you experience dizziness, eye ache, or persistent double vision during Stereogram or Saccade sessions.

---

## Platform Support

| Platform | Runtime | Native Notifications | Tray & Autostart | Floating Reminder Window | Idle Auto-Reset & Fullscreen DND |
| --- | --- | :---: | :---: | :---: | :---: |
| **Windows 10 / 11 (x64)** | Tauri 2 Desktop (NSIS Installer) | ✅ | ✅ | ✅ | ✅ (Win32 API) |
| **macOS 10.15+ (Apple Silicon / Intel)** | Tauri 2 Desktop (DMG Installer) | ✅ | ✅ (Template Icon + Dock Reopen) | ✅ | ✅ (CoreGraphics API) |
| **Modern Browsers** | Web SPA | ✅ | Graceful fallback | In-page modal | Manual DND |
| **Linux** | Tauri 2 Source Build | ✅ | ✅ (local build) | ✅ | Contributions welcome |

---

## Quick Start

### Option 1: Download Desktop Installer (Windows / macOS)

Download the latest installer from [GitHub Releases](https://github.com/andpan/VisionHealth/releases) (displays as **舒目** on Chinese OS locales and **VisionHealth** on all other locales):

- **Windows 10 / 11 (x64)**: `VisionHealth_x.y.z_x64-setup.exe` (per-user NSIS installer, no administrator privileges required).
- **macOS Apple Silicon (M1–M4)**: `VisionHealth_x.y.z_aarch64.dmg` — drag into `Applications`.
- **macOS Intel (x64)**: `VisionHealth_x.y.z_x64.dmg` — drag into `Applications`.

> **macOS First-Launch Note (Unsigned Open-Source Build)**: Because this community open-source build is not notarized with a paid Apple Developer certificate, macOS Gatekeeper may warn on first launch. After dragging the app into `Applications`, run once in Terminal:
> ```bash
> xattr -cr /Applications/VisionHealth.app
> ```

### Option 2: Run & Build from Source

#### Prerequisites

- **Node.js** `>= 20.0.0` (Node 22 LTS recommended)
- **pnpm** `>= 9.0.0`
- **Rust** stable toolchain (required only for Tauri desktop builds; on Windows, Edge WebView2 Runtime and Visual Studio C++ Build Tools are also required)

#### Commands

```bash
# Clone the repository
git clone https://github.com/andpan/VisionHealth.git
cd VisionHealth

# Install dependencies
pnpm install

# Run Web SPA locally (http://localhost:5173)
pnpm run dev

# Run Tauri 2 desktop app in dev mode
pnpm run tauri:dev

# Build production Web assets (dist/)
pnpm run build

# Build desktop installer (Windows NSIS / macOS DMG)
pnpm run tauri:build

# Run full verification suite (TypeScript + rustfmt + clippy + cargo test)
pnpm run check
```

---

## Architecture & Documentation

- **Frontend**: React 19, TypeScript 5, Vite 6, `lucide-react`, native CSS custom properties
- **Desktop Shell**: Tauri 2 (Rust 2021), `tauri-plugin-notification`, `tauri-plugin-autostart`, `tauri-plugin-single-instance`, `windows-sys`
- **Detailed Design Doc**: See [doc/design.md](./doc/design.md) (Chinese) for full UX specifications, color tokens, state flows, and IPC contracts.

---

## Contributing & License

- Contributions are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a pull request.
- Security and local-first privacy details are documented in [SECURITY.md](./SECURITY.md).
- Release history is maintained in [CHANGELOG.md](./CHANGELOG.md).
- Licensed under the [MIT License](./LICENSE).
