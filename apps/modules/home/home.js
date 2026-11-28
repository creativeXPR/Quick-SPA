/** The home page: what the app is, and the one next step. */
import { html } from '../../core/view.js'
import { icon } from '../../core/icons.js'

export default {
  name: 'home',
  needs: ['shell'],
  setup(app) {
    app.use('shell').link({ path: '/', label: 'Home' })
    app.router.add('/', {
      title: 'Home',
      view: () => html`<section class="page narrow home">
        <span class="hero-ic">${icon('spark', 28)}</span>
        <h1>${app.config.name}</h1>
        <p class="lead">A modular starting point: one store, feature modules, views that redraw only what changed,
          sign-in and cloud sync, Keep, versions, view-only links, offline support and tests.</p>
        <a class="btn primary" href="${app.router.href('/notes')}">${icon('note')}Open the notes example</a>
        <p class="muted small">Everything you see is built from modules in <code>apps/modules/</code>. Read docs/ARCHITECTURE.md to make your own.</p>
      </section>`,
    })
    return {}
  },
}
