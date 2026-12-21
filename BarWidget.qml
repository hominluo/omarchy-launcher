import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui

// Bar button: a visible way in for anyone who forgot the shortcut. Left
// click toggles the launcher, right click opens the stock Omarchy menu, and
// the tooltip spells out the configured hotkey. The icon lights up while
// the launcher is open.
BarWidget {
  id: root
  moduleName: "io.github.hominluo.launcher"

  readonly property string pluginId: "io.github.hominluo.launcher"
  // The plugin's own service, reached through the bar host's shell facade.
  readonly property var service: {
    var host = bar && bar.shell ? bar.shell : null
    if (!host || typeof host.serviceFor !== "function") return null
    return host.serviceFor(root.pluginId)
  }
  readonly property string hotkey: service && service.settings && service.settings.hotkey ? String(service.settings.hotkey) : "SUPER + D"
  readonly property bool launcherOpen: service ? service.windowOpen === true : false
  readonly property bool focusActive: service ? service.focusActive === true : false
  readonly property var menubars: service && service.menubars ? service.menubars : []
  readonly property string focusText: service && service.focusActive ? String(service.focusRemaining) : ""

  // Along the bar the parts follow each other: button, focus timer, menu-bar
  // commands. On a left or right bar that direction is down.
  readonly property real focusExtent: !focusLabel.visible ? 0
    : (vertical ? focusLabel.implicitHeight : focusLabel.implicitWidth) + Style.space(4)
  implicitWidth: vertical ? barSize : button.implicitWidth + focusExtent + menubarRow.implicitWidth
  implicitHeight: vertical ? button.implicitHeight + focusExtent + menubarRow.implicitHeight : button.implicitHeight

  WidgetButton {
    id: button
    width: root.vertical ? root.width : implicitWidth
    height: root.vertical ? implicitHeight : root.height
    bar: root.bar
    text: String(root.setting("icon", "󱓞"))
    horizontalMargin: 7.5
    active: root.launcherOpen
    useActiveColor: true
    tooltipText: "Launcher  ·  " + root.hotkey
    onPressed: function(mouseButton) {
      if (!root.bar) return
      if (mouseButton === Qt.RightButton) root.bar.run("omarchy-menu toggle")
      else root.bar.run("omarchy-shell shell toggle " + root.pluginId)
    }
  }

  // One button per active extension menu-bar command; click opens its items.
  Grid {
    id: menubarRow
    x: root.vertical ? 0 : button.width + root.focusExtent
    y: root.vertical ? button.height + root.focusExtent : 0
    columns: root.vertical ? 1 : Math.max(1, root.menubars.length)
    spacing: 0
    Repeater {
      model: root.menubars.length
      delegate: WidgetButton {
        required property int index
        readonly property var mb: root.menubars[index] || ({})
        readonly property var iconSpec: mb.icon ? root.iconSpecOf(mb.icon) : null
        bar: root.bar
        width: root.vertical ? root.width : implicitWidth
        height: root.vertical ? implicitHeight : root.height
        text: (iconSpec && (iconSpec.kind === "glyph" || iconSpec.kind === "emoji" || iconSpec.kind === "raycast-icon") ? (iconSpec.kind === "raycast-icon" ? root.service.raycastGlyph(iconSpec.value) : iconSpec.value) : "󰑣") + (mb.title && !root.vertical ? " " + mb.title : "")
        fontFamily: bar ? bar.fontFamily : Style.font.family
        horizontalMargin: 6
        tooltipText: String(mb.tooltip || mb.title || "")
        dimmed: mb.isLoading === true
        onPressed: function(mouseButton) {
          if (!root.bar) return
          root.bar.run("omarchy-shell shell summon " + root.pluginId + " " + JSON.stringify(JSON.stringify({ menubar: mb.key })))
        }
      }
    }
  }

  function iconSpecOf(icon) {
    if (!icon) return null
    if (typeof icon === "object" && icon.source !== undefined) icon = icon.source
    var s = String(icon)
    if (s.indexOf("icon://") === 0) return { kind: "raycast-icon", value: s.slice(7) }
    if (/^(file|https?|data):/.test(s) || s.charAt(0) === "/") return { kind: "image", value: s }
    var cp = s.codePointAt(0)
    if ((cp >= 0xE000 && cp <= 0xF8FF) || (cp >= 0xF0000 && cp <= 0x10FFFF)) return { kind: "glyph", value: s }
    return { kind: "emoji", value: s }
  }

  Text {
    id: focusLabel
    visible: root.focusActive
    x: root.vertical ? Math.round((root.width - width) / 2) : button.width
    y: root.vertical ? button.height : Math.round((root.height - height) / 2)
    horizontalAlignment: Text.AlignHCenter
    text: root.vertical ? "󰔛\n" + root.focusText.replace(/:/g, "\n") : "󰔛 " + root.focusText
    color: bar ? bar.barForeground : Commons.Color.foreground
    font.family: bar ? bar.fontFamily : Style.font.family
    font.pixelSize: Style.font.bodySmall
    textFormat: Text.PlainText
  }
}
