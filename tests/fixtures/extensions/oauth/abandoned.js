// Asks for a sign-in and reports how it ended in a toast. The five-minute
// timer is recorded and shortened, so the test sees it was really scheduled.
const { OAuth, showToast } = require("@raycast/api")
const realSetTimeout = globalThis.setTimeout
let scheduled = 0
globalThis.setTimeout = (fn, ms, ...rest) => {
  if (ms >= 60000) { scheduled = ms; ms = 50 }
  return realSetTimeout(fn, ms, ...rest)
}

module.exports = { default: async function Command() {
  const client = new OAuth.PKCEClient({ redirectMethod: OAuth.RedirectMethod.Web, providerName: "Test", description: "Test" })
  const request = await client.authorizationRequest({ endpoint: "https://example.invalid/authorize", clientId: "id", scope: "s" })
  try { await client.authorize(request); await showToast({ title: "authorized" }) }
  catch (e) { await showToast({ title: "ended: " + e.message + " after " + scheduled }) }
} }
