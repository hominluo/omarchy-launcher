// Browser sign-ins an extension is waiting for, keyed by the OAuth `state`
// the callback must bring back. Every function returns a new map, so a QML
// property holding one notices the change. A waiter leaves in one of four
// ways: its callback, its timeout, a cancel, or the end of its session.

var TIMEOUT_MS = 5 * 60 * 1000

function without(waiters, drop) {
  var next = {}
  for (var state in waiters) if (!drop(waiters[state], state)) next[state] = waiters[state]
  return next
}

function add(waiters, state, id, sessionId, now) {
  var next = without(waiters, function() { return false })
  next[state] = { id: id, sessionId: sessionId, deadline: now + TIMEOUT_MS }
  return next
}

function has(waiters, state) { return Object.prototype.hasOwnProperty.call(waiters, state) }

function remove(waiters, state) { return without(waiters, function(w, s) { return s === state }) }

function removeSession(waiters, sessionId) { return without(waiters, function(w) { return w.sessionId === sessionId }) }

// The states whose time is up at `now`.
function expired(waiters, now) {
  var out = []
  for (var state in waiters) if (now >= waiters[state].deadline) out.push(state)
  return out
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { TIMEOUT_MS: TIMEOUT_MS, add: add, has: has, remove: remove, removeSession: removeSession, expired: expired }
}
