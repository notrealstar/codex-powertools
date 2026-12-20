<div align="center">

# Codex Powertools RU

**Multi-account manager, local usage & quota dashboard, burn-curve analytics, No-TUN proxy, and visual effects for Codex Desktop**

[![Version](https://img.shields.io/badge/version-0.18.0-2563EB)](package.json) [![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-43853D)](package.json) [![Zero Dependencies](https://img.shields.io/badge/dependencies-0-16A34A)](package.json) [![Windows & macOS](https://img.shields.io/badge/platform-Windows%20%7C%20macOS-555555)](#quick-start) [![MIT License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Русский](README.md) | **English**

</div>

---

An extended fork of [gaoyang/codex-powertools](https://github.com/gaoyang/codex-powertools) with full Russian localization and power-user features inspired by [Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools).  
Built strictly with the **Node.js standard library (zero npm dependencies)**, attached locally to **Codex Desktop** over loopback CDP (`127.0.0.1`), with no external telemetry.

## Highlights

### Single-Instance Multi-Account Manager
- **One-click switching inside one normal Codex window**: operates on a single standard `ChatGPT.exe` / Codex Desktop instance — no `--user-data-dir`, no duplicate profiles, and shared local projects & thread history.
- **Non-disruptive browser OAuth & background quota refresh**: adding accounts, re-authenticating, and refreshing inactive account quotas run via an isolated `codex app-server` without interrupting your open Codex window.
- **Full account controls**: live 5-hour & 7-day quota bars, sidebar quick-switch popover, search, plan filters, email masking, disable/exclude toggle, and smart auto-switch on quota exhaustion.
- **Token rotation safety**: atomic `~/.codex/auth.json` writes, encrypted `auth.json.bak` backup, and `lastRefresh` downgrade protection.

### OS-Level Credential Encryption
- Saved account slots (`~/.codex/powertools/accounts/slots/*.json`) and `auth.json.bak` are stored inside a `codex-powertools-protected-v1` envelope:
  - **Windows**: DPAPI (`ProtectedData`, `CurrentUser` scope) with per-slot entropy.
  - **macOS**: Keychain (`codex-powertools-account`).
- Existing plaintext slots are migrated automatically on startup, with a live `🔒 DPAPI (N/N)` / `🔒 Keychain (N/N)` status badge in the Accounts header.

### Account Notes & Subscription Expiry Dates
- Store an **alias**, free-form **note**, and **subscription expiry date** (with a one-click `+30d` shortcut) for every account.
- Displays remaining-day badges and expiry warnings (`≤ 7d` / `Expired`) in both the hero card and account list, and supports searching by alias, email, or note.

### 7-Day Quota Pace Line & Burn Curves
- **Weekly pace marker**: vertical ideal 7-day pace tick on weekly quota bars across the **Accounts**, **Overview**, and **Quota** tabs, showing pace status (ahead / on pace / behind), daily budget, and projected runway.
- **SVG Burn Curves**: expandable `5h` and `7d` quota burn charts rendered with smooth monotonic cubic-Bezier curves and a dashed ideal 7-day pace guide.

### Built-In No-TUN Proxy (HTTP / HTTPS / SOCKS5)
- Works without a system TUN/VPN driver: passes `--proxy-server` and `--proxy-bypass-list` to Codex Desktop and forwards proxy env vars to background `codex app-server` processes (quota refresh and OAuth login).
- **Local proxy auto-detection**: scans Windows Registry (`Internet Settings`), macOS `scutil`, environment variables, and common local ports (Clash, v2rayN, Nekoray, sing-box, etc.) with `SOCKS5` / `HTTP` detection.
- **Live connectivity probe**: runs a real HTTP CONNECT / SOCKS5 + TLS handshake to `chatgpt.com:443` and reports latency.
- **Automatic loopback bypass**: always preserves `localhost,127.0.0.1,::1` so local CDP and OAuth loopback callbacks keep working.
- **Apply & Restart Codex**: gracefully relaunches the single Codex Desktop window with the updated proxy settings from **Settings → Proxy (No-TUN)**.

### Trilingual Interface (RU / EN / ZH-CN)
- Full Russian, English, and Simplified Chinese UI across Overview, Quota, Request Log, Accounts, Proxy, Settings, Updates, and thread search. Automatically follows Codex language or switches instantly in **Settings → Interface language**.

### Core Codex Powertools Features
- **Usage Dashboard**: local token usage, input cache hit rate, activity heatmap, model & project breakdowns, 31-day request history, and optional auto-start for the next 5-hour quota window.
- **Active Threads Group**: unified sidebar shortcuts for working, unread, and approval-waiting threads.
- **Antigravity Cross-References**: `@agy-` mentions inside Codex and `@codex-` mentions inside Antigravity.
- **Visual Effects**: Composer & Sidebar Beam, **Pixel Tide**, **Terminal Buddy**, and model picker **Power Slider** particles.

---

## Preview

### Overview Dashboard

![Overview Dashboard](docs/assets/overview.png)

### Composer Effects

| Beam | Pixel Tide |
| :---: | :---: |
| <img src="docs/assets/textbox.gif" alt="Composer beam" width="400" /> | <img src="docs/assets/pixel-tide.gif" alt="Pixel Tide" width="400" /> |

### Model Picker Power Slider

<p align="center">
  <img src="docs/assets/slider.gif" alt="Model Picker Power Slider" width="560" />
</p>

### Settings & Sidebar Entry

| Settings Panel | Sidebar Entry |
| :---: | :---: |
| <img src="docs/assets/settings.png" alt="Settings Panel" width="460" /> | <img src="docs/assets/entry.png" alt="Sidebar Entry" width="240" /> |

---

## Quick Start

- **Requirements**: Git and **Node.js 22+** (**22.15+** or **24+** recommended for `.jsonl.zst` compressed history).
- **Platform Support**:
  - **Windows**: user-level `HKCU\...\Run` autostart + hidden supervisor, no admin rights needed; auto-detects MSIX (`OpenAI.Codex` / `OpenAI.ChatGPT`) and standard `.exe` installs.
  - **macOS**: user-level `LaunchAgent`, no admin rights needed.

### Option 1: Manual Terminal Setup (Windows / macOS)

No `npm install` is required (zero dependencies):

```sh
git clone https://github.com/notrealstar/codex-powertools.git codex-powertools-ru
cd codex-powertools-ru
npm run setup
npm run status
```

Runtime files are installed to:
- **Windows**: `%LOCALAPPDATA%\Codex Powertools\`
- **macOS**: `~/Library/Application Support/Codex Powertools/`

After setup, open Codex normally from the Start Menu, Taskbar, Spotlight, or Dock — the background daemon automatically attaches Powertools over a random local loopback CDP port.  
If Codex is already running during setup, quit and reopen it once, or run:

```sh
npm run setup -- --relaunch
```

Common options (`npm run setup -- ...`):
- `--app <path-or-package>` — specify `.exe`, `.app`, or Windows MSIX (`msix:<PackageFamilyName>`).
- `--port <port>` — pin the CDP port (default `0`, random free loopback port).
- `--home <dir>` — override the Codex home directory (defaults to `CODEX_HOME` or `~/.codex`).
- `--relaunch` — immediately restart a running Codex instance and attach CDP.

### Option 2: Let Your AI Agent Install It

```text
Please install Codex Powertools RU from:
https://github.com/notrealstar/codex-powertools

Steps:
1. Read README.en.md and docs/INSTALL_AGENT.md.
2. Clone the repository into a permanent directory (not temp) from the main branch.
3. Verify Node.js >= 22 and run `npm run setup` (no `npm install` needed).
4. Do not modify or delete my existing Codex sessions/config, and do not force-close Codex without asking.
5. Verify with `npm run status` and tell me if Codex needs a restart.
```

### Updating & Uninstalling

To update this fork while keeping Russian localization, multi-account switching, and No-TUN proxy:

```sh
cd codex-powertools-ru
git pull --ff-only
npm run setup
npm run status
```

> [!NOTE]
> The built-in update checker points to upstream `gaoyang/codex-powertools` releases. Update this fork via `git pull --ff-only && npm run setup`.

Status & uninstall (note `npm run uninstall`, not `npm uninstall`):

```sh
npm run status     # inspect background daemon, Codex process, and CDP port
npm run uninstall  # stop and remove autostart and background daemon
```

---

## Data Storage & Security

- **Usage logs**: scanned locally in read-only mode from `~/.codex/sessions`, `archived_sessions`, and `session_index.jsonl`.
- **Account vault**: `~/.codex/powertools/accounts/`:
  - `index.json` — metadata (aliases, notes, expiry dates, quota cache, auto-switch settings);
  - `slots/<id>.json` and `auth.json.bak` — OAuth credentials encrypted via Windows DPAPI (`CurrentUser`) or macOS Keychain;
  - `quota-history.json` — local burn-curve history samples.
- **Proxy config**: `~/.codex/powertools/proxy.json` (credentials are masked in UI displays).
- **Local chat context note**: project directories and local history remain intact across switches, so continuing an existing local thread sends its context under the newly selected account. Cloud chats and account-specific permissions stay with their original account.

---

## Development & Testing

```sh
npm test                               # run unit tests (node --test)
npm run desktop                        # attach with hot reload
npm run desktop:preview -- --offline   # standalone offline preview (macOS)
```

---

## Disclaimer

This project is an unofficial third-party community tool and is not affiliated with or endorsed by OpenAI. It is intended solely for managing your own accounts and viewing local usage analytics. The software is provided "AS IS" without warranty of any kind; use it at your own risk and in compliance with OpenAI’s Terms of Use.

## Credits & License

- Forked from [gaoyang/codex-powertools](https://github.com/gaoyang/codex-powertools).
- Multi-account management, OS credential encryption, quota burn curves, and No-TUN proxy inspired by [Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools).
- Pixel Tide — [Jakub Antalík on X](https://x.com/Jakubantalik/status/2123457524070273426).

Open-sourced under the [MIT License](LICENSE).
