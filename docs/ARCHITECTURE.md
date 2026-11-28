# Architecture

Quick SPA v2 is plain JavaScript in ES modules. There's no framework, no build step and no dependencies. Five ideas keep it organised as an app grows:

1. **One store.** All state lives in one object. Views subscribe to the slice they show.
2. **Feature modules.** Each feature is one folder that adds its own routes, actions, keys and state.
3. **Region views.** HTML is written in `html\`\`` template strings, which are escaped by default. A part of the page redraws only when its slice changes.
4. **Actions.** Clicks and typing are wired once at the document through `data-act`, so views never attach listeners.
5. **No globals.** Modules get everything from `app`. `window.app` exists only when `config.debug` is on, for the console.

```
index.html            the page: #top (top bar) and #page (routes), loads apps/main.js
apps/
  main.js             the entry: config + the list of modules
  config.js           your settings (name, router, Firebase, …)
  core/               the framework: you rarely edit these
    app.js            createApp: store, actions, keys, router, ui, module loading
    store.js          createStore, setIn/getIn, createHistory (undo/redo)
    view.js           html``, raw(), region(), paint()
    events.js         actions (data-act / data-on-input / data-on-change / data-on-submit), keys, bus
    router.js         routes added by modules; hash or path mode
    ui.js             toast, confirm ("are you sure?"), modal, busy buttons
    icons.js          a few outline icons
  services/           optional building blocks
    auth.js           a module: Google sign-in (state.auth)
    offline.js        a module: service worker, update toast, online state
    firebase.js       loads Firebase on demand (App Check, Auth, Firestore)
    local-db.js       IndexedDB collections (local-first documents)
    sync.js           local-first cloud sync for one kind of document
    cloud-extras.js   Keep, named versions, view-only links
    http.js           your own API (fetch with timeout and readable errors)
  modules/            your features (shell, home and the notes example)
styles/               base (tokens, light/dark), components, pages
sw.js                 offline support (bump VERSION per release)
tests/                the browser test runner and tests (npm test)
scripts/              test.mjs (headless Chrome), bundle.mjs (optional one-file release)
```

## A module

```js
// apps/modules/todo/todo.js
import { html, region } from '../../core/view.js'

export default {
  name: 'todo',
  needs: ['shell'],                       // set up after these
  state: { todo: { items: [] } },         // its slice of the starting state
  setup(app) {
    const { store, router, actions, keys, ui } = app
    app.use('shell').link({ path: '/todo', label: 'To do' })

    router.add('/todo', {
      title: 'To do',
      view: () => html`<section class="page"><h1>To do</h1><form data-on-submit="todo.add"><input name="t" class="field"></form><ul id="todo"></ul></section>`,
      mount: () => region('#todo', store, (s) => s.todo.items, (items) => items.map((t, i) => html`
        <li>${t} <button data-act="todo.remove" data-i="${i}">✕</button></li>`)),   // the returned dispose runs on leaving
    })

    actions.add({
      'todo.add': ({ form, el }) => { const t = form.get('t').trim(); if (t) store.update('todo.items', (a) => [...a, t]); el.reset() },
      'todo.remove': async ({ data }) => {
        if (await ui.confirm({ title: 'Remove it?' })) store.update('todo.items', (a) => a.filter((_, i) => i !== +data.i))
      },
    })
    keys.add('mod+k', () => router.go('/todo'), { label: 'Open To do' })
    return { count: () => store.get().todo.items.length }   // other modules: app.use('todo').count()
  },
}
```

Then add one line to `apps/main.js`: `import todo from './modules/todo/todo.js'`, and put `todo` in the modules list.

## Rules that keep it maintainable

- **Change state through the store** (`store.set`, `store.update`), and never mutate it in place: `setIn` copies only the path it changes. That's what lets `select` and `region` know what changed.
- **Each module owns its slice** (`state.todo`). Other modules read it, but change it through the owner's actions or API.
- **Views are functions of state.** A region's render returns `html\`\``. Use `mount` / `after` for things like canvases or measuring.
- **Text fields keep their caret** if they have an `id` (or `data-keep`) when their region redraws. For an editor's fields, select something that doesn't change while you type (see the notes example's `rev`).
- **Every destructive action asks first** (`ui.confirm`), and every slow button is busy (`ui.busy`). Actions that throw show a toast.
- **Add a test** for each module (tests/). `npm test` runs them headless before you release.

## Undo and redo

`createHistory(store, 'notes.open')` keeps snapshots of one part of the state. Call `history.commit(key)` **before** a change. Changes with the same key within 0.7 s are one step (typing, dragging). `state.history.canUndo` / `canRedo` drive the buttons.

## Living next to older code

- `config.attrPrefix: 'qs-'` makes the framework listen to `data-qs-act`, `data-qs-on-input` and so on, so it doesn't clash with older code that already uses `data-act`.
- `config.ui` lets an app bring its own `toast` / `confirm` / `modal` / `busy`, so it keeps its own look.
- An app with no routes (an editor that owns its screen) never starts the router.

## Routing

Modules add routes: `router.add('/notes/:id', { view, mount, title, auth })`, and `'*'` is the "not found" page.

- **Hash mode** (the default) works on any static host: `#/notes/42`.
- **Path mode** gives clean URLs (`/notes/42`), but the host must send every path to `index.html`. `serve.json` handles that for `npx serve`, and `_redirects` / `netlify.toml` for Netlify.
- Links are `href="${router.href('/notes')}"`, plus `data-link` in path mode.
