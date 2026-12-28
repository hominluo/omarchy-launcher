const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const Hypr = require("../lib/Hypr.js")

const root = path.join(__dirname, "..")

test("window addresses get their 0x and nothing else gets through", () => {
  assert.equal(Hypr.address("55B6ebc7fde0"), "0x55b6ebc7fde0")
  assert.equal(Hypr.address("0x55b6ebc7fde0"), "0x55b6ebc7fde0")
  for (const bad of ["", null, undefined, "0x", "xyz", '1" })', "1".repeat(17)])
    assert.throws(() => Hypr.closeWindow(bad), /bad window id/)
})

test("dispatchers are Lua expressions", () => {
  assert.equal(Hypr.focusWindow("ab"), 'hl.dsp.focus({ window = "address:0xab" })')
  assert.equal(Hypr.closeWindow("ab"), 'hl.dsp.window.close({ window = "address:0xab" })')
  assert.equal(Hypr.toggleFloating("ab"), 'hl.dsp.window.float({ action = "toggle", window = "address:0xab" })')
  assert.equal(Hypr.moveToWorkspace("ab", Hypr.workspace(3, "3")), 'hl.dsp.window.move({ workspace = "3", window = "address:0xab" })')
})

test("a named workspace goes by name, quoted for Lua", () => {
  assert.equal(Hypr.workspace(-1337, "mail"), '"name:mail"')
  assert.equal(Hypr.workspace(-1337, 'a"b\\c\nd'), '"name:a\\"b\\\\c\\010d"')
  assert.equal(Hypr.workspace(-1337, ""), "")
})

test("bounds are rounded, clamped integers, sent in one ordered request", () => {
  assert.deepEqual(Hypr.batchArgs([Hypr.resizeWindow("ab", 640.4, 1e9), Hypr.moveWindow("ab", -5, 7)]), ["hyprctl", "--batch",
    'dispatch hl.dsp.window.resize({ x = 640, y = 32768, relative = false, window = "address:0xab" }) ; ' +
    'dispatch hl.dsp.window.move({ x = -5, y = 7, relative = false, window = "address:0xab" })'])
  for (const bad of [NaN, Infinity, "1; dispatch exit", undefined]) assert.throws(() => Hypr.moveWindow("ab", bad, 0), /bad bounds/)
})

test("no old-style dispatcher is left in the plugin", () => {
  const files = ["Service.qml", "Launcher.qml", "BarWidget.qml", "setup.sh"]
  for (const dir of ["bin", "builtins", "data", "ext", "lib", "ui"])
    for (const f of fs.readdirSync(path.join(root, dir), { recursive: true })) files.push(path.join(dir, f))
  const old = /\b(closewindow|killactive|togglefloating|setfloating|settiled|focuswindow|focusmonitor|movetoworkspace\w*|movewindow(pixel)?|resizewindowpixel|resizeactive|moveactive)\b|hyprctl dispatch (?!'?hl\.|"\$1")[a-z]/
  for (const f of files) {
    if (!/\.(qml|js|json|sh|py)$|launcher$/.test(f) || !fs.statSync(path.join(root, f)).isFile()) continue
    fs.readFileSync(path.join(root, f), "utf8").split("\n").forEach((line, i) => {
      if (/^\s*(\/\/|#)/.test(line)) return
      assert.doesNotMatch(line, old, `${f}:${i + 1}`)
    })
  }
})
