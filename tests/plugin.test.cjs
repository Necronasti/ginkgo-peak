// Offline behaviour tests for Ginkgo Peak. Run with: node tests/plugin.test.cjs
// Mocks the small slice of the OpenCode Desktop plugin API the plugin uses.
const fs = require("fs")
const path = require("path")
const root = path.join(__dirname, "..")
const src = fs.readFileSync(path.join(root, "init.js"), "utf8")

const mod = { exports: {} }
const realNow = Date.now
let virtualNow = Date.parse("2026-12-19T12:00:00Z")
Date.now = () => virtualNow
const scheduled = []
const contributions = {}
const toasts = []
const popoverCalls = []
const mkUi = (name) => (...args) => ({ ui: name, args })
const ui = new Proxy({}, { get: (_t, name) => mkUi(name) })
const plugin = { defineWindow: (fn) => ({ setup: fn }) }
const task = {
  delay: (seconds, cb) => {
    const h = { cb, seconds, cancelled: false }
    scheduled.push(h)
    return h
  },
  cancel: (h) => {
    h.cancelled = true
  },
}
const signal = {
  fire: 0,
  Fire() {
    this.fire++
  },
  Version() {
    return this.fire
  },
}
const services = {
  Toast: { Show: (spec) => toasts.push(spec) },
  Popover: { Toggle: (spec) => popoverCalls.push(spec), Open: (spec) => popoverCalls.push(spec), Close: () => {} },
}
const ctx = {
  CreateSignal: () => signal,
  GetService: (name) => services[name],
  AddPopover: (s) => (contributions.popover = s),
  AddSlot: (s) => (contributions[`slot:${s.at}`] = s),
  AddTitlebarItem: (s) => (contributions.titlebar = s),
  AddCommand: (s) => (contributions.command = s),
  AddSetting: (s) => (contributions.setting = s),
  Disposing: { Connect: (cb) => (ctx._dispose = cb) },
}
const fakeRequire = (id) => {
  if (id === "@opencode/plugin") return plugin
  if (id === "@opencode/ui") return ui
  throw new Error("unexpected require " + id)
}
new Function("require", "module", "exports", "task", src)(fakeRequire, mod, {}, task)
mod.exports.setup(ctx)

// Mirrors the real view.Memo: it calls .key(memoKey) on the element the build returns,
// replacing whatever key that root node carried. Children keep their own keys.
const memoCalls = []
const view = {
  Memo: (key, version, build) => {
    memoCalls.push({ key, version })
    const node = build()
    const props = node.args[0]
    return { ...node, args: [{ ...props, key }, ...node.args.slice(1)] }
  },
  Handler: (f) => f,
  dark: true,
  reducedMotion: false,
}

function at(iso) {
  virtualNow = Date.parse(iso)
  scheduled[scheduled.length - 1].cb()
}

function tree(t) {
  if (!t || typeof t !== "object") return t
  return {
    ui: t.ui,
    props: t.args[0],
    args: t.args,
    children: Array.isArray(t.args[1]) ? t.args[1].map(tree) : [],
  }
}

function findPill(t) {
  if (!t || typeof t !== "object") return null
  if (t.ui === "pill") return { ui: t.ui, props: t.args[0], children: [] }
  const kids = Array.isArray(t.args[1]) ? t.args[1] : []
  return kids.map(findPill).find(Boolean) || null
}

let failed = 0
let total = 0
function check(name, cond) {
  total++
  console.log(`${cond ? "PASS" : "FAIL"} ${name}`)
  if (!cond) failed++
}

// --- Plugin metadata and icon ---
const toml = fs.readFileSync(path.join(root, "plugin.toml"), "utf8")
check("manifest declares ginkgo-peak 1.0.1 on contract 1.22", /id = "ginkgo-peak"/.test(toml) && /version = "1\.0\.1"/.test(toml) && /contract = "1\.22"/.test(toml))
check("manifest declares no capabilities", !/capabilities/.test(toml))
const svg = fs.readFileSync(path.join(root, "icons", "ginkgo.svg"), "utf8")
check("ginkgo icon uses currentColor and has no fixed fills", /fill="currentColor"/.test(svg) && !/fill="#|fill="rgb|fill="[a-z]+"/.test(svg.replace(/fill="currentColor"/g, "")))

// --- Header pill + popover (Saturday 12:00 UTC = off-peak) ---
at("2026-12-19T12:00:00Z")
let head = contributions["slot:session.header"].render(view, {})
const headerVersionBefore = memoCalls.find((c) => c.key === "ginkgo-peak-header").version
at("2026-12-19T12:00:01Z") // one second later: only the countdown changed
head = contributions["slot:session.header"].render(view, {})
const headerVersionAfter = memoCalls.filter((c) => c.key === "ginkgo-peak-header").pop().version
let pill = findPill(head)
check("header slot renders a pill", pill && pill.ui === "pill")
check(
  "weekend -> x0.5 with green success tone and ginkgo icon",
  pill.props.text === "x0.5" && pill.props.tone === "success" && pill.props.icon === "ginkgo",
)
check("header memo version ignores countdown ticks", headerVersionBefore === "x0.5" && headerVersionAfter === "x0.5")
check("pill is popover anchor, not the memo root", head.ui !== "pill" && pill.props.key === "ginkgo-peak-anchor")
pill.props.onPress()
check(
  "click toggles details popover anchored at pill",
  popoverCalls.length === 1 &&
    popoverCalls[0].id === "details" &&
    popoverCalls[0].anchorKey === "ginkgo-peak-anchor" &&
    popoverCalls[0].triggerKey === "ginkgo-peak-anchor",
)
let popTree = tree(contributions.popover.render(view, {}))
let pop = JSON.stringify(popTree)
check(
  "popover card has an opaque surface, border, shadow and width",
  popTree.props.fill === "surface-1" &&
    popTree.props.shadow === "floating" &&
    popTree.props.border === "border-weak" &&
    popTree.props.w === 320 &&
    popTree.props.radius === 6,
)
check(
  "off-peak popover uses the ginkgo icon in status-success",
  pop.includes('"ui":"icon"') && pop.includes("ginkgo") && pop.includes("status-success"),
)
check(
  "popover shows off-peak + countdown to Monday peak",
  pop.includes("DeepSeek off-peak") && pop.includes("1d 12h 59m") && pop.includes("Peak · full price"),
)
check("popover has no leftover composer pill", !contributions.pill)
const headerChip = contributions["slot:session.header"]
check("header slot targets session.header", headerChip.at === "session.header")

// --- Peak boundaries ---
at("2026-12-21T01:00:00Z") // Monday 01:00 UTC
pill = findPill(contributions["slot:session.header"].render(view, {}))
check("Monday 01:00 -> PEAK with warning tone", pill.props.text === "PEAK" && pill.props.tone === "warning")
popTree = tree(contributions.popover.render(view, {}))
pop = JSON.stringify(popTree)
check(
  "peak popover uses the ginkgo icon in status-warning",
  pop.includes("ginkgo") && pop.includes("status-warning"),
)
check(
  "peak popover shows peak + countdown to 04:00 off-peak",
  pop.includes("DeepSeek peak hours") && pop.includes("3h 0m") && pop.includes("Off-peak · half price"),
)

at("2026-12-21T03:59:59.999Z")
pill = findPill(contributions["slot:session.header"].render(view, {}))
check("03:59:59.999 still PEAK", pill.props.text === "PEAK")
at("2026-12-21T04:00:00Z")
pill = findPill(contributions["slot:session.header"].render(view, {}))
check(
  "04:00 -> x0.5, next peak 06:00",
  pill.props.text === "x0.5" && JSON.stringify(tree(contributions.popover.render(view, {}))).includes("2h 0m"),
)
at("2026-12-21T05:59:59.999Z")
pill = findPill(contributions["slot:session.header"].render(view, {}))
check("05:59:59.999 still off-peak", pill.props.text === "x0.5")
at("2026-12-21T06:00:00Z")
pill = findPill(contributions["slot:session.header"].render(view, {}))
check("06:00 -> PEAK", pill.props.text === "PEAK")
at("2026-12-21T10:00:00Z")
pill = findPill(contributions["slot:session.header"].render(view, {}))
check(
  "Mon 10:00 -> x0.5, next peak Tuesday 01:00",
  pill.props.text === "x0.5" && JSON.stringify(tree(contributions.popover.render(view, {}))).includes("15h 0m"),
)
at("2026-12-18T10:00:00Z") // Friday after 10:00
pill = findPill(contributions["slot:session.header"].render(view, {}))
check(
  "Fri 10:00 -> off-peak, next peak Monday 01:00 (2d 15h)",
  pill.props.text === "x0.5" && JSON.stringify(tree(contributions.popover.render(view, {}))).includes("2d 15h 0m"),
)

// --- Titlebar slot, command, settings ---
const barSlot = contributions["slot:titlebar.end"]
check(
  "titlebar pill comes from the titlebar.end slot, not the host's blue AddTitlebarItem",
  barSlot && barSlot.at === "titlebar.end" && !contributions.titlebar,
)

// Friday 10:00 UTC = off-peak (state left by the previous check).
let barPill = findPill(barSlot.render(view, {}))
const barVersionBefore = memoCalls.filter((c) => c.key === "ginkgo-peak-titlebar").pop().version
check(
  "off-peak titlebar pill is green x0.5 with the ginkgo icon",
  barPill && barPill.ui === "pill" && barPill.props.text === "x0.5" && barPill.props.tone === "success" && barPill.props.icon === "ginkgo",
)
at("2026-12-18T10:00:01Z") // one second later: only the countdown changed
barSlot.render(view, {})
const barVersionAfter = memoCalls.filter((c) => c.key === "ginkgo-peak-titlebar").pop().version
check("titlebar memo version ignores countdown ticks", barVersionBefore === "x0.5" && barVersionAfter === "x0.5")
barPill.props.onPress()
check(
  "titlebar click shows ginkgo toast",
  toasts.length === 1 && toasts[0].icon === "ginkgo" && /^Ginkgo Peak — /.test(toasts[0].title),
)

// Monday 01:00 UTC = peak: the titlebar pill and setting row switch to warning/yellow.
at("2026-12-21T01:00:00Z")
barPill = findPill(barSlot.render(view, {}))
check(
  "peak titlebar pill is yellow PEAK with the ginkgo icon",
  barPill && barPill.props.text === "PEAK" && barPill.props.tone === "warning" && barPill.props.icon === "ginkgo",
)
const peakSetting = findPill(contributions.setting.render(view))
check(
  "peak setting renders yellow PEAK pill",
  peakSetting !== null && peakSetting.props.icon === "ginkgo" && peakSetting.props.tone === "warning" && peakSetting.props.text.startsWith("PEAK"),
)

// Back to off-peak for the command and settings checks.
at("2026-12-21T04:00:00Z")
contributions.command.run()
check("command shows toast", toasts.length === 2 && toasts[1].variant === "success")
check(
  "command id/title/slash",
  contributions.command.title === "Ginkgo Peak: peak status" && contributions.command.slash.name === "ginkgo",
)
const settingPill = findPill(contributions.setting.render(view))
check(
  "setting renders green ginkgo pill",
  settingPill !== null && settingPill.props.icon === "ginkgo" && settingPill.props.tone === "success",
)
check("setting title carries the brand", contributions.setting.title === "Ginkgo Peak status")

ctx._dispose()
check("dispose cancels timer", scheduled[scheduled.length - 1].cancelled === true)

Date.now = realNow
console.log(failed === 0 ? `ALL ${total} CHECKS PASSED` : `${failed} OF ${total} FAILED`)
process.exit(failed ? 1 : 0)
