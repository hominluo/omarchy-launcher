// Runs bin/wm.sh against a stand-in hyprctl that records every dispatch and
// rejects the pre-Lua syntax the way Hyprland does: with an error on stdout.
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { spawnSync } = require("node:child_process")

const wm = path.join(__dirname, "..", "bin", "wm.sh")
const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "window-actions.json"), "utf8"))
const W = 'window = "address:0xab"'

const HYPRCTL = `#!/bin/bash
case "$*" in
  "-j activewindow") cat "$FAKE/window.json" ;;
  "-j clients") cat "$FAKE/clients.json" ;;
  "-j monitors") cat "$FAKE/monitors.json" ;;
  "-j getoption general:gaps_out") echo '{"css": "10 10 10 10"}' ;;
  repl*) cat "$FAKE/titlebar" ;;
  "dispatch hl.dsp."*) [[ -f $FAKE/broken ]] && { echo "error: no such thing"; exit 0; }; echo "$2" >>"$FAKE/log"; echo ok ;;
  *) echo "error: unexpected: $*"; exit 7 ;;
esac
`

function setup(over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "launcher wm "))
  const win = { address: "0xab", class: "foot", floating: false, at: [12, 38], size: [600, 400], monitor: 0, tags: ["omarchy-titlebar*"], mapped: true, ...over.window }
  const mon = { id: 0, x: 0, y: 0, width: 1920, height: 1200, scale: 1.25, reserved: [0, 26, 0, 0], transform: 0, focused: true, ...over.monitor }
  const put = (name, text, mode) => fs.writeFileSync(path.join(dir, name), text, { mode })
  put("hyprctl", HYPRCTL, 0o755)
  put("notify-send", '#!/bin/bash\necho "$*" >>"$FAKE/notified"\n', 0o755)
  put("window.json", JSON.stringify(over.window === null ? {} : win))
  put("clients.json", JSON.stringify([win, { address: "0xcd", mapped: true }, { address: "0xef", mapped: false }]))
  put("monitors.json", JSON.stringify([{ ...mon, id: 9, x: 5000, focused: false }, mon]))
  put("titlebar", over.titlebar === undefined ? "0\n" : over.titlebar)
  const read = (name) => { try { return fs.readFileSync(path.join(dir, name), "utf8").trim().split("\n") } catch { return [] } }
  return {
    dir, put, notified: () => read("notified"),
    run(...args) {
      fs.rmSync(path.join(dir, "log"), { force: true })
      const r = spawnSync("bash", [wm, ...args], { encoding: "utf8", env: { ...process.env, PATH: dir + ":" + process.env.PATH, FAKE: dir, XDG_RUNTIME_DIR: dir } })
      return { ...r, log: read("log") }
    }
  }
}

const geometry = (w, h, x, y) => [
  `hl.dsp.window.float({ action = "on", ${W} })`,
  `hl.dsp.window.resize({ x = ${w}, y = ${h}, relative = false, ${W} })`,
  `hl.dsp.window.move({ x = ${x}, y = ${y}, relative = false, ${W} })`]

test("every window action in the catalog runs", () => {
  const actions = catalog.filter((e) => e.action).map((e) => e.action)
  assert.ok(actions.length > 40)
  for (const action of actions.filter((a) => a !== "restore")) {
    const r = setup().run(action)
    assert.equal(r.status, 0, `${action}: ${r.stderr}`)
    assert.ok(r.log.length > 0, `${action} dispatched nothing`)
  }
})

test("a workspace action arrives as one argument", () => {
  assert.deepEqual(setup().run("workspace 3").log, [`hl.dsp.window.move({ workspace = "3", follow = true, ${W} })`])
  assert.deepEqual(setup().run("workspace-silent", "4").log, [`hl.dsp.window.move({ workspace = "4", follow = false, ${W} })`])
})

test("a workspace cannot carry Lua", () => {
  for (const bad of ['3" }) os.exit(', "-1", "name:x", ""]) {
    const r = setup().run("workspace", bad)
    assert.equal(r.status, 1)
    assert.deepEqual(r.log, [])
  }
})

test("placements fill the work area of the window's monitor", () => {
  assert.deepEqual(setup().run("maximize").log, geometry(1516, 914, 10, 36))
  assert.deepEqual(setup().run("right-half").log, geometry(753, 914, 773, 36))
})

test("a monitor on its side has its width and height swapped", () => {
  const monitor = { x: 1536, width: 1920, height: 1080, scale: 1, transform: 1, reserved: [0, 0, 0, 0] }
  assert.deepEqual(setup({ monitor }).run("maximize").log, geometry(1060, 1900, 1546, 10))
})

test("room is made for a titlebar, except where Omarchy draws none", () => {
  const titlebar = "30\x1fomarchy-titlebar\x1f((google-)?[cC]hrom(e|ium)|helium)\n"
  const withBar = geometry(1516, 884, 10, 66), bare = geometry(1516, 914, 10, 36)
  const maximize = (window) => setup({ titlebar, window }).run("maximize").log
  assert.deepEqual(maximize({}), withBar)
  assert.deepEqual(maximize({ class: "google-chrome" }), bare)
  assert.deepEqual(maximize({ class: "chrome-app.example.com__-Default" }), withBar, "a web app has a titlebar")
  assert.deepEqual(maximize({ tags: [] }), bare)
  assert.deepEqual(maximize({ tags: ["omarchy-titlebar*", "pip"] }), bare)
  assert.deepEqual(setup({ titlebar: "unknown request\n" }).run("maximize").log, bare)
})

test("restore puts back what the placement replaced, once", () => {
  const tiled = setup()
  tiled.run("maximize")
  assert.deepEqual(tiled.run("restore").log, [`hl.dsp.window.float({ action = "off", ${W} })`])
  assert.equal(tiled.run("restore").status, 1)
  const floating = setup({ window: { floating: true } })
  floating.run("maximize")
  assert.deepEqual(floating.run("restore").log, geometry(600, 400, 12, 38))
})

test("close others leaves the focused window and unmapped ones", () => {
  assert.deepEqual(setup().run("close-others").log, ['hl.dsp.window.close({ window = "address:0xcd" })'])
})

test("a refused dispatch is an error the user sees", () => {
  const s = setup()
  s.put("broken", "")
  const r = s.run("maximize")
  assert.equal(r.status, 1)
  assert.match(r.stderr, /no such thing/)
  assert.match(s.notified()[0], /Window action failed error: no such thing/)
})

test("without a focused window only the workspace switches run", () => {
  assert.equal(setup({ window: null }).run("switch-next").status, 0)
  const r = setup({ window: null }).run("left-half")
  assert.equal(r.status, 1)
  assert.match(r.stderr, /No focused window/)
})
