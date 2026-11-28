/**
 * Views: HTML in template strings, safe by default, redrawn per region.
 *
 *   html`<p>${user.name}</p>`        values are escaped (no broken layouts, no injected markup)
 *   html`<ul>${items.map(item)}</ul>` arrays of html`` are joined
 *   raw(svgString)                    trusted markup you built yourself (icons)
 *
 *   region(el, store, (s) => s.notes, (notes) => html`…`)
 *     redraws el only when s.notes changes, keeping focus and the caret in a field with an id.
 *
 * Tip: install the VS Code extension in /vscode-extension and write html`` or /* html *\/`…`
 * to get HTML highlighting inside the strings.
 */

const SAFE = Symbol('safe-html')
class SafeHtml {
  constructor(s) { this.s = s; this[SAFE] = true }
  toString() { return this.s }
}
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c])
const part = (v) => (v == null || v === false ? '' : v[SAFE] ? v.s : Array.isArray(v) ? v.map(part).join('') : esc(v))

/** Tagged template: escapes every value unless it is html``/raw() (or an array of them). */
export function html(strings, ...vals) {
  let out = strings[0]
  for (let i = 0; i < vals.length; i++) out += part(vals[i]) + strings[i + 1]
  return new SafeHtml(out)
}
/** Markup you trust (your own icons, already-escaped text). */
export const raw = (s) => new SafeHtml(String(s ?? ''))
/** class names from an object: cls({ on: active, big }) → "on big" */
export const cls = (o) => Object.keys(o).filter((k) => o[k]).join(' ')

/** Puts markup into an element, keeping focus and the caret in the focused field (by id or data-keep). */
export function paint(el, markup) {
  const a = document.activeElement
  const keep = a && el.contains(a) && (a.id ? `#${CSS.escape(a.id)}` : a.dataset?.keep ? `[data-keep="${CSS.escape(a.dataset.keep)}"]` : null)
  const sel = keep && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null
  const scroll = keep ? null : el.scrollTop
  el.innerHTML = String(markup)
  if (keep) {
    const n = el.querySelector(keep)
    if (n) { n.focus({ preventScroll: true }); if (sel) try { n.setSelectionRange(...sel) } catch { /* not a text field */ } }
  } else if (scroll) el.scrollTop = scroll
}

/**
 * A part of the page that redraws itself when its slice of state changes.
 * after(el, value) runs after each paint (attach a canvas, measure, focus…). Returns dispose().
 */
export function region(el, store, selector, render, { equal, after } = {}) {
  if (typeof el === 'string') el = document.querySelector(el)
  if (!el) throw new Error('region: element not found')
  return store.select(selector, (v, prev, s) => { paint(el, render(v, s)); after?.(el, v) }, { equal })
}
