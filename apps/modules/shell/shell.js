/**
 * The frame around every page: the top bar (name, links, the cloud pill, the
 * theme switch), the sync window and the "not found" page.
 */
import { html, region } from '../../core/view.js'
import { icon } from '../../core/icons.js'

const THEME = 'spa:theme'
const pillState = (s) => {
  if (!s.auth.cloud) return 'none'
  if (!s.auth.user) return 'off'
  if (!s.online) return 'offline'
  const all = Object.values(s.sync || {})
  if (all.some((x) => x.error)) return 'error'
  if (all.some((x) => x.busy > 0)) return 'busy'
  return 'ok'
}
const TIPS = { off: 'Sign in to keep your work in sync on every device', busy: 'Syncing…', offline: 'Offline: changes sync when you are back online', ok: 'Everything is synced', error: 'Sync problem' }

export default {
  name: 'shell',
  needs: ['auth'],
  state: { ui: { theme: localStorage.getItem(THEME) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') } },
  setup(app) {
    const { router, store, actions, keys, ui } = app
    const links = [] // other modules add theirs with app.use('shell').link(...)
    store.select((s) => s.ui.theme, (t) => { document.documentElement.dataset.theme = t; localStorage.setItem(THEME, t) })

    const syncWindow = () => {
      const s = store.get()
      const u = s.auth.user
      const m = ui.modal(u
        ? html`<div class="who">${u.photo ? html`<img src="${u.photo}" alt="" referrerpolicy="no-referrer">` : ''}<div><strong>${u.name || 'Signed in'}</strong><small>${u.email}</small></div></div>
            <p class="muted">${TIPS[pillState(s)] || ''}. Changes sync a moment after you make them.</p>
            <div class="modal-foot"><button type="button" class="btn ghost" data-act="auth.signOut" data-close>Sign out</button><button type="button" class="btn primary" data-act="sync.now">${icon('refresh')}Sync now</button></div>`
        : html`<p class="muted">Sign in with Google to keep your work on every device you use. It stays on this device too, and keeps working offline.</p>
            <div class="modal-foot"><button type="button" class="btn primary" data-act="auth.signIn">${icon('cloud')}Sign in with Google</button></div>`,
      { title: u ? 'Sync' : 'Sync your work', onClose: () => off?.() })
      // Signing in or out from here closes it.
      const off = store.select((x) => x.auth.user?.uid, () => m.close(), { now: false })
    }

    actions.add({
      'ui.theme': () => store.update('ui.theme', (t) => (t === 'dark' ? 'light' : 'dark')),
      'ui.sync': syncWindow,
      'sync.now': async ({ el }) => { await ui.busy(el, async () => { for (const api of app.apis.values()) await api.syncNow?.() }); ui.toast('Synced') },
    })
    keys.add('shift+d', () => app.actions.run('ui.theme'), { label: 'Light / dark' })

    router.add('*', { title: 'Not found', view: () => html`<section class="page narrow"><h1>Nothing here</h1><p class="muted">That page doesn’t exist (any more).</p><a class="btn soft" href="${router.href('/')}">Go home</a></section>` })

    return {
      /** link({ path, label }) adds a top bar link. */
      link: (l) => links.push(l),
      start() {
        const top = document.querySelector('#top')
        if (!top) return
        region(top, store, (s) => ({ route: s.route?.path, auth: s.auth, theme: s.ui.theme, pill: pillState(s) }), (v) => html`
          <a class="brand" href="${router.href('/')}"><span class="logo">${icon('spark')}</span>${app.config.name}</a>
          <nav>${links.map((l) => html`<a href="${router.href(l.path)}" class="${v.route === l.path || v.route?.startsWith(l.path + '/') ? 'on' : ''}">${l.label}</a>`)}</nav>
          <span class="sp"></span>
          ${v.pill === 'none' ? '' : html`<button type="button" class="cloud-pill" data-state="${v.pill}" data-act="ui.sync" title="${TIPS[v.pill]}">
            ${v.auth.user ? html`${v.auth.user.photo ? html`<img src="${v.auth.user.photo}" alt="" referrerpolicy="no-referrer">` : html`<span class="av">${(v.auth.user.name || v.auth.user.email || '?')[0].toUpperCase()}</span>`}${icon(v.pill === 'offline' ? 'cloudOff' : v.pill === 'error' ? 'alert' : v.pill === 'busy' ? 'refresh' : 'cloudCheck')}`
              : html`${icon('cloud')}<span>Sign in to sync</span>`}</button>`}
          <button type="button" class="icon-btn" data-act="ui.theme" title="Light / dark (Shift D)" aria-label="Light or dark">${icon(v.theme === 'dark' ? 'sun' : 'moon')}</button>`,
        { equal: (a, b) => a.route === b.route && a.auth === b.auth && a.theme === b.theme && a.pill === b.pill })
      },
    }
  },
  start(app) { app.use('shell').start() },
}
