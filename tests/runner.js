/**
 * A tiny test runner for the browser (no dependencies).
 *   test('store merges', async () => { expect(x).toBe(1) })
 *   await run()   → { passed, failed, results }   (tests/index.html shows them; scripts/test.mjs reads them)
 */
const tests = []
export const test = (name, fn) => tests.push({ name, fn })
const fmt = (v) => { try { return JSON.stringify(v) } catch { return String(v) } }
export function expect(actual) {
  const fail = (msg) => { throw new Error(msg) }
  return {
    toBe: (v) => Object.is(actual, v) || fail(`expected ${fmt(actual)} to be ${fmt(v)}`),
    toEqual: (v) => fmt(actual) === fmt(v) || fail(`expected ${fmt(actual)} to equal ${fmt(v)}`),
    toBeTruthy: () => !!actual || fail(`expected ${fmt(actual)} to be truthy`),
    toBeFalsy: () => !actual || fail(`expected ${fmt(actual)} to be falsy`),
    toContain: (v) => (actual?.includes?.(v)) || fail(`expected ${fmt(actual)} to contain ${fmt(v)}`),
    toThrow: () => { try { actual() } catch { return true } fail('expected it to throw') },
  }
}
/** Waits until fn() is truthy (DOM updates, async work). */
export async function until(fn, ms = 3000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 25)) }
  throw new Error('timed out waiting for: ' + String(fn).replace(/^\(\) => /, '').slice(0, 90))
}
export async function run() {
  const results = []
  for (const t of tests) {
    const t0 = performance.now()
    try { await t.fn(); results.push({ name: t.name, ok: true, ms: Math.round(performance.now() - t0) }) } catch (err) { results.push({ name: t.name, ok: false, error: err.message || String(err) }) }
  }
  const out = { passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results }
  window.__results = out
  return out
}
