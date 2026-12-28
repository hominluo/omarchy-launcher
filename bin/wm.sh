#!/bin/bash
# wm.sh <action> [arg]
# Window-management actions on the focused Hyprland window. Placement actions
# float the window and size it against the focused monitor's work area (the
# area left after the bar and other reserved layers), inset by the outer gap
# so a placed window sits where a tiled one would.
#
# Omarchy's Hyprland config is Lua, so `hyprctl dispatch` evaluates its
# argument as Lua: the old "dispatch setfloating" strings are syntax errors.
set -euo pipefail

action="${1:-}"
arg="${2:-}"
# The catalog passes "workspace 3" as one argument.
if [[ -z $arg && $action == *" "* ]]; then
  arg="${action#* }"
  action="${action%% *}"
fi
[[ -n $action ]] || { echo "usage: wm.sh <action> [arg]" >&2; exit 1; }

# The launcher runs this detached, where nobody reads stderr: say it on screen.
fail() {
  echo "wm.sh: $1" >&2
  [[ -t 2 ]] || notify-send -a Launcher -- "Window action failed" "${1:0:300}" 2>/dev/null || true
  exit 1
}

# Runs one Lua dispatcher. hyprctl prints "ok" when it worked and the error
# when it did not, and its exit status does not always tell the two apart.
dsp() {
  local out
  out=$(hyprctl dispatch "$1" 2>&1) || true
  [[ $out == "ok" ]] || fail "${out:-hyprctl gave no answer}"
}

# Everything that ends up inside a Lua expression passes one of these first.
addr_ok() { [[ $1 =~ ^0x[0-9a-f]{1,16}$ ]]; }
int_ok() { [[ $1 =~ ^-?[0-9]{1,6}$ ]]; }
ws_ok() { [[ $1 =~ ^([0-9]{1,4}|[mr][+-][0-9]{1,2}|special:[A-Za-z0-9_-]{1,32})$ ]]; }

# Every step names the window that had focus when the action started, so a
# focus change halfway cannot redirect the rest of it to another window.
win=$(hyprctl -j activewindow 2>/dev/null) || win="{}"
target=$(jq -r '.address // empty' <<<"$win" 2>/dev/null) || target=""
addr_ok "$target" || target=""
sel="window = \"address:$target\""

# Actions that need no window.
case "$action" in
  switch-next)       dsp 'hl.dsp.focus({ workspace = "r+1" })'; exit ;;
  switch-prev)       dsp 'hl.dsp.focus({ workspace = "r-1" })'; exit ;;
esac

[[ -n $target ]] || fail "No focused window"

float_on() { dsp "hl.dsp.window.float({ action = \"on\", $sel })"; }
move_by() { dsp "hl.dsp.window.move({ x = $1, y = $2, relative = true, $sel })"; }
move_exact() { # x y
  int_ok "$1" && int_ok "$2" || fail "Bad position $1 $2"
  dsp "hl.dsp.window.move({ x = $1, y = $2, relative = false, $sel })"
}
set_geometry() { # w h x y
  int_ok "$1" && int_ok "$2" && (( $1 > 0 && $2 > 0 )) || fail "Bad size $1 $2"
  float_on
  dsp "hl.dsp.window.resize({ x = $1, y = $2, relative = false, $sel })"
  move_exact "$3" "$4"
}
move_to_workspace() { # workspace follow
  ws_ok "$1" || fail "Bad workspace $1"
  dsp "hl.dsp.window.move({ workspace = \"$1\", follow = $2, $sel })"
}

# Geometry of the focused window before a placement, so "Restore Previous
# Size" can put it back (one slot per window address, in the private
# per-user runtime dir — never a shared temp dir, where another user could
# plant the file first).
[[ -n ${XDG_RUNTIME_DIR:-} ]] || fail "XDG_RUNTIME_DIR is not set"
state_dir="$XDG_RUNTIME_DIR/omarchy-launcher/wm"
state_file="$state_dir/${target#0x}.json"
save_geometry() {
  mkdir -p "$state_dir" && chmod 700 "$state_dir"
  jq -c '{floating: .floating, at: .at, size: .size}' <<<"$win" >"$state_file"
}
restore_geometry() {
  [[ -f $state_file ]] || fail "Nothing to restore for this window"
  local floating x y w h
  read -r floating x y w h < <(jq -r '[.floating, .at[0], .at[1], .size[0], .size[1]] | @tsv' "$state_file")
  if [[ $floating == "true" ]]; then
    set_geometry "$w" "$h" "$x" "$y"
  else
    dsp "hl.dsp.window.float({ action = \"off\", $sel })"
  fi
  rm -f "$state_file"
}

case "$action" in
  fullscreen)        dsp "hl.dsp.window.fullscreen({ mode = \"fullscreen\", action = \"toggle\", $sel })"; exit ;;
  maximize-tiled)    dsp "hl.dsp.window.fullscreen({ mode = \"maximized\", action = \"toggle\", $sel })"; exit ;;
  tile)              dsp "hl.dsp.window.float({ action = \"off\", $sel })"; exit ;;
  toggle-float)      dsp "hl.dsp.window.float({ action = \"toggle\", $sel })"; exit ;;
  pin)               dsp "hl.dsp.window.pin({ action = \"toggle\", $sel })"; exit ;;
  next-display)      dsp "hl.dsp.window.move({ monitor = \"+1\", follow = true, $sel })"; exit ;;
  prev-display)      dsp "hl.dsp.window.move({ monitor = \"-1\", follow = true, $sel })"; exit ;;
  workspace)         move_to_workspace "$arg" true; exit ;;
  workspace-silent)  move_to_workspace "$arg" false; exit ;;
  workspace-next)    move_to_workspace r+1 true; exit ;;
  workspace-prev)    move_to_workspace r-1 true; exit ;;
  move-up)           save_geometry; float_on; move_by 0 -50; exit ;;
  move-down)         save_geometry; float_on; move_by 0 50; exit ;;
  move-left)         save_geometry; float_on; move_by -50 0; exit ;;
  move-right)        save_geometry; float_on; move_by 50 0; exit ;;
  restore)           restore_geometry; exit ;;
  scratchpad)        move_to_workspace special:scratchpad false; exit ;;
  close)             dsp "hl.dsp.window.close({ $sel })"; exit ;;
  close-others)
    hyprctl -j clients | jq -r --arg a "$target" '.[] | select(.address != $a and .mapped == true) | .address' |
      while read -r addr; do
        addr_ok "$addr" || continue
        dsp "hl.dsp.window.close({ window = \"address:$addr\" })"
      done
    exit ;;
esac

# The monitor the window is on. A monitor on its side reports the size of the
# panel, not of the picture, so width and height trade places.
mon=$(hyprctl -j monitors | jq -c --argjson w "$win" '(map(select(.id == $w.monitor)) + map(select(.focused == true)) + .)[0]')
read -r mx my mw mh scale r0 r1 r2 r3 < <(jq -r '(if (.transform // 0) % 2 == 1 then [.height, .width] else [.width, .height] end) as [$w, $h] | [.x, .y, $w, $h, .scale, .reserved[]] | @tsv' <<<"$mon")
gap=$(hyprctl -j getoption general:gaps_out | jq -r '(.css // .custom // "10") | tostring | split(" ")[0]')
gap=${gap%.*}

# Work area in logical pixels (exact moves and sizes take logical coords).
ax=$(awk -v x="$mx" -v r="$r0" -v g="$gap" 'BEGIN{printf "%d", x + r + g}')
ay=$(awk -v y="$my" -v r="$r1" -v g="$gap" 'BEGIN{printf "%d", y + r + g}')
aw=$(awk -v w="$mw" -v s="$scale" -v l="$r0" -v r="$r2" -v g="$gap" 'BEGIN{printf "%d", w/s - l - r - 2*g}')
ah=$(awk -v h="$mh" -v s="$scale" -v t="$r1" -v b="$r3" -v g="$gap" 'BEGIN{printf "%d", h/s - t - b - 2*g}')

# Height of the titlebar Omarchy's hyprbars draws above a floating window. An
# exact move or resize is about the content alone, so a window placed at the
# top edge would have its titlebar under the bar. Hyprland cannot be asked
# whether one window has a titlebar, so this follows Omarchy's own rules: the
# apps that draw their own frame come from its live config
# (o.self_framed_apps), and picture-in-picture windows have none.
titlebar_height() {
  local height="" tag="" framed="" class tagged
  IFS=$'\x1f' read -r height tag framed < <(hyprctl repl '
    local function get(name) return hl.get_config("plugin.hyprbars." .. name) end
    if not (hl.plugin and hl.plugin.hyprbars and get("enabled")) then return "0" end
    return table.concat({ tostring(get("bar_height")), tostring(get("workspace_tag") or ""),
      type(o) == "table" and tostring(o.self_framed_apps or "") or "" }, "\31")' 2>/dev/null) || true
  [[ $height =~ ^[0-9]{1,3}$ ]] || { echo 0; return; }
  # A rule's tag is reported with a trailing "*".
  tagged=$(jq -r --arg t "$tag" '[.tags[]? | rtrimstr("*")] | (($t == "" or index($t) != null) and index("pip") == null)' <<<"$win")
  class=$(jq -r '.class // ""' <<<"$win")
  # Window rules match the whole class: "chrome-…" web apps do have a titlebar.
  if [[ $tagged != "true" ]] || { [[ -n $framed ]] && [[ $class =~ ^($framed)$ ]]; }; then height=0; fi
  echo "$height"
}
tb=$(titlebar_height)

# set_frame w h x y — like set_geometry, for the window with its titlebar.
set_frame() { set_geometry "$1" $(( $2 - tb )) "$3" $(( $4 + tb )); }

place() { # x y w h  (fractions of the work area)
  local fx=$1 fy=$2 fw=$3 fh=$4
  local x y w h
  save_geometry
  x=$(awk -v a="$ax" -v w="$aw" -v f="$fx" -v g="$gap" 'BEGIN{printf "%d", a + w*f + (f>0 ? g/2 : 0)}')
  y=$(awk -v a="$ay" -v h="$ah" -v f="$fy" -v g="$gap" 'BEGIN{printf "%d", a + h*f + (f>0 ? g/2 : 0)}')
  w=$(awk -v w="$aw" -v f="$fw" -v g="$gap" 'BEGIN{printf "%d", w*f - (f<1 ? g/2 : 0)}')
  h=$(awk -v h="$ah" -v f="$fh" -v g="$gap" 'BEGIN{printf "%d", h*f - (f<1 ? g/2 : 0)}')
  set_frame "$w" "$h" "$x" "$y"
}

place_abs() { # w h (logical), centered
  local w=$1 h=$2
  save_geometry
  (( w > aw )) && w=$aw
  (( h > ah )) && h=$ah
  local x y
  x=$(( ax + (aw - w) / 2 ))
  y=$(( ay + (ah - h) / 2 ))
  set_frame "$w" "$h" "$x" "$y"
}

case "$action" in
  left-half)        place 0 0 0.5 1 ;;
  right-half)       place 0.5 0 0.5 1 ;;
  top-half)         place 0 0 1 0.5 ;;
  bottom-half)      place 0 0.5 1 0.5 ;;
  top-left)         place 0 0 0.5 0.5 ;;
  top-right)        place 0.5 0 0.5 0.5 ;;
  bottom-left)      place 0 0.5 0.5 0.5 ;;
  bottom-right)     place 0.5 0.5 0.5 0.5 ;;
  first-third)      place 0 0 0.3333 1 ;;
  center-third)     place 0.3333 0 0.3333 1 ;;
  last-third)       place 0.6667 0 0.3333 1 ;;
  first-two-thirds) place 0 0 0.6667 1 ;;
  last-two-thirds)  place 0.3333 0 0.6667 1 ;;
  maximize)         place 0 0 1 1 ;;
  almost-maximize)  place 0.05 0.05 0.9 0.9 ;;
  center-half)      place 0.25 0.25 0.5 0.5 ;;
  center-two-thirds) place 0.1667 0.1667 0.6667 0.6667 ;;
  reasonable-size)  place_abs 1200 800 ;;
  center)
    # keep the current size, move to the middle of the work area
    save_geometry
    float_on
    # floating can change the size, so read it afterwards
    read -r cw ch < <(hyprctl -j clients | jq -r --arg a "$target" '.[] | select(.address == $a) | .size | @tsv')
    move_exact $(( ax + (aw - cw) / 2 )) $(( ay + (ah - ch - tb) / 2 + tb )) ;;
  maximize-height)
    # keep x and width, span the work area vertically
    save_geometry
    read -r cx cw < <(jq -r '[.at[0], .size[0]] | @tsv' <<<"$win")
    set_frame "$cw" "$ah" "$cx" "$ay" ;;
  maximize-width)
    # keep y and height, span the work area horizontally
    save_geometry
    read -r cy ch < <(jq -r '[.at[1], .size[1]] | @tsv' <<<"$win")
    set_geometry "$aw" "$ch" "$ax" "$cy" ;;
  *) fail "Unknown action $action" ;;
esac
