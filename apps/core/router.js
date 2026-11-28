/**
 * Router: modules add their own routes; the router puts the matching view
 * into the page container and keeps state.route up to date.
 *
 *   app.router.add('/notes/:id', {
 *     title: (p) => 'Note',
 *     auth: true,                                   // signed-in only (else the 'signin' route, or home)
 *     view: (params, app) => html`<div id="note"></div>`,
 *     mount: (el, params, app) => region(...),      // after it's on the page; return a cleanup function
 *   })
 *
 * Modes (config.router.mode):
 *   'hash' (default) — #/notes/42. Works on any static host, no rewrites needed.
 *   'path'           — /notes/42. Needs the host to send every path to index.html
 *                      (serve.json for `npx serve`, _redirects / netlify.toml for Netlify).
 * Links: <a href="#/notes/42"> in hash mode; <a href="/notes/42" data-link> in path mode.
 */

const compile = (pattern) => {
  const keys = []
  const re = new RegExp('^' + pattern.replace(/\/$/, '').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\\?\/:(\w+)/g, (_, k) => (keys.push(k), '/([^/]+)')).replace(/\*$/, '.*') + '/?$')
  return (path) => { const m = re.exec(path); return m && Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) }
}

export function createRouter(app, { mode = 'hash', base = '' } = {}) {
  const routes = []
  let cleanup = null
  let container = null
  const current = () => {
    if (mode === 'hash') return (location.hash.replace(/^#/, '').split('?')[0] || '/').replace(/\/+/g, '/')
    let p = location.pathname
    if (base && p.startsWith(base)) p = p.slice(base.length)
    return (p.replace(/\/+/g, '/').replace(/(.)\/$/, '$1')) || '/'
  }
  const match = (path) => {
    for (const r of routes) { const params = r.test(path); if (params) return { route: r, params } }
    return null
  }
  const show = () => {
    const path = current()
    let m = match(path) || match('*')
    if (!m) { console.warn(`No route for ${path}`); return }
    const user = app.store.get().auth?.user
    if (m.route.auth && !user && app.store.get().auth?.ready) {
      const s = match('/signin')
      if (s) m = s
      else { app.ui?.toast?.('Sign in to open that page'); return go('/') }
    }
    cleanup?.()
    cleanup = null
    app.store.set({ route: { path, name: m.route.pattern, params: m.params } })
    const r = m.route
    document.title = [typeof r.title === 'function' ? r.title(m.params, app) : r.title, app.config.name].filter(Boolean).join(' · ')
    if (container && r.view) {
      container.innerHTML = String(r.view(m.params, app) ?? '')
      const c = r.mount?.(container.firstElementChild || container, m.params, app)
      cleanup = typeof c === 'function' ? c : null
      container.dispatchEvent(new CustomEvent('route', { detail: { path } }))
    }
  }
  const go = (path, { replace = false } = {}) => {
    if (mode === 'hash') {
      const h = '#' + path
      if (replace) { history.replaceState(null, '', h); return show() }
      if (location.hash === h) return show()
      location.hash = h // the hashchange listener shows it
      return
    }
    history[replace ? 'replaceState' : 'pushState'](null, '', base + path)
    show()
  }
  return {
    mode,
    /** add(pattern, { view, mount, title, auth }) — '*' is the "not found" route. */
    count: () => routes.length,
    add(pattern, def) { routes.push({ pattern, test: pattern === '*' ? () => ({}) : compile(pattern), ...def }); routes.sort((a, b) => (a.pattern === '*') - (b.pattern === '*')) },
    go,
    href: (path) => (mode === 'hash' ? '#' + path : base + path),
    current,
    /** Starts listening; views go into the container element. */
    start(el) {
      container = typeof el === 'string' ? document.querySelector(el) : el
      if (mode === 'hash') addEventListener('hashchange', show)
      else {
        addEventListener('popstate', show)
        document.addEventListener('click', (e) => {
          const a = e.target.closest?.('a[data-link]')
          if (!a || e.ctrlKey || e.metaKey || e.shiftKey || a.target) return
          e.preventDefault()
          go(a.getAttribute('href').replace(base, ''))
        })
      }
      show()
    },
    /** Shows the current route again (after signing in, for example). */
    refresh: show,
  }
}
