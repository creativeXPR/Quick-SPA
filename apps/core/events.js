/**
 * Actions and keys, wired once at the document (event delegation), so views
 * are plain HTML and never attach listeners themselves.
 *
 *   <button data-act="note.delete" data-id="${n.id}">Delete</button>
 *   app.actions.add({ 'note.delete': ({ data }) => … })          // data = the element's dataset
 *
 *   <input data-on-input="note.title">      → action runs on every input event
 *   <select data-on-change="ui.sort">       → on change
 *   <form data-on-submit="note.save">       → on submit (default prevented; ctx.form = FormData)
 *
 *   Attribute names can take a prefix (config.attrPrefix = 'qs-' → data-qs-act, data-qs-on-input…),
 *   so the framework can live next to older code that already uses data-act.
 *
 *   app.keys.add('mod+z', () => history.undo())                   // mod = Ctrl on Windows, ⌘ on Mac
 *   app.keys.add('delete', fn, { when: () => hasSelection() })
 *
 * Every action gets ctx = { app, el, event, data, value, form } and may be async.
 * Errors are caught and shown as a toast, so one broken button never breaks the app.
 */

export function createActions(app, { prefix = '' } = {}) {
  const map = new Map()
  const run = async (name, ctx = {}) => {
    const fn = map.get(name)
    if (!fn) { console.warn(`No action "${name}"`); return }
    try { return await fn({ app, data: {}, ...ctx }) } catch (err) {
      console.error(err)
      app.ui?.toast?.(err?.message || String(err), { kind: 'error' })
    }
  }
  const on = (type, attr) => document.addEventListener(type, (event) => {
    const el = event.target.closest?.(`[${attr}]`)
    if (!el || el.closest('[aria-disabled="true"], :disabled')) return
    const name = el.getAttribute(attr)
    if (type === 'submit') event.preventDefault()
    if (type === 'click' && el.tagName === 'A') event.preventDefault() // a link with an action doesn't also navigate
    run(name, { el, event, data: { ...el.dataset }, value: 'value' in el ? el.value : undefined, form: type === 'submit' ? new FormData(el) : undefined })
  })
  on('click', `data-${prefix}act`)
  on('input', `data-${prefix}on-input`)
  on('change', `data-${prefix}on-change`)
  on('submit', `data-${prefix}on-submit`)
  return {
    /** add({ name: fn, … }) */
    add(defs) { for (const [k, fn] of Object.entries(defs)) { if (map.has(k)) console.warn(`Action "${k}" replaced`); map.set(k, fn) } },
    run,
    has: (name) => map.has(name),
  }
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const typing = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
const comboOf = (e) => [(isMac ? e.metaKey : e.ctrlKey) && 'mod', e.altKey && 'alt', e.shiftKey && 'shift', e.key.length === 1 ? e.key.toLowerCase() : e.key.toLowerCase()].filter(Boolean).join('+')
const norm = (c) => c.toLowerCase().split('+').map((p) => (p === 'ctrl' || p === 'cmd' ? 'mod' : p === 'del' ? 'delete' : p === 'esc' ? 'escape' : p)).sort((a, b) => ORDER(a) - ORDER(b)).join('+')
const ORDER = (p) => ({ mod: 0, alt: 1, shift: 2 }[p] ?? 3)

/** Keyboard shortcuts. Keys don't fire while typing in a field unless { inFields: true }. */
export function createKeys(app) {
  const list = []
  document.addEventListener('keydown', (e) => {
    if (!e.key) return
    const combo = norm(comboOf(e))
    for (const k of [...list].reverse()) { // the newest wins (a dialog over the page)
      if (k.combo !== combo) continue
      if (typing(e.target) && !k.inFields) continue
      if (k.when && !k.when(e)) continue
      e.preventDefault()
      Promise.resolve(k.fn({ app, event: e })).catch((err) => app.ui?.toast?.(err?.message || String(err), { kind: 'error' }))
      return
    }
  })
  return {
    /** add('mod+s', fn, { when, inFields, label }) → remove() */
    add(combo, fn, opts = {}) { const k = { combo: norm(combo), fn, ...opts }; list.push(k); return () => list.splice(list.indexOf(k), 1) },
    /** For a shortcuts help screen. */
    list: () => list.filter((k) => k.label).map((k) => ({ combo: k.combo, label: k.label })),
  }
}

/** A tiny event bus for modules that need to tell each other things ("sync:arrived"). */
export function createBus() {
  const m = new Map()
  return {
    on(name, fn) { if (!m.has(name)) m.set(name, new Set()); m.get(name).add(fn); return () => m.get(name).delete(fn) },
    emit(name, detail) { for (const fn of m.get(name) || []) { try { fn(detail) } catch (err) { console.error(err) } } },
  }
}
