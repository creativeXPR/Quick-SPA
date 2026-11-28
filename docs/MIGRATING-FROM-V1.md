# From v1 to v2

v1 (on `main`) had six classes under `apps/bundles/`. v2 keeps the same spirit (vanilla ES modules, HTML in template strings, no build) and reorganises it so a big app stays maintainable.

| v1 | v2 |
|---|---|
| `pages/index.html` entry | `index.html` at the root. Hash routing needs no rewrites, and the service worker covers the whole app. |
| `App` class with `state` + `setState` (nothing was told about changes) | `createApp` + **one store** with `select` / `region`: views redraw when their slice changes. |
| `Pages` class with every template in one object | **Modules**: each feature adds its own routes (`router.add`) in its own folder. |
| `Router` (path only, fixed list in config) | Routes come from modules, with `:params` and auth-only routes; **hash** (default) or **path** mode. |
| `document.addEventListener` per form in `main.js` | **Actions**: `data-act`, `data-on-input`, `data-on-change` and `data-on-submit`, plus `app.keys`. |
| `window.firebase`, `window.utilities`, `window.app` | No globals (`window.app` only with `config.debug`). |
| `firebase-service.js` (Firebase 10, eager) | `services/firebase.js`: Firebase 13, loaded on demand, App Check, named databases. |
| `auth.js` (email/password, localStorage session) | `services/auth.js`: Google sign-in, state in the store. |
| `utilities.js` (fetch, messages, DOM helpers) | `services/http.js` (fetch) and `core/ui.js` (toast, confirm, modal, busy). |
| — | **New:** local-first sync, Keep, versions, view-only links, offline + updates, undo/redo, tests, an optional bundle. |

## Moving a v1 app

1. Copy `apps/core`, `apps/services`, `apps/main.js` and `index.html` from v2.
2. Move `appConfig` into `apps/config.js` (`config.name`, `router`, `firebase.options`).
3. Turn each v1 page template into a module: `router.add(path, { view: () => html\`…\` })`. Use `html` instead of `/* html */` strings, because it escapes values for you.
4. Replace `document.querySelector('#x').value` reads in handlers with actions (`data-on-submit` gives you `form`).
5. Replace `this.state` / `setState` with `app.store`, and repaint parts with `region`.
6. Add tests as you go (`tests/`), then run `npm test`.
