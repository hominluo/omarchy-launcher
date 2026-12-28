// Hyprland dispatchers as Lua expressions. Omarchy's Hyprland config is Lua,
// and there a dispatch request is evaluated as Lua: "closewindow address:…"
// is a syntax error. Everything put into an expression is checked or quoted
// here, so a caller cannot end one expression and start another.

// Quickshell reports window addresses without the 0x that Hyprland matches on.
function address(value) {
  var hex = String(value === undefined || value === null ? "" : value).toLowerCase().replace(/^0x/, "")
  if (!/^[0-9a-f]{1,16}$/.test(hex)) throw new Error("bad window id")
  return "0x" + hex
}

function target(value) { return "window = \"address:" + address(value) + "\"" }

// Lua reads \ddd as a decimal byte, so control characters stay one token.
function quote(text) {
  return "\"" + String(text).replace(/[\\"]/g, "\\$&").replace(/[\x00-\x1f\x7f]/g, function(c) {
    return "\\" + ("00" + c.charCodeAt(0)).slice(-3)
  }) + "\""
}

function integer(value) {
  var n = Math.round(Number(value))
  if (!isFinite(n)) throw new Error("bad bounds")
  return Math.max(-32768, Math.min(32768, n))
}

// A named workspace has a negative id, which a dispatcher would read as
// "that many workspaces back"; it goes by name.
function workspace(id, name) {
  if (Number(id) > 0) return quote(Math.round(Number(id)))
  return name ? quote("name:" + name) : ""
}

function focusWindow(addr) { return "hl.dsp.focus({ " + target(addr) + " })" }
function closeWindow(addr) { return "hl.dsp.window.close({ " + target(addr) + " })" }
function toggleFloating(addr) { return "hl.dsp.window.float({ action = \"toggle\", " + target(addr) + " })" }
function moveToWorkspace(addr, ws) { return "hl.dsp.window.move({ workspace = " + ws + ", " + target(addr) + " })" }
function resizeWindow(addr, w, h) { return "hl.dsp.window.resize({ x = " + integer(w) + ", y = " + integer(h) + ", relative = false, " + target(addr) + " })" }
function moveWindow(addr, x, y) { return "hl.dsp.window.move({ x = " + integer(x) + ", y = " + integer(y) + ", relative = false, " + target(addr) + " })" }

// hyprctl arguments that run the expressions in order, in one request. The
// batch is split at every ";", so only expressions without free text go here.
function batchArgs(expressions) {
  return ["hyprctl", "--batch", expressions.map(function(e) { return "dispatch " + e }).join(" ; ")]
}

if (typeof module !== "undefined") {
  module.exports = { address: address, quote: quote, integer: integer, workspace: workspace, focusWindow: focusWindow, closeWindow: closeWindow, toggleFloating: toggleFloating, moveToWorkspace: moveToWorkspace, resizeWindow: resizeWindow, moveWindow: moveWindow, batchArgs: batchArgs }
}
