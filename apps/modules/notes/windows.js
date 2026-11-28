/**
 * The notes example's cloud windows: Keep, Versions and the view-only link.
 * Plain functions over app.ui.modal, so any module can copy them.
 */
import { html } from '../../core/view.js'
import { icon } from '../../core/icons.js'

const when = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const signInFirst = (app, title, why) => app.ui.modal(html`<p class="muted">${why}</p><div class="modal-foot"><button type="button" class="btn primary" data-act="auth.signIn" data-close>${icon('cloud')}Sign in with Google</button></div>`, { title })

/** Keep: kept text and links (shared with your other apps); click one to paste it into the note. */
export function keepWindow(app, keep, { onPaste, current }) {
  if (!app.store.get().auth.user) return signInFirst(app, 'Keep', 'Keep saves text and links to paste into any note later, on any device. Sign in first: it lives in your account.')
  let items = null, error = ''
  const view = () => html`
    <form class="row" data-keep-form><textarea class="field grow" name="t" rows="2" placeholder="Type or paste text or a link to keep"></textarea><button class="btn soft">${icon('bookmark')}Keep</button></form>
    ${current?.body?.trim() ? html`<button type="button" class="btn ghost sm" data-keep-note>${icon('bookmark')}Keep this note’s text</button>` : ''}
    <div class="keep-list">${error ? html`<p class="muted">${error}</p>` : !items ? html`<p class="muted">Loading…</p>`
      : !items.length ? html`<p class="muted">Nothing kept yet.</p>`
      : items.map((x) => { const d = keep.read(x); return html`<div class="keep-item" data-id="${x.id}" role="button" tabindex="0" title="Paste into this note">
          <span><strong>${x.label}</strong><small class="muted">${x.kind === 'link' ? d?.url : `${(d?.text || '').length} characters`}</small></span>
          <button type="button" class="icon-btn" data-del title="Delete">${icon('trash')}</button></div>` })}</div>`
  const m = app.ui.modal(view(), { title: 'Keep', className: 'wide', onClose: () => off() })
  const paint = () => m.set(view())
  const off = keep.watch((list) => { items = list.filter((x) => x.kind === 'text' || x.kind === 'link'); paint() }, () => { error = 'Couldn’t load your Keep. Check your connection.'; paint() })
  const save = async (t) => {
    t = String(t || '').trim()
    if (!t) return
    await keep.save(/^https?:\/\/\S+$/i.test(t) ? keep.make('link', { url: t }, t) : keep.make('text', { text: t.slice(0, 20000) }, t.split('\n')[0].slice(0, 80)))
    app.ui.toast('Kept')
  }
  m.el.addEventListener('submit', async (e) => { e.preventDefault(); await save(e.target.t.value).catch((err) => app.ui.toast(err.message, { kind: 'error' })) })
  m.el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-keep-note]')) return save(current.body)
    const row = e.target.closest('[data-id]')
    if (!row) return
    const x = items.find((i) => i.id === row.dataset.id)
    if (e.target.closest('[data-del]')) {
      if (await app.ui.confirm({ title: 'Delete this from your Keep?', message: `“${x.label}” goes from your Keep on every device.` })) await keep.remove(x.id)
      return
    }
    const d = keep.read(x)
    onPaste(x.kind === 'link' ? d.url : d.text)
    m.close()
    app.ui.toast('Pasted from Keep')
  })
  return m
}

/** Versions: save the note as it is now; open one as a copy or restore it (undo puts it back). */
export function versionsWindow(app, versions, { note, onRestore, onCopy }) {
  let list = null
  const view = () => html`
    <form class="row" data-ver-form><input class="field grow" name="name" maxlength="100" placeholder="Name this version, e.g. Before the rewrite"><button class="btn primary">${icon('plus')}Save version</button></form>
    <div class="ver-list">${!list ? html`<p class="muted">Loading…</p>` : !list.length ? html`<p class="muted">No versions yet. Save one before a big change.</p>`
      : list.map((v) => html`<div class="ver-row" data-id="${v.id}"><span class="grow"><strong>${v.name}</strong><small class="muted">${when(v.t)} · ${v.here && v.cloud ? 'this device + your account' : v.cloud ? 'your account' : 'this device'}</small></span>
        <button type="button" class="btn ghost sm" data-copy>Open as copy</button><button type="button" class="btn soft sm" data-restore>Restore</button><button type="button" class="icon-btn" data-del title="Delete">${icon('trash')}</button></div>`)}</div>
    ${app.store.get().auth.user ? '' : html`<p class="muted small">Kept on this device. Sign in to keep versions in your account too.</p>`}`
  const m = app.ui.modal(view(), { title: 'Versions', className: 'wide' })
  const refresh = async () => { list = await versions.list(note.id); m.set(view()) }
  refresh()
  m.el.addEventListener('submit', async (e) => {
    e.preventDefault()
    const btn = e.target.querySelector('button')
    await app.ui.busy(btn, async () => {
      const r = await versions.save(note.id, { title: note.title, body: note.body }, e.target.name.value)
      app.ui.toast(r.tooBig ? 'Saved on this device only: too big for your account' : 'Version saved')
      await refresh()
    })
  })
  m.el.addEventListener('click', async (e) => {
    const row = e.target.closest('[data-id]')
    const v = row && list.find((x) => x.id === row.dataset.id)
    if (!v) return
    if (e.target.closest('[data-copy]')) { const d = await versions.load(note.id, v); m.close(); return onCopy(d, v.name) }
    if (e.target.closest('[data-restore]')) {
      if (!(await app.ui.confirm({ title: 'Restore this version?', message: `The note goes back to “${v.name}”. Undo puts it back.`, ok: 'Restore', danger: false }))) return
      const d = await versions.load(note.id, v)
      m.close()
      onRestore(d)
      return app.ui.toast(`Restored “${v.name}”`)
    }
    if (e.target.closest('[data-del]')) {
      if (await app.ui.confirm({ title: 'Delete this version?', message: `“${v.name}” goes for good. The note itself doesn’t change.` })) { await versions.remove(note.id, v); refresh() }
    }
  })
  return m
}

/** The view-only link: create, copy, update, stop. */
export function linkWindow(app, links, { note, onShare }) {
  if (!app.store.get().auth.user) return signInFirst(app, 'View-only link', 'Sign in first: the link is published from your account.')
  let share = note.share
  const view = () => (share ? html`
      <p class="muted">Anyone with this link can read the note, but not change it. It shows the note as it was when you last updated the link (${when(share.t)}).</p>
      <div class="row"><input class="field grow mono" readonly value="${links.url(share.id)}"><button type="button" class="btn soft" data-copy>${icon('copy')}Copy</button></div>
      <div class="modal-foot"><button type="button" class="btn ghost" data-stop>Stop sharing</button><button type="button" class="btn primary" data-pub>Update to the latest</button></div>`
    : html`<p class="muted">Make a link anyone can open to read this note, without changing it. It’s a snapshot: update the link after you make changes.</p>
      <div class="modal-foot"><button type="button" class="btn primary" data-pub>${icon('link')}Create link</button></div>`)
  const m = app.ui.modal(view(), { title: 'View-only link' })
  m.el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-copy]')) return navigator.clipboard.writeText(links.url(share.id)).then(() => app.ui.toast('Link copied'), () => app.ui.toast('Couldn’t copy', { kind: 'error' }))
    const pub = e.target.closest('[data-pub]')
    if (pub) {
      await app.ui.busy(pub, async () => {
        const r = await links.publish(share?.id || null, { title: note.title, body: note.body }, note.title || 'Untitled note')
        share = { id: r.id, t: Date.now() }
        await onShare(share)
        m.set(view())
        app.ui.toast('Link ready')
      })
    }
    if (e.target.closest('[data-stop]')) {
      if (!(await app.ui.confirm({ title: 'Stop sharing?', message: 'The link stops working for everyone. You can make a new one later.', ok: 'Stop sharing' }))) return
      await links.stop(share.id)
      share = null
      await onShare(null)
      m.set(view())
      app.ui.toast('Sharing stopped')
    }
  })
  return m
}
