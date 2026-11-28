# Testing

Tests run in a real browser, against the real code. There's nothing to install.

- **`npm test`** runs every test headless in Chrome (or Edge), prints ✓ / ✗, and exits non-zero if one fails. Run it before every release. Outside servers (fonts, Firebase) are blocked while testing, so a slow network never hangs the tests; `NET=1 npm test` lets them through.
- **The test page:** open `tests/index.html` through any local server (`npx serve .`) to watch the tests in a browser.

## Writing tests

```js
// tests/todo.test.js
import { test, expect, until } from './runner.js'

test('adding an item', async () => {
  // drive the real app in a frame (see app.test.js), or test a module's pure functions directly
  expect(1 + 1).toBe(2)
  await until(() => document.querySelector('.done'))   // wait for the DOM or async work
})
```

Add the file to `tests/index.html` (`import './todo.test.js'`).

- `expect(x)` has `toBe`, `toEqual`, `toBeTruthy`, `toBeFalsy`, `toContain` and `toThrow`.
- `until(fn, ms)` waits until `fn()` is truthy (3 s by default).

What's covered today:

- **core.test.js:** the store, undo/redo, html escaping, regions keeping the caret, modules/actions/keys/routes, and confirm.
- **services.test.js:** local storage, auth without a config, and sync while signed out.
- **app.test.js:** the example app end to end. It covers home, new note, typing, undo/redo, saving, delete asking first, versions on the device, signed-out Keep and links, the not-found page and a dead link.

Cloud paths (real sign-in, sync between two devices) need a Firebase project and a person signing in. Check them by hand after setting up the cloud: sign in on two browsers and edit in one.
