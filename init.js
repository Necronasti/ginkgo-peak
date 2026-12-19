// Ginkgo Peak for OpenCode Desktop
// A green ginkgo leaf means DeepSeek's off-peak rate (x0.5); a yellow leaf means PEAK.
// Pure clock math against DeepSeek's fixed UTC peak windows: no network calls, no API
// keys, no host capabilities.

const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")

// Peak windows in UTC as [startHour, endHour), Monday-Friday (half-open).
// Schedule checked against https://api-docs.deepseek.com/quick_start/pricing
// and https://controlsquare.com/tools/deepseek-api-pricing/
const PEAK_WINDOWS = [
  [1, 4],
  [6, 10],
]

const HOUR_MS = 3600000
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

function isWeekday(utcDay) {
  return utcDay >= 1 && utcDay <= 5
}

function isPeak(nowMs) {
  const d = new Date(nowMs)
  if (!isWeekday(d.getUTCDay())) return false
  const msOfDay =
    ((d.getUTCHours() * 60 + d.getUTCMinutes()) * 60 + d.getUTCSeconds()) * 1000 + d.getUTCMilliseconds()
  for (const [start, end] of PEAK_WINDOWS) {
    if (msOfDay >= start * HOUR_MS && msOfDay < end * HOUR_MS) return true
  }
  return false
}

// Next instant the rate flips. Weekend gaps fall through to Monday 01:00 UTC.
function nextTransition(nowMs) {
  const base = new Date(nowMs)
  const year = base.getUTCFullYear()
  const month = base.getUTCMonth()
  const date = base.getUTCDate()
  let best = null
  for (let offset = 0; offset <= 8; offset++) {
    const dayStart = Date.UTC(year, month, date + offset)
    const day = new Date(dayStart).getUTCDay()
    if (!isWeekday(day)) continue
    for (const [start, end] of PEAK_WINDOWS) {
      for (const hour of [start, end]) {
        const at = dayStart + hour * HOUR_MS
        if (at > nowMs && (best === null || at < best.at)) {
          best = { at, toPeak: hour === start }
        }
      }
    }
  }
  return best
}

function formatDuration(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (days > 0) return `${days}d ${hours}h ${minutes}m`
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, "0")}s`
  return `${seconds}s`
}

function formatUtc(d) {
  const hh = String(d.getUTCHours()).padStart(2, "0")
  const mm = String(d.getUTCMinutes()).padStart(2, "0")
  return `${hh}:${mm} UTC`
}

function snapshot(nowMs) {
  const now = new Date(nowMs)
  const peak = isPeak(nowMs)
  const next = nextTransition(nowMs)
  const countdown = formatDuration(next.at - nowMs)
  const nowText = `${formatUtc(now)} · ${DAY_NAMES[now.getUTCDay()]}`
  const label = peak ? "PEAK" : "x0.5"
  const mode = peak ? "Peak · full price" : "Off-peak · half price"
  const target = next.toPeak ? "peak" : "off-peak"
  return {
    peak,
    nextAt: next.at,
    toPeak: next.toPeak,
    countdown,
    nowText,
    label,
    mode,
    target,
    version: `${peak ? "peak" : "off"}|${next.at}|${countdown}|${nowText}`,
  }
}

function statusRow(label, value, weight, tabular) {
  return ui.row({ align: "center", gap: 8 }, [
    ui.text(label, { size: 12, color: "text-weak", w: 78 }),
    ui.text(value, { size: 12, color: "text-base", weight: weight || "regular", tabular: !!tabular }),
  ])
}

module.exports = plugin.defineWindow((ctx) => {
  const changed = ctx.CreateSignal()
  const toast = ctx.GetService("Toast")

  let current = snapshot(Date.now())
  let disposed = false
  let timer = null

  function schedule() {
    timer = task.delay(1, tick)
  }

  function tick() {
    if (disposed) return
    const next = snapshot(Date.now())
    if (next.version !== current.version) {
      current = next
      changed.Fire()
    }
    schedule()
  }

  schedule()
  ctx.Disposing.Connect(() => {
    disposed = true
    if (timer) task.cancel(timer)
  })

  function showStatus() {
    const s = snapshot(Date.now())
    toast.Show({
      title: `Ginkgo Peak — ${s.mode}`,
      description: `Switches to ${s.target} in ${s.countdown} · now ${s.nowText}`,
      icon: "ginkgo",
      variant: s.peak ? "default" : "success",
      duration: 10,
    })
  }

  const popover = ctx.GetService("Popover")

  function toggleDetails() {
    popover.Toggle({
      id: "details",
      anchorKey: "ginkgo-peak-anchor",
      triggerKey: "ginkgo-peak-anchor",
      side: "bottom",
      align: "end",
      gap: 8,
    })
  }

  function detailsNode() {
    const s = current
    const ink = s.peak ? "status-warning" : "status-success"
    // The host places popover content on a bare floating anchor, so the card brings its own
    // surface, border and shadow (same tokens as the app's built-in popover cards).
    return ui.col(
      {
        w: 320,
        gap: 8,
        pad: 12,
        radius: 6,
        fill: "surface-1",
        border: "border-weak",
        shadow: "floating",
      },
      [
        ui.row({ align: "center", gap: 8 }, [
          ui.icon("ginkgo", { size: 24, color: ink }),
          ui.col({ gap: 1, shrink: true }, [
            ui.text(s.peak ? "DeepSeek peak hours" : "DeepSeek off-peak", {
              size: 14,
              weight: "semibold",
              color: "text-strong",
            }),
            ui.text(s.peak ? "Full price right now" : "Half price right now (x0.5)", {
              size: 12,
              color: "text-weak",
            }),
          ]),
        ]),
        ui.divider(),
        ui.col({ gap: 4 }, [
          statusRow("Now", s.nowText),
          statusRow(s.peak ? "Off-peak in" : "Peak in", s.countdown, "medium", true),
          statusRow("Next rate", s.toPeak ? "Peak · full price" : "Off-peak · half price"),
        ]),
        ui.text(
          "Peak: 01:00–04:00 and 06:00–10:00 UTC, Mon–Fri. Weekends are always off-peak. Chinese public holidays are not counted — pure clock math, no network calls or API key.",
          { size: 11, color: "text-weak", wrap: true },
        ),
      ],
    )
  }

  // Details popover opened by clicking the header chip.
  ctx.AddPopover({
    id: "details",
    width: 320,
    render: (view) => view.Memo("ginkgo-peak-details", current.version, detailsNode),
  })

  // Ginkgo chip in the session header, beside the "Toggle session context" button.
  // The pill must sit inside a wrapper, never as the Memo root: view.Memo overwrites its
  // root element's key with the memo key, which would erase the anchor key the details
  // popover hangs from and the popover would silently never appear.
  ctx.AddSlot({
    id: "header-chip",
    at: "session.header",
    render: (view) =>
      view.Memo("ginkgo-peak-header", current.label, () =>
        ui.row({ gap: 0, shrink: true }, [
          ui.pill({
            key: "ginkgo-peak-anchor",
            text: current.label,
            icon: "ginkgo",
            tone: current.peak ? "warning" : "success",
            onPress: toggleDetails,
          }),
        ]),
      ),
  })

  // Matching pill at the end of the titlebar, in both Top-Tabs and Side-Tabs layouts.
  // AddTitlebarItem would give us the host's hardcoded blue-tinted pill with no tone control,
  // so the pill is drawn through the titlebar.end slot instead and can stay green / yellow.
  ctx.AddSlot({
    id: "titlebar-chip",
    at: "titlebar.end",
    render: (view) =>
      view.Memo("ginkgo-peak-titlebar", current.label, () =>
        ui.pill({
          text: current.label,
          icon: "ginkgo",
          tone: current.peak ? "warning" : "success",
          onPress: showStatus,
        }),
      ),
  })

  // Command palette entry + /ginkgo slash command.
  ctx.AddCommand({
    id: "status",
    title: "Ginkgo Peak: peak status",
    description: "Show whether the DeepSeek API is in peak or off-peak pricing and when it switches.",
    keywords: "ginkgo peak deepseek off-peak pricing api discount countdown",
    slash: { name: "ginkgo" },
    run: showStatus,
  })

  // Live status row in Settings › Plugins.
  ctx.AddSetting({
    id: "status",
    title: "Ginkgo Peak status",
    description: "Peak/off-peak pricing follows DeepSeek's fixed UTC windows; no configuration needed.",
    render: (view) =>
      view.Memo("ginkgo-peak-setting", current.version, () =>
        ui.pill({
          text: `${current.label} · ${current.peak ? "switches to off-peak" : "switches to peak"} in ${current.countdown}`,
          icon: "ginkgo",
          tone: current.peak ? "warning" : "success",
        }),
      ),
  })
})
