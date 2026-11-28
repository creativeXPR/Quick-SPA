/**
 * Small UI pieces every app needs: toasts, an "are you sure?" dialog, a modal,
 * and busy buttons (spinner + locked while the work runs).
 *
 *   app.ui.toast('Saved')                         { kind: 'error' | 'ok', action: { label, run }, ms }
 *   if (await app.ui.confirm({ title: 'Delete this note?', message: 'It goes for good.', ok: 'Delete' })) …
 *   const m = app.ui.modal(html`…`, { title: 'Settings' }); m.close()
 *   await app.ui.busy(button, () => save())
 */
import { esc, html, paint } from './view.js'

export function createUi(root = document.body) {
  let toasts = null // made on the first toast

  function toast(text, { kind = '', action = null, ms = action ? 6000 : 3200 } = {}) {
    toasts ||= root.querySelector('.toasts')
    if (!toasts) { toasts = document.createElement('div'); toasts.className = 'toasts'; toasts.setAttribute('aria-live', 'polite'); root.appendChild(toasts) }
    const t = document.createElement('div')
    t.className = `toast ${kind}`
    t.innerHTML = `<span>${esc(text)}</span>${action ? `<button type="button" class="toast-act">${esc(action.label)}</button>` : ''}`
    if (action) t.querySelector('button').onclick = () => { action.run(); t.remove() }
    toasts.appendChild(t)
    while (toasts.children.length > 3) toasts.firstChild.remove()
    setTimeout(() => t.remove(), ms)
    return t
  }

  // One modal at a time, closed by Esc, the ✕ or a click on the backdrop.
  function modal(body, { title = '', className = '', onClose } = {}) {
    const back = document.createElement('div')
    back.className = 'modal-back'
    back.innerHTML = String(html`<div class="modal ${className}" role="dialog" aria-modal="true" aria-label="${title}">
      ${title ? html`<div class="modal-head"><h2>${title}</h2><button type="button" class="icon-btn" data-close title="Close (Esc)" aria-label="Close">✕</button></div>` : ''}
      <div class="modal-body"></div></div>`)
    const box = back.querySelector('.modal-body')
    paint(box, body)
    const close = () => { back.remove(); removeEventListener('keydown', esc_); onClose?.() }
    const esc_ = (e) => { if (e.key === 'Escape' && back === document.querySelector('.modal-back:last-of-type')) { e.stopPropagation(); close() } }
    back.addEventListener('pointerdown', (e) => { if (e.target === back) close() })
    back.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close() })
    addEventListener('keydown', esc_, true)
    root.appendChild(back)
    back.querySelector('[autofocus], input, textarea, button:not([data-close])')?.focus()
    return { el: back.querySelector('.modal'), body: box, close, set: (m) => paint(box, m) }
  }

  // "Are you sure?" — resolves true or false. danger = red button (deleting, removing).
  function confirm({ title, message = '', ok = 'Delete', cancel = 'Cancel', danger = true } = {}) {
    return new Promise((done) => {
      let answered = false
      const m = modal(html`<p class="confirm-msg">${message}</p>
        <div class="modal-foot"><button type="button" class="btn ghost" data-no>${cancel}</button><button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-yes>${ok}</button></div>`,
      { title, className: 'confirm', onClose: () => !answered && done(false) })
      m.el.querySelector('[data-no]').focus()
      m.el.addEventListener('click', (e) => {
        if (e.target.closest('[data-yes]')) { answered = true; m.close(); done(true) }
        if (e.target.closest('[data-no]')) { answered = true; m.close(); done(false) }
      })
    })
  }

  // A press that does work: spinner, locked, then back. Returns what fn returns.
  async function busy(btn, fn) {
    if (!btn || btn.classList.contains('is-busy')) return
    btn.classList.add('is-busy')
    btn.setAttribute('aria-busy', 'true')
    btn.disabled = true
    try { return await fn() } finally { btn.classList.remove('is-busy'); btn.removeAttribute('aria-busy'); btn.disabled = false }
  }

  return { toast, modal, confirm, busy }
}
