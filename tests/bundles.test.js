// The committed runtime bundles must be exactly what the sources produce.
// Needs the packages' devDependencies (esbuild); skipped when absent.
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { spawnSync } = require("node:child_process")

for (const pkg of ["cli", "ext-host"]) {
  test(`runtime bundles match packages/${pkg}`, (t) => {
    const dir = path.join(__dirname, "..", "packages", pkg)
    if (!fs.existsSync(path.join(dir, "node_modules", "esbuild"))) { t.skip("devDependencies not installed"); return }
    const r = spawnSync(process.execPath, [path.join(dir, "build.mjs"), "--check"], { encoding: "utf8" })
    assert.equal(r.status, 0, r.stdout + r.stderr)
  })
}

test("the bundled React packages ship with their notices", () => {
  const root = path.join(__dirname, "..")
  const vendor = fs.readFileSync(path.join(root, "runtime", "vendor.js"), "utf8")
  assert.match(vendor, /Copyright \(c\) Meta Platforms/)
  const notices = fs.readFileSync(path.join(root, "THIRD_PARTY_NOTICES.md"), "utf8")
  const { dependencies } = JSON.parse(fs.readFileSync(path.join(root, "packages", "ext-host", "package.json"), "utf8"))
  for (const [name, version] of Object.entries(dependencies)) assert.ok(notices.includes(`| ${version} |`) && notices.includes(name), name)
  assert.match(notices, /Permission is hereby granted, free of charge/)
})
