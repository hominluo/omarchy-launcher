// A browser sign-in nobody finishes must end, in the extension and in the
// shell's list of callbacks it is waiting for.
const test = require("node:test")
const assert = require("node:assert/strict")
const path = require("node:path")
const W = require("../lib/OAuthWaiters.js")
const { startHost, FIXTURES } = require("./ext-host.js")

test("waiters leave by callback, timeout or the end of their session", () => {
  const first = W.add({}, "state-a", 1, "s1", 1000)
  const both = W.add(first, "state-b", 2, "s2", 2000)
  assert.deepEqual(Object.keys(first), ["state-a"], "the map is replaced, not changed")
  assert.equal(W.has(both, "state-b"), true)
  assert.equal(W.has(both, "toString"), false)
  assert.deepEqual(W.expired(both, 1000 + W.TIMEOUT_MS - 1), [])
  assert.deepEqual(W.expired(both, 1000 + W.TIMEOUT_MS), ["state-a"])
  assert.deepEqual(Object.keys(W.remove(both, "state-a")), ["state-b"])
  assert.deepEqual(Object.keys(W.removeSession(both, "s2")), ["state-a"])
})

test("the shipped worker ends an abandoned sign-in after five minutes", async () => {
  const host = startHost({ unanswered: ["oauth.authorize"] })
  try {
    await host.load(path.join(FIXTURES, "oauth"), "abandoned")
    const asked = await host.waitFor((m) => m.method === "oauth.authorize")
    const cancel = await host.waitFor((m) => m.method === "oauth.cancel")
    assert.equal(cancel.params.state, asked.params.state)
    const toast = await host.waitFor((m) => m.method === "ui.toast.show")
    assert.equal(toast.params.title, "ended: Sign-in timed out after 300000")
  } finally { host.stop() }
})
