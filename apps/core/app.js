/**
 * The app: one store, the actions and keys, the router, the UI helpers, and
 * the modules that add features to it. Nothing goes on `window` (unless
 * config.debug is on: then window.app is there for the console).
 *
 * A module is a plain object:
 *
 *   export default {
 *     name: 'notes',
 *     needs: ['auth'],                 // set up after these (optional)
 *     state: { notes: [] },            // its part of the starting state (optional)
 *     setup(app) {                     // add routes, actions, keys, services; return its API (optional)
 *       app.router.add('/notes', { view, mount })
 *       app.actions.add({ 'note.add': () => … })
 *       return { count: () => app.store.get().notes.length }
 *     },
 *     start(app) { … },                // after every module is set up (optional)
 *   }
 *
 * Other modules reach its API with app.use('notes').
 */
import { createStore } from './store.js'
import { createActions, createBus, createKeys } from './events.js'
import { createRouter } from './router.js'
import { createUi } from './ui.js'

export function createApp({ config = {}, modules = [] } = {}) {
  const app = {
    config,
    store: createStore({ route: null }),
    bus: createBus(),
    apis: new Map(),
    /** The API a module returned from setup(). */
    use(name) {
      if (!app.apis.has(name)) throw new Error(`Module "${name}" isn't loaded (add it to the modules list in main.js)`)
      return app.apis.get(name)
    },
    has: (name) => app.apis.has(name),
  }
  app.ui = config.ui || createUi() // an app can bring its own look (toast, confirm, modal, busy)
  app.actions = createActions(app, { prefix: config.attrPrefix || '' })
  app.keys = createKeys(app)
  app.router = createRouter(app, config.router)

  // Set up in dependency order ("needs"), each once.
  const byName = new Map(modules.map((m) => [m.name, m]))
  const order = [], seen = new Set()
  const visit = (m, trail = []) => {
    if (seen.has(m.name)) return
    if (trail.includes(m.name)) throw new Error(`Modules need each other in a circle: ${[...trail, m.name].join(' → ')}`)
    for (const n of m.needs || []) { const d = byName.get(n); if (!d) throw new Error(`Module "${m.name}" needs "${n}", which isn't in the modules list`); visit(d, [...trail, m.name]) }
    seen.add(m.name)
    order.push(m)
  }
  modules.forEach((m) => visit(m))

  app.start = (container = config.container || '#page') => {
    app.store.batch(() => { for (const m of order) if (m.state) app.store.set(m.state) })
    for (const m of order) app.apis.set(m.name, m.setup?.(app) ?? {})
    for (const m of order) m.start?.(app)
    // An app without pages (an editor that owns its screen) never starts the router.
    if (container !== null && app.router.count() > 0) app.router.start(container)
    if (config.debug) window.app = app
    return app
  }
  return app
}
