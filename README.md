# Ginkgo Peak

A tiny, zero-dependency **OpenCode Desktop** plugin that shows DeepSeek API's peak / off-peak pricing window at a glance.

- 🟢 **Green ginkgo leaf + `x0.5`** — off-peak, half price
- 🟡 **Yellow ginkgo leaf + `PEAK`** — peak, full price

Click the pill in the session header for a live countdown to the next rate switch.

![Ginkgo Peak header pill and details card in off-peak and peak states](assets/preview.png)

<sub>Illustration of the header pill and details card in both states.</sub>

## Features

- **Session header pill** — sits beside the *Toggle session context* button; green with `x0.5` off-peak, yellow with `PEAK` during peak hours.
- **Details card** — click the pill for the current UTC time, the countdown to the next switch, the next rate, and a plain-language schedule.
- **Titlebar pill** — a matching green/yellow leaf + rate at the end of the titlebar, in both Top-Tabs and Side-Tabs layouts; click it for a toast with the current status and countdown.
- **Command palette + `/ginkgo`** — run *Ginkgo Peak: peak status* or type `/ginkgo`.
- **Settings status row** — a live pill in **Settings → Extensions → Plugins**.
- **Nothing to configure** — no network requests, no API key, no telemetry, and no host capabilities.

## DeepSeek rate schedule

All windows are **UTC** and half-open (`start <= time < end`):

| Days | Time (UTC) | Rate |
|---|---|---|
| Mon–Fri | 01:00–04:00 and 06:00–10:00 | **Peak** — full price |
| Mon–Fri | 00:00–01:00, 04:00–06:00, 10:00–24:00 | **Off-peak** — `x0.5` |
| Sat–Sun | all day | **Off-peak** — `x0.5` |

Weekends are always off-peak. Chinese public holidays are **not** excluded — the plugin is pure clock math, so it never needs to know the date's holiday status or call a server.

The schedule follows [DeepSeek's API pricing docs](https://api-docs.deepseek.com/quick_start/pricing). If DeepSeek changes its hours, edit `PEAK_WINDOWS` at the top of `init.js`.

## Install

Requires an OpenCode Desktop build with GUI plugin support (plugin contract `1.22`; tested on OpenCode Desktop `2.6.5` on Windows).

### Option A — git clone

macOS / Linux:

```sh
git clone https://github.com/Necronasti/ginkgo-peak ~/.config/opencode/plugins/ginkgo-peak
```

Windows (PowerShell):

```powershell
git clone https://github.com/Necronasti/ginkgo-peak "$HOME\.config\opencode\plugins\ginkgo-peak"
```

### Option B — download the ZIP

Use **Code → Download ZIP** on GitHub and extract it so that `plugin.toml`, `init.js` and the `icons/` folder sit directly inside:

```text
~/.config/opencode/plugins/ginkgo-peak/
├── plugin.toml
├── init.js
└── icons/
    └── ginkgo.svg
```

On Windows that is `C:\Users\<you>\.config\opencode\plugins\ginkgo-peak\`.

### Option C — register a folder in `opencode.jsonc`

Folders directly inside `~/.config/opencode/plugins/` are discovered automatically. If you keep Ginkgo Peak somewhere else, add its folder to the `plugins` array in `~/.config/opencode/opencode.jsonc` instead:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["./plugins/ginkgo-peak"]
}
```

Relative paths resolve from the config file that contains them; absolute paths (for example `"C:/Users/<you>/src/ginkgo-peak"`) work too.

### Enable and trust

1. Reload or restart OpenCode Desktop.
2. Open **Settings → Extensions → Plugins**.
3. Find **Ginkgo Peak** and approve the trust prompt.

Trust is tied to a hash of the plugin's files, so OpenCode may ask you to approve again after an update. The first run also asks once before the plugin is allowed to load.

> Coming from `deepseek-whale`? Disable or remove that plugin so you don't get two chips side by side.

## Usage

| Where | What it does |
|---|---|
| Session header pill | Click to toggle the details card |
| Titlebar pill | Click to show a toast with the current status and countdown |
| Chat: `/ginkgo` | Show the status toast |
| Command palette: *Ginkgo Peak: peak status* | Show the status toast |
| Settings → Extensions → Plugins | Live status pill with countdown |

## How it works

Everything happens locally in the plugin's window half (`init.js`):

- `isPeak()` converts the local clock to UTC and checks it against `PEAK_WINDOWS` for Monday–Friday.
- `nextTransition()` scans the next eight UTC days for the next window boundary, so weekend gaps jump straight to Monday 01:00 UTC.
- A one-second timer rebuilds the snapshot only when its text actually changes, and stops when the plugin is disposed.
- The status text says whether the DeepSeek API is *in* a peak or off-peak window. It is informational only: it doesn't inspect your account, usage, or which model/provider your session is using.

### Privacy

- No network calls, API keys, accounts, or analytics.
- No OpenCode capabilities requested in `plugin.toml`.
- Everything is computed from `Date.now()` and the fixed schedule in `init.js`.

## Customize

- **Hours:** edit `PEAK_WINDOWS` in `init.js` (hours are UTC, 0–24, end exclusive).
- **Colors:** the pill uses OpenCode's semantic tones — `success` (green) off-peak and `warning` (yellow) at peak. The popover icon uses `status-success` / `status-warning`.
- **Icon:** replace `icons/ginkgo.svg` with your own 24×24 `currentColor` SVG and keep the name `ginkgo`.
- **Branding:** update `plugin.toml`, the `Ginkgo Peak` strings, memo keys and `ginkgo-peak-anchor` together if you rename the plugin. (Memo keys and the popover anchor key are internal, but should stay unique.)

## Development

No build step and no dependencies — the plugin is plain CommonJS, and OpenCode Desktop loads it directly.

```sh
node --check init.js
node tests/plugin.test.cjs
```

The test file mocks the plugin host and checks:

- manifest metadata, capability-free configuration, and the `currentColor` icon;
- peak/off-peak decisions at window boundaries (01:00, 04:00, 06:00, 10:00 UTC) and across weekends;
- the header memo only rebuilding when `x0.5` / `PEAK` flips (not every countdown tick);
- the popover anchor surviving `view.Memo`, and the card's surface, border, shadow and width;
- the colored `titlebar.end` pill (green `x0.5` off-peak, yellow `PEAK` at peak) and its memo stability;
- toast, command and settings contributions.

```text
ginkgo-peak/
├── plugin.toml
├── init.js
├── icons/
│   └── ginkgo.svg
├── tests/
│   └── plugin.test.cjs
├── assets/
│   └── preview.png
├── LICENSE
└── README.md
```

OpenCode Desktop reads only the plugin files (`plugin.toml`, `init.js`, `icons/*.svg`); the README, license, tests and preview image are just for the repository.

## Credits

- Inspired by [bmtrnavsky/deepseek-whale](https://github.com/bmtrnavsky/deepseek-whale), an earlier plugin for Hermes Agent Desktop. This is an independent implementation for OpenCode Desktop with its own name, icon and code.
- The ginkgo leaf icon is original to this project.
- Not affiliated with DeepSeek or OpenCode.

## License

[MIT](LICENSE) © Necronasti
