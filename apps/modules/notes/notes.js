/**
 * Notes: the example feature. Copy this folder to start your own.
 * It shows every part working together:
 *   - its own state (notes.list, notes.open) and views that redraw per region;
 *   - actions for clicks and typing, keyboard shortcuts;
 *   - local-first storage with cloud sync (services/sync.js);
 *   - undo / redo for the open note (createHistory);
 *   - Keep, named versions and a view-only link (services/cloud-extras.js);
 *   - "are you sure?" before deleting, busy buttons, toasts.
 */
import { html, region } from '../../core/view.js'
import { createHistory } from '../../core/store.js'
import { icon } from '../../core/icons.js'
import { localCollection, newId } from '../../services/local-db.js'
import { createSync } from '../../services/sync.js'
import { createKeep, createLinks, createVersions } from '../../services/cloud-extras.js'
import { keepWindow, linkWindow, versionsWindow } from './windows.js'

const when = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export default {
  name: 'notes',
  needs: ['auth', 'shell'],
  state: { notes: { list: null, open: null, saving: '' } },
  setup(app) {
    const { store, router, actions, keys, ui, bus } = app
    const sync = createSync(app, { kind: 'notes', local: localCollection(app.config.id, 'notes') })
    const docs = sync.local
    const keep = createKeep(app)
    const versions = createVersions(app, { kind: 'notes' })
    const links = createLinks(app)
    const history = createHistory(store, 'notes.open')
    app.use('shell').link({ path: '/notes', label: 'Notes' })

    const load = async () => store.update('notes.list', await docs.all())
    const openNote = () => store.get().notes.open
    const clean = ({ rev, ...n }) => n // rev only redraws the fields; it isn't stored
    let saveT = null
    const save = () => {
      clearTimeout(saveT)
      store.update('notes.saving', 'saving')
      saveT = setTimeout(async () => {
        const n = openNote()
        if (!n) return
        await docs.put(clean(n))
        store.update('notes.saving', 'saved')
        load()
      }, 500)
    }
    bus.on('sync:arrived', async ({ kind, ids }) => {
      if (kind !== 'notes') return
      await load()
      const n = openNote()
      if (n && ids.includes(n.id)) {
        const fresh = await docs.get(n.id)
        if (!fresh) { ui.toast('This note was deleted on another device'); return router.go('/notes') }
        if (fresh.title !== n.title || fresh.body !== n.body) { store.update('notes.open', fresh); history.clear(); ui.toast('Updated from your other device') }
      }
    })

    // ── Routes ──
    router.add('/notes', {
      title: 'Notes',
      view: () => html`<section class="page"><div class="page-head"><h1>Notes</h1><button type="button" class="btn primary" data-act="note.new">${icon('plus')}New note</button></div><div id="note-list"></div></section>`,
      mount: (el) => {
        load()
        return region('#note-list', store, (s) => s.notes.list, (list) => (!list ? html`<p class="muted">Loading…</p>`
          : !list.length ? html`<div class="empty">${icon('note', 28)}<strong>No notes yet</strong><span class="muted">Your notes stay on this device, and sync when you sign in.</span></div>`
          : html`<div class="cards">${list.map((n) => html`<a class="card" href="${router.href('/notes/' + n.id)}"><strong>${n.title || 'Untitled note'}</strong><span class="muted small">${(n.body || '').slice(0, 120)}</span><small class="muted">${when(n.updated)}</small></a>`)}</div>`))
      },
    })
    router.add('/notes/:id', {
      title: () => openNote()?.title || 'Note',
      view: () => html`<section class="page narrow"><div id="note-bar" class="note-bar"></div><div id="note-edit"></div></section>`,
      mount: (el, { id }) => {
        store.update('notes.open', null)
        docs.get(id).then((n) => {
          if (!n) { ui.toast('That note doesn’t exist (any more)'); return router.go('/notes', { replace: true }) }
          store.update('notes.open', n)
          history.clear()
        })
        const offBar = region('#note-bar', store, (s) => ({ saving: s.notes.saving, h: s.history, has: !!s.notes.open, shared: !!s.notes.open?.share }), (v) => html`
          <a class="btn ghost sm" href="${router.href('/notes')}">${icon('back')}Notes</a>
          <button type="button" class="icon-btn" data-act="note.undo" title="Undo (Ctrl Z)" ${v.h?.canUndo ? '' : 'disabled'}>${icon('undo')}</button>
          <button type="button" class="icon-btn" data-act="note.redo" title="Redo (Ctrl Y)" ${v.h?.canRedo ? '' : 'disabled'}>${icon('redo')}</button>
          <span class="muted small">${v.saving === 'saving' ? 'Saving…' : v.saving === 'saved' ? 'Saved' : ''}</span>
          <span class="sp"></span>
          <button type="button" class="icon-btn" data-act="note.keep" title="Keep: things to paste into any note">${icon('bookmark')}</button>
          <button type="button" class="icon-btn" data-act="note.versions" title="Versions">${icon('history')}</button>
          <button type="button" class="icon-btn${v.shared ? ' on' : ''}" data-act="note.link" title="View-only link">${icon('link')}</button>
          <button type="button" class="icon-btn danger" data-act="note.delete" title="Delete this note" ${v.has ? '' : 'disabled'}>${icon('trash')}</button>`,
        { equal: (a, b) => a.saving === b.saving && a.h === b.h && a.has === b.has && a.shared === b.shared })
        // The fields redraw only when another note opens (or undo/redo), never while you type.
        const offEdit = region('#note-edit', store, (s) => s.notes.open && s.notes.open.id + ':' + (s.notes.open.rev || 0), () => {
          const n = openNote()
          return !n ? html`<p class="muted">Loading…</p>` : html`
            <input id="note-title" class="title-field" data-on-input="note.title" value="${n.title}" placeholder="Title" maxlength="200">
            <textarea id="note-body" class="body-field" data-on-input="note.body" placeholder="Write something…">${n.body}</textarea>`
        })
        return () => { offBar(); offEdit(); clearTimeout(saveT) }
      },
    })
    router.add('/view/:id', {
      title: 'Shared note',
      view: () => html`<section class="page narrow"><div id="view"><p class="muted">Loading…</p></div></section>`,
      mount: (el, { id }) => {
        links.load(id).then((n) => {
          const box = document.querySelector('#view')
          if (!box) return
          box.innerHTML = String(n ? html`<span class="tag">View only</span><h1>${n.title || 'Untitled note'}</h1><p class="view-body">${n.body}</p><p class="muted small">Shared ${when(n.updated)}</p>`
            : html`<h1>This link no longer works.</h1><p class="muted">Ask whoever shared it for a new one.</p>`)
        })
      },
    })

    // ── Actions ──
    const edit = (field, key) => ({ value }) => {
      history.commit(key)
      store.update('notes.open', (n) => ({ ...n, [field]: value }))
      save()
    }
    let rev = 0
    const replaceOpen = (n) => { store.update('notes.open', { ...n, rev: ++rev }); save() } // a new rev redraws the fields
    actions.add({
      'note.new': async () => { const n = await docs.put({ id: newId('n'), title: '', body: '' }); router.go('/notes/' + n.id) },
      'note.title': edit('title', 'title'),
      'note.body': edit('body', 'body'),
      'note.undo': () => { if (history.undo()) replaceOpen(openNote()) },
      'note.redo': () => { if (history.redo()) replaceOpen(openNote()) },
      'note.delete': async () => {
        const n = openNote()
        if (!n || !(await ui.confirm({ title: 'Delete this note?', message: `“${n.title || 'Untitled note'}” goes from every device.` }))) return
        await docs.del(n.id)
        ui.toast('Note deleted')
        router.go('/notes')
      },
      'note.keep': () => keepWindow(app, keep, { onPaste: (text) => { history.commit(); replaceOpen({ ...openNote(), body: (openNote().body ? openNote().body + '\n' : '') + text }) }, current: openNote() }),
      'note.versions': () => versionsWindow(app, versions, { note: openNote(), onRestore: (v) => { history.commit(); replaceOpen({ ...openNote(), title: v.title, body: v.body }) }, onCopy: async (v, name) => { const c = await docs.put({ id: newId('n'), title: `${v.title || 'Untitled'} (${name})`, body: v.body }); router.go('/notes/' + c.id) } }),
      'note.link': () => linkWindow(app, links, { note: openNote(), onShare: async (share) => { const n = { ...openNote() }; if (share) n.share = share; else delete n.share; store.update('notes.open', n); await docs.put(clean(n)) } }),
    })
    const inNote = () => !!openNote()
    keys.add('mod+z', () => app.actions.run('note.undo'), { when: inNote, inFields: true, label: 'Undo' })
    keys.add('mod+shift+z', () => app.actions.run('note.redo'), { when: inNote, inFields: true, label: 'Redo' })
    keys.add('mod+y', () => app.actions.run('note.redo'), { when: inNote, inFields: true })
    keys.add('mod+s', async () => { clearTimeout(saveT); const n = openNote(); if (n) { await docs.put(clean(n)); store.update('notes.saving', 'saved'); ui.toast('Saved') } }, { when: inNote, inFields: true, label: 'Save now' })

    return { syncNow: sync.syncNow, docs, load }
  },
}
