# Cloud: sign-in, sync, Keep, versions, links

Without a Firebase config, the app works fully on the device. Documents live in IndexedDB, and the cloud pill and the sign-in buttons simply don't appear. Add a config and you get the following.

| Piece | File | What it does |
|---|---|---|
| Sign-in | `services/auth.js` (module) | Google sign-in. It starts without waiting on the sign-in domain, falls back to a redirect when popups are blocked, and keeps `state.auth` up to date. |
| Sync | `services/sync.js` | Local-first sync of one kind of document. It's live across devices, works offline, keeps conflict copies and syncs deletes. |
| Keep | `services/cloud-extras.js` `createKeep` | A shelf of things to paste later, shared across your apps. |
| Versions | `createVersions` | Named snapshots, kept on the device and in your account. |
| Links | `createLinks` | View-only snapshots anyone with the link can open. |
| Cloud pill | `modules/shell` | "Sign in to sync", or your picture with the sync state. Opens Sync now and Sign out. |

## Set up

1. **Create a Firebase project** (or use one you have) and add a **web app**. Copy its config into `apps/config.js` → `firebase.options`.
2. **Authentication:** enable **Google**. Add your domains under *Authorised domains*.
3. **Firestore:** create a database (a named one per app is tidy) and set `firebase.database` to its name.
4. **App Check (recommended):**
   - create a reCAPTCHA Enterprise key for your domains and register the web app in App Check with it;
   - put the site key in `firebase.recaptchaKey`;
   - for localhost, register a debug token and put it in `appCheckDebugToken` in a local copy only. **Never commit it.**
5. **Rules:**
   - deploy `docs/firestore.rules` to your app's database;
   - deploy `docs/firestore.keep.rules` to the shared Keep database (`keep.database`, default `suite`);
   - with the Firebase CLI, `firebase.json` looks like this:
   ```json
   { "firestore": [
       { "database": "my-app", "rules": "docs/firestore.rules" },
       { "database": "suite", "rules": "docs/firestore.keep.rules" } ] }
   ```

## Sync a kind of document

```js
import { localCollection } from '../../services/local-db.js'
import { createSync } from '../../services/sync.js'

const sync = createSync(app, { kind: 'notes', local: localCollection(app.config.id, 'notes') })
const docs = sync.local            // put/del through this: it tells the cloud
await docs.put({ id, title, body })
app.bus.on('sync:arrived', ({ kind, ids }) => { /* reload lists; refresh the open document */ })
return { syncNow: sync.syncNow }   // the top bar's "Sync now" calls every module's syncNow
```

**How it decides** (per document, by content, not by clock):

- If only one side changed, that side wins.
- If both changed, the newer one wins and the other is kept as "(conflict copy)".
- If a document was deleted on another device, it's removed here too, unless it changed here since; then it goes back up.

**Big data** (pictures as data URLs): pass `files: { split, join }`. Each file is then its own small document, which keeps the main document under Firestore's 1 MB limit. Files of 1 MB or more stay on the device, and a toast says so.

## The data layout

```
<your database>
  users/{uid}/{kind}/{id}            = { label, updated, hash, data (JSON), files [] }
  users/{uid}/{kind}/{id}/files/{k}  = { data }
  users/{uid}/{kind}/{id}/versions/{v} = { name, t, data }
  shares/{id}                        = { owner, label, updated, data }   (+ files/{k})
<keep database, default "suite">
  keeps/{uid}/items/{id}             = { kind, app, label, payload, createdAt }
```
