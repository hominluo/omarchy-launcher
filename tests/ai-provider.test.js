// The AI provider is reached through the shipped sidecar: a well-formed
// stream still arrives, and a malformed one ends with an error instead of
// growing in memory.
const test = require("node:test")
const assert = require("node:assert/strict")
const http = require("node:http")
const { startHost } = require("./ext-host.js")

async function chat(provider, respond) {
  let closed
  const sent = { bytes: 0, closed: new Promise((resolve) => { closed = resolve }) }
  const server = http.createServer((req, res) => { res.on("close", closed); req.resume(); req.on("end", () => respond(res, sent)) })
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  const config = { default: provider, providers: { [provider]: { apiKey: "k", baseUrl: base, model: "m" } } }
  const host = startHost({ home: { ".config/omarchy-launcher/ai.json": JSON.stringify(config) } })
  try {
    await host.hello
    await host.request("manager.hello", { protocol: 1, capabilities: {} })
    const result = await host.request("ai.chat", { id: "1", messages: [{ role: "user", content: "hi" }] }).then((r) => ({ text: r.text }), (e) => ({ error: e.message }))
    return { ...result, sent }
  } finally { host.stop(); server.closeAllConnections(); server.close() }
}

// Writes `chunk` until the reader goes away, or 200 MiB were taken.
function flood(chunk) {
  return (res, sent) => {
    res.on("error", () => {})
    const more = () => {
      while (!res.destroyed && sent.bytes < 200 * 1024 * 1024) {
        sent.bytes += chunk.length
        if (!res.write(chunk)) { res.once("drain", more); return }
      }
      if (!res.destroyed) res.end()
    }
    more()
  }
}

const openai = (text) => "data: " + JSON.stringify({ choices: [{ delta: { content: text } }] })

test("streams with either line ending arrive whole", async () => {
  for (const eol of ["\n", "\r\n"]) {
    const r = await chat("openai", (res) => res.end([openai("Hel"), openai("lo"), "data: [DONE]"].map((l) => l + eol + eol).join("")))
    assert.equal(r.text, "Hello")
  }
  const claude = (text) => `event: content_block_delta\ndata: ${JSON.stringify({ delta: { type: "text_delta", text } })}\n\n`
  assert.equal((await chat("anthropic", (res) => res.end(claude("Hel") + claude("lo")))).text, "Hello")
  const llama = (content, done) => JSON.stringify({ message: { content }, done }) + "\n"
  assert.equal((await chat("ollama", (res) => res.end(llama("Hel", false) + "not json\n" + llama("lo", true)))).text, "Hello")
})

test("a body with no event boundary is refused, not buffered", async () => {
  for (const provider of ["openai", "anthropic", "ollama"]) {
    const r = await chat(provider, flood(Buffer.alloc(64 * 1024, "x")))
    assert.match(String(r.error), /too large/, provider)
    await r.sent.closed
    assert.ok(r.sent.bytes < 32 * 1024 * 1024, `${provider}: the server got to send ${r.sent.bytes} bytes`)
  }
})

test("an endless error body is cut short", async () => {
  const r = await chat("openai", (res, sent) => { res.statusCode = 500; flood(Buffer.alloc(64 * 1024, "e"))(res, sent) })
  assert.match(r.error, /^OpenAI-compatible API 500: e{300}$/)
  await r.sent.closed
  assert.ok(r.sent.bytes < 32 * 1024 * 1024)
})
