# Quick SPA v2

A template for single page apps in **plain JavaScript**, built so a big app stays easy to change. It has no framework, no build step and no dependencies.

- **One store, feature modules, region views.** Each feature is one folder, and a part of the page redraws only when its own state changes.
- **Safe HTML by default.** `html\`\`` escapes every value, so a stray `<` can't break the page.
- **Actions and keys** are wired once (`data-act="note.delete"`), and errors show as toasts instead of breaking the app.
- **Undo / redo** for any part of the state.
- **Cloud, when you want it:** Google sign-in, local-first sync, conflict copies, Keep, named versions and view-only links (Firebase 13 with App Check, loaded on demand). With no config, everything works on the device.
- **Works offline**, and offers updates without reloading on its own.
- **Tests** run headless in Chrome with `npm test`.
- **Optional one-file release** with `npm run bundle`.

## Start

1. Click **Use this template** on GitHub (see docs/GITHUB_TEMPLATE_SETUP.md), or clone it.
2. Run `npx serve .` and open the address it prints. It opens on Home, and **Notes** is the example feature.
3. Edit `apps/config.js` (name, id, router mode, Firebase).
4. Make your first feature: copy `apps/modules/notes/` or follow the module example in **docs/ARCHITECTURE.md**, then add it to `apps/main.js`.
5. Run `npm test` before every release. Run `npm run bundle` if you want one minified file (deploy `dist/`).

## Files

```
index.html     apps/main.js (config + modules)     apps/config.js
apps/core/     store · view · events · router · ui · app       (the framework)
apps/services/ auth · offline · firebase · local-db · sync · cloud-extras · http
apps/modules/  shell (top bar, cloud pill) · home · notes (the example)
styles/        base (light/dark tokens) · components · pages
sw.js          offline (bump VERSION per release)
tests/         runner + tests          scripts/  test.mjs · bundle.mjs
docs/          ARCHITECTURE · CLOUD (+ firestore rules) · TESTING · MIGRATING-FROM-V1 · GITHUB_TEMPLATE_SETUP
```

## Read next

- **docs/ARCHITECTURE.md:** how the parts fit, a complete module, and the rules that keep it maintainable.
- **docs/CLOUD.md:** sign-in, sync, Keep, versions and links: setup and data layout.
- **docs/TESTING.md:** writing and running tests.
- **docs/MIGRATING-FROM-V1.md:** what changed from v1 (on `main`), and how to move a v1 app.

## Tips

- HTML highlighting inside `html\`\``: install the VS Code extension in `vscode-extension/` (right-click the .vsix → Install Extension VSIX).
- `template/templates.py` has ready-made page designs to start from.
- Routing: hash mode (the default) works on any static host. Path mode (clean URLs) needs `serve.json` (local) or `_redirects` / `netlify.toml` (Netlify), all included.
