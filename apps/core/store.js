/**
 * Store: one state object for the whole app, and subscriptions that fire only
 * when the part a view cares about actually changes.
 *
 * State is treated as immutable: every change makes a new object for what it
 * touched (setIn does this for you), so "did it change?" is a fast === check.
 *
 *   const store = createStore({ notes: [], ui: { theme: 'light' } })
 *   store.select((s) => s.ui.theme, (theme) => paintTheme(theme))   // runs now and on change
 *   store.set((s) => setIn(s, 'ui.theme', 'dark'))
 *   store.set({ busy: true })                                        // shallow merge at the top
 */

/** Returns a copy of obj with the value at "a.b.c" (or ['a','b','c']) replaced. */
export function setIn(obj, path, value) {
  const keys = Array.isArray(path) ? path : String(path).split('.')
  if (!keys.length) return value
  const [k, ...rest] = keys
  const base = obj ?? (/^\d+$/.test(k) ? [] : {})
  const next = rest.length ? setIn(base[k], rest, value) : typeof value === 'function' ? value(base[k]) : value
  if (Object.is(base[k], next)) return base
  if (Array.isArray(base)) { const a = base.slice(); a[k] = next; return a }
  return { ...base, [k]: next }
}
/** The value at "a.b.c" (or undefined). */
export function getIn(obj, path) {
  return (Array.isArray(path) ? path : String(path).split('.')).reduce((o, k) => (o == null ? undefined : o[k]), obj)
}
/** Equal at the top level: same keys with === values (good for selectors that return small objects). */
export function shallowEqual(a, b) {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const ka = Object.keys(a), kb = Object.keys(b)
  return ka.length === kb.length && ka.every((k) => Object.is(a[k], b[k]))
}

export function createStore(initial = {}) {
  let state = initial
  let depth = 0
  let pending = false
  const subs = new Set()

  const notify = () => {
    if (depth) { pending = true; return }
    pending = false
    for (const s of [...subs]) {
      if (!subs.has(s)) continue // unsubscribed by an earlier listener
      const next = s.selector(state)
      if (!s.equal(next, s.last)) { const prev = s.last; s.last = next; s.fn(next, prev, state) }
    }
  }

  return {
    get: () => state,
    /** set(partial) merges at the top level; set((state) => newState) replaces. */
    set(change) {
      const next = typeof change === 'function' ? change(state) : { ...state, ...change }
      if (next === state) return
      state = next
      notify()
    },
    /** Shortcut for set((s) => setIn(s, path, value)); value may be a function of the old value. */
    update(path, value) { this.set((s) => setIn(s, path, value)) },
    /**
     * Calls fn(value, previous, state) now and whenever selector(state) changes.
     * Options: { equal = Object.is (or shallowEqual), now = true }. Returns unsubscribe.
     */
    select(selector, fn, { equal = Object.is, now = true } = {}) {
      const s = { selector, fn, equal, last: selector(state) }
      subs.add(s)
      if (now) fn(s.last, undefined, state)
      return () => subs.delete(s)
    },
    /** Several changes, one round of notifications. */
    batch(fn) {
      depth++
      try { return fn() } finally { depth--; if (!depth && pending) notify() }
    },
  }
}

/**
 * Undo / redo for one part of the state (e.g. the open document).
 *   const h = createHistory(store, 'doc')
 *   h.commit()          // call BEFORE a change to make it one undo step
 *   h.commit('drag')    // same key within `merge` ms = the same step (typing, dragging)
 *   h.undo(); h.redo()
 */
export function createHistory(store, path, { limit = 100, merge = 700 } = {}) {
  const undo = [], redo = []
  let lastKey = null, lastT = 0
  const snap = () => getIn(store.get(), path)
  const put = (v) => store.set((s) => setIn(s, path, v))
  const state = () => store.update('history', { canUndo: undo.length > 0, canRedo: redo.length > 0 })
  return {
    commit(key = null) {
      const now = Date.now()
      if (key && key === lastKey && now - lastT < merge) { lastT = now; return }
      undo.push(snap())
      if (undo.length > limit) undo.shift()
      redo.length = 0
      lastKey = key; lastT = now
      state()
    },
    undo() { if (!undo.length) return false; redo.push(snap()); put(undo.pop()); lastKey = null; state(); return true },
    redo() { if (!redo.length) return false; undo.push(snap()); put(redo.pop()); lastKey = null; state(); return true },
    clear() { undo.length = redo.length = 0; lastKey = null; state() },
  }
}
