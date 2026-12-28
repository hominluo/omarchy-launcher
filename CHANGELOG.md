# Changelog

## 1.0.7 — 2026-12-27

Window management works again on Hyprland 0.57 (#2). Thanks to @francojc for
the report, the list of new dispatchers and the patch this is based on.

- Hyprland now evaluates a dispatch as Lua, so every window action, the
  actions in Switch Windows, an extension's `setWindowBounds` and Show Desktop
  failed without a message. All of them use the Lua dispatchers. A Lua
  Hyprland config, which is what Omarchy ships, is required.
- Move to Workspace 1–9 never worked: the workspace number was not split from
  the action's name.
- A window action that fails says so in a notification.
- Every step of an action names the window that had focus when it started.
- Placements leave room for the titlebar Omarchy draws on floating windows. It
  used to end up under the bar.
- Placements on a monitor rotated by 90° use the right width and height.
- Next Display and Previous Display keep the focus on the window they moved.
- Move to Current Workspace in Switch Windows works on a named workspace.

## 1.0.6 — 2026-12-20

Marketplace review fixes and Qt 6.12.

- An inline script with `@raycast.needsConfirmation true` is no longer run by
  the automatic refresh, which starts on discovery and whenever the launcher
  opens. It runs only from its row, after the prompt. An inline script with a
  required argument is not refreshed either.
- An `omarchy-launcher://` link asks before it opens a built-in view or
  searches. Clipboard history, notes, file matches and process arguments used
  to appear on screen as soon as a web page opened the link.
- An extension's browser sign-in ends after five minutes, as intended. The
  timeout was passed along and never started, and the launcher kept waiting
  for the callback after the extension had closed.
- Reading an AI provider's answer is bounded: one event at 1 MiB, one response
  at 64 MiB. A body with no event boundary used to grow in memory without
  limit. Events separated by CRLF are now understood too.
- `THIRD_PARTY_NOTICES.md` carries the licenses of the React packages bundled
  in `runtime/vendor.js`, and the bundle keeps their license comments.
- The bar widget lays itself out on a left or right bar.
- Qt 6.12 (Omarchy 4.5 and later) has a `Color` type of its own that can hide
  the shell's palette. The plugin now names the palette as `Commons.Color`.

## 1.0.5 — 2026-11-16

Icon quality fix.

- The app icon index keeps the sharpest file for each icon name instead of the
  first one the scan reaches. Scalable icons win over every raster; among
  rasters the largest size declared in the path wins, HiDPI variants included.
  Steam and Counter-Strike 2 used to resolve to their 16x16 PNGs and looked
  blurry when drawn at launcher size.

## 1.0.4 — 2026-11-01

Correctness and robustness fixes from a full review of the CLI, the extension
host and the QML front end.

- A build that was killed mid-copy left a `<name>.building-XXXXXX` directory
  behind, and `ext reindex` listed it as a real extension. Staging directories
  are no longer indexed, and a new build prunes stale ones (fresh ones are
  left alone, in case another build is running).
- Extension preference files are named `<owner-length>-<owner>-<name>.json`
  and carry their id inside the document. The old `owner.name.json` mapping
  was not reversible (`acme.corp/my-ext` read back as `acme/corp.my-ext`, and
  `a.b/c` and `a/b.c` shared one file). Files written by older releases still
  load.
- A pending launch is forgotten when the window it was going to use closes;
  previously the handshake pushed views into a dead window and left the next
  open stuck on "Starting the extension runtime…". A menu-bar launch, which
  has no window, is kept.
- `omarchy-shell` calls have a 15-second timeout, so a wedged shell no longer
  hangs `ext install`, `ext remove` or `ext status`. Override with
  `OMARCHY_LAUNCHER_SHELL_TIMEOUT_MS`.
- `write-file` checks the allow-list before creating anything: a refused path
  no longer leaves an empty `0700` directory behind.
- `index.json` and `origins.json` are edited under a lock file, so two
  launchers (a terminal and the panel) cannot drop each other's entry. A lock
  left by a dead writer is broken after a minute; the wait is bounded.
- Paths and typed commands are quoted for bash (`lib/Shell.js`), and the icon
  scan uses bash arrays. A `$HOME` or `XDG_DATA_DIRS` entry containing a
  space used to break window actions, hidden-app detection and icon lookup.
- "Run and Show Output" passes the command through `eval` as one argument, so
  a trailing comment, pipe or redirect is parsed as typed and the 20 KB output
  cap is actually applied.

## 1.0.3 — 2026-09-18

Security hardening after the second marketplace review.

- **Store installs are built here from the pinned commit.** The store's
  prebuilt zip (an unsigned download with no digest) is no longer installed;
  the CLI fetches `raycast/extensions` at the exact `commit_sha` the store
  lists, verifies the checkout is at that commit, requires a committed
  lockfile whose every package is a registry.npmjs.org tarball with an
  integrity hash, runs `npm ci --ignore-scripts` with every relevant npm
  setting pinned on the command line, and bundles with the system
  `/usr/bin/esbuild`. Git installs are pinned the same way (`#<sha>`,
  `--commit`, or a ref resolved once and printed). Provenance lands in
  `install.json`; origins live in `origins.json`, written only by the CLI,
  so `ext update` never trusts a file the extension can rewrite.
- The CLI asks before building: source, lockfile, toolchain, declared
  settings (secrets marked) and the reminder that extensions run with your
  full privileges (`--yes` to skip). Native `.node` addons are refused.
- `omarchy-launcher://` is the only URL scheme handled; `raycast://` and
  `com.raycast://` registrations are removed on setup. A link may open a
  view or fill the search box; extension launches and quicklinks show a
  confirmation card (Cancel by default) with the arguments matched against
  the command's declared ones; catalog commands are never executed from a
  link. OAuth callbacks need a non-empty state; the redirect URL is now
  `omarchy-launcher://oauth?package_name=Extension`.
- Extension-supplied targets (`open`, `showInFinder`, `trash`, Open
  actions, detail links) go to programs as argument vectors — web, mail and
  existing local paths only — never through `bash -lc`; window addresses
  and bounds are validated before `hyprctl`; OAuth `providerId` is
  sanitized before it names a token file.
- Everything an extension renders is bounded (rows, sections, text,
  markdown, actions, form fields, one frame ≤ 8 MiB — an oversized frame
  ends the session with a reason); remote images are fetched by the sidecar
  (2 MiB, sniffed PNG/JPEG/GIF/WebP, cached 0600) and loaded from disk;
  markdown images that point at the network become links; the shell never
  fetches a URL an extension chose. Script Command output is capped and
  rendered on a timer; toasts, HUD and search text are bounded; AI
  responses are cut at 1 MiB.
- Extension preferences and provider keys are written by
  `launcher write-file` (0600 from creation, atomic, never through a link)
  instead of a shell redirect; quicklinks, snippets, emoji recents and
  focus state use atomic writes; `bindings.lua` is written atomically and
  old backups are pruned; `settings.json` and the `.desktop` handler are
  written through temp files; `wm.sh` requires `XDG_RUNTIME_DIR` and
  validates window addresses.
- `assertInsideExtDir` resolves symlinks; the index skips symlinked or
  oddly named directories and lists only plainly named commands, tools and
  icons; store responses are size-capped, validated and control-character
  stripped. `node packages/<pkg>/build.mjs --check` verifies the committed
  bundles match the sources.

- After review: `open(target, application)` accepts the `.desktop` path
  `getApplications()` hands out and falls back to the default handler for
  an unusable app id instead of blocking the target; image sources, link
  targets and quick-look paths get a URL-sized cap rather than the label
  cap; `open?view=shell` and `notes-new` never open from a link; a launch
  that first asks for a required setting keeps its arguments; installing
  from a local checkout keeps that checkout's bin links; only definitive
  image failures are remembered for the session; `setup.sh` leaves a
  `settings.json` it cannot parse alone; window addresses are accepted with
  or without the `0x` prefix.

## 1.0.2 — 2026-09-17

Validate install directory names; stop trusting pathnames twice
(`atomicWrite`, `safeSegment`, `assertInsideExtDir`).

## 1.0.1 — 2026-09-14

Split the sidecar bundle into `ext-host.js` and `vendor.js`.

## 1.0.0 — 2026-09-14

First release.
