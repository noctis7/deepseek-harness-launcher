# DSH-Launcher

[English](./README.md) · [简体中文](./README.zh-CN.md)

A **double-click desktop launcher** for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH).
Launch it, and it starts `dsh web`, waits for the server to be ready, opens your browser, and sits in the
system tray. Close the window and it hides to the tray; quit and it stops DSH and cleans up the whole
process tree — no orphan processes left behind.

---

## Download

Click a link below to download directly (also listed on the
[Releases](https://github.com/noctis7/deepseek-harness-launcher/releases/tag/v0.0.1) page):

| Asset | Description |
|-------|-------------|
| [Download `DSH-Launcher-0.0.1-setup.exe`](https://github.com/noctis7/deepseek-harness-launcher/releases/download/v0.0.1/DSH-Launcher-0.0.1-setup.exe) | NSIS installer — choose the install path, adds Start Menu / desktop shortcuts |
| [Download `DSH-Launcher-0.0.1.zip`](https://github.com/noctis7/deepseek-harness-launcher/releases/download/v0.0.1/DSH-Launcher-0.0.1.zip) | The unpacked app folder, zipped (for manual deployment) |

Pick the portable `.zip` for a quick start, or `-setup.exe` if you want a proper installation.

> The launcher itself is bundled, but the DeepSeek Harness it starts still needs Node.js —
> see [Requirements](#requirements).

---

## What it does

- **Start** — spawns DSH (`dsh web`) and streams its logs into the UI.
- **Auto-open** — probes `http://127.0.0.1:3080` until ready, then opens your default browser.
- **Tray** — minimize/close to the system tray; Start / Stop / Open Web / Quit from the tray menu.
- **Clean shutdown** — on quit it stops DSH and kills the full process tree (`taskkill /T /F` on Windows,
  process-group kill on POSIX), so no child processes survive.
- **Single instance** — a second launch just focuses the existing window instead of starting another DSH.
- **First-run wizard** — pick language, launch mode, DSH location and port, with environment detection.
- **Settings** — language, launch mode, port, auto-start, close behavior, on-close behavior, desktop shortcut, reset.
- **UI language** — English and Simplified Chinese, switchable in the wizard and Settings.

## Requirements

- **Node.js** — `^22.19.0 || >=24.0.0` (the same requirement as DeepSeek Harness).
- **pnpm** — `11.x` recommended (used for source mode / building).
- **DeepSeek Harness** — either a local checkout (source mode) or the published npm package
  (`@deepseek-ai/dsh`, used via `npx` in npm mode). See the
  [official repository](https://github.com/deepseek-ai/deepseek-harness).

## DeepSeek Harness compatibility

DSH-Launcher drives the `dsh web` command and probes its HTTP port, so it stays compatible with the
current DeepSeek Harness release. It is developed and tested against:

| | |
|---|---|
| DeepSeek Harness | `0.1.0-rc.5` |
| Official repository | https://github.com/deepseek-ai/deepseek-harness |
| Start command | `npx @deepseek-ai/dsh web` (npm) or `pnpm dsh web` (source) |
| Default web URL | `http://127.0.0.1:3080` |

## Quick start

> On a machine with network access, run `pnpm install` first to fetch Electron / Vue / electron-vite.

```bash
pnpm install        # install dependencies
pnpm dev            # development mode (renderer HMR + main-process hot restart)
pnpm build          # compile to out/
pnpm build:win      # compile + electron-builder → portable single-file .exe in release/
pnpm typecheck      # tsc (main/preload) + vue-tsc (renderer)
```

On first launch you'll go through the **setup wizard**: choose the UI language, pick a launch mode
(`source` = a local DSH checkout, `npm` = the published package via `npx`, `custom` = your own command),
point it at your DSH directory, and choose a port. The wizard can also run an **environment check**
(Node.js / pnpm / npx / DSH directory).

### Launch modes

| Mode | What it runs | When to use |
|------|--------------|-------------|
| `source` | `node apps/cli/lib/bin.js web` inside a DSH checkout | You cloned `deepseek-harness` and build it yourself |
| `npm` | `npx @deepseek-ai/dsh web` | You want the published package, fetched on demand |
| `custom` | any command you type | Advanced / non-standard setups |

## Usage

- **Home** — shows the current state and target URL, Start / Stop buttons, and a live log panel.
- **Settings** — language, launch mode, port, auto-start on launch, close behavior
  (`tray` = hide to tray, `exit` = quit), on-close behavior (`stop` = stop DSH when exiting,
  `detach` = leave DSH running), create a desktop shortcut, and reset to factory defaults.
- **Tray** — click the tray icon to show the window; right-click for Start / Stop / Open Web / Quit.

## Configuration

Configuration is persisted per user in `config.json`:

- Windows: `%APPDATA%\DSH-Launcher\config.json`
- macOS / Linux: `~/.config/dsh-launcher/config.json`

Set the environment variable `DSH_LAUNCHER_CONFIG` to a file path to override the config location
(used by the headless smoke test). The launcher always appends `--host <host> --port <port>` to the
DSH command so the readiness probe and the server agree on the address.

Key fields (see `src/shared/types/config.ts`): `launchMode`, `dshPath`, `command`, `cwd`, `host`,
`port`, `url`, `autoOpen`, `readyTimeoutMs`, `shutdownTimeoutMs`, `onClose`, `env`,
`autoStartOnLaunch`, `closeBehavior`, `language`.

## Project structure

```
src/
├── main/                 # Electron main process
│   ├── index.ts          #   window / tray / close behavior / IPC / lifecycle wiring
│   ├── cli.ts            #   headless CLI entry (reuses the backend, for smoke tests)
│   └── service/          #   lifecycle backend (GUI-independent, zero runtime deps)
│       ├── config.ts     #     config load/validate/merge defaults
│       ├── lifecycle.ts  #     state machine: start()/stop()
│       ├── processDriver.ts / probe.ts / killTree.ts / …
│       └── …
├── preload/              # contextBridge → window.api
├── renderer/             # Vue 3 UI (App.vue + Wizard / Home / Settings views)
└── shared/               # types + i18n shared by main and renderer
```

The lifecycle backend (`src/main/service/`) is pure TypeScript with no Electron/Vue imports, so it can
also be driven by the headless CLI for smoke testing.

## Development

```bash
pnpm typecheck      # type-check main/preload (tsc) + renderer (vue-tsc)
pnpm cli            # headless CLI (reuses the backend, for smoke tests)
```

Headless smoke test (starts DSH on port 3090, no browser, auto-quits after 4s):

```bash
DSH_LAUNCHER_CONFIG=./smoke.config.json DSH_LAUNCHER_AUTO_QUIT_MS=4000 pnpm cli
```

Design and architecture notes live in [`docs/`](./docs).

## License

This project is licensed under the [MIT License](./LICENSE).

The launcher itself is independent of [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness),
whose own code and assets remain under their respective license.
