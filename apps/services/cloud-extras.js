/**
 * Keep, named versions and view-only links: the three cloud extras every
 * Quality-Tools-style app has. Each needs the auth module.
 *
 * KEEP — a shelf of things to paste later (text, links, colours, pictures, objects),
 * shared across your apps in one database (config.keep.database, default "suite"):
 *   keeps/{uid}/items/{id} = { kind, app, label, payload (JSON string ≤ 200,000 chars), createdAt }
 *   Kinds with app: null (text, link) show in every app; others only in the app that made them.
 *
 * VERSIONS — users/{uid}/{kind}/{docId}/versions/{vid} = { name, t, data } (under 1 MB),
 *   always also kept on this device.
 *
 * LINKS — shares/{id} = { owner, label, updated, data } + files/{key} = { data }.
 *   Anyone with the id can read one (no listing); only the owner writes.
 *
 * The matching Firestore rules are in docs/firestore.rules.
 */
import { localCollection, newId } from './local-db.js'

const needUser = (auth) => { const u = auth.user(); if (!u) throw new Error('Sign in first'); return u }
const byNewest = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.toMillis?.() ?? Infinity) - (a.createdAt?.toMillis?.() ?? Infinity))

export function createKeep(app, { appId = app.config.id || 'app', database = app.config.keep?.database || 'suite' } = {}) {
  const auth = app.use('auth')
  const col = () => { const f = auth.fb(); return f.fs.collection(f.db(database), 'keeps', needUser(auth).uid, 'items') }
  return {
    appId,
    visible: (x) => !x.app || x.app === appId,
    make: (kind, data, label, shared = kind === 'text' || kind === 'link') => ({ kind, app: shared ? null : appId, label: String(label || 'Untitled').slice(0, 200), payload: JSON.stringify(data) }),
    read: (x) => { try { return JSON.parse(x.payload) } catch { return null } },
    save: async (item) => { const f = auth.fb(); if (item.payload.length > 200000) throw new Error('That’s too big to keep'); return f.fs.addDoc(col(), { ...item, createdAt: f.fs.serverTimestamp() }) },
    rename: async (id, label) => { const f = auth.fb(); return f.fs.updateDoc(f.fs.doc(col(), id), { label: String(label).slice(0, 200) }) },
    remove: async (id) => { const f = auth.fb(); return f.fs.deleteDoc(f.fs.doc(col(), id)) },
    /** Newest first; only this app's kinds and the shared ones. Returns unsubscribe. */
    watch(onChange, onError = () => {}) {
      if (!auth.user()) { onError(new Error('signed-out')); return () => {} }
      const f = auth.fb()
      return f.fs.onSnapshot(col(), (s) => onChange(byNewest(s).filter((x) => !x.app || x.app === appId)), onError)
    },
  }
}

export function createVersions(app, { kind, dbName = app.config.id || 'app' }) {
  const auth = app.use('auth')
  const here = localCollection(dbName, `${kind}-versions`, { index: 'doc' })
  const col = (docId) => { const f = auth.fb(); return f.fs.collection(f.db(), 'users', needUser(auth).uid, kind, docId, 'versions') }
  const cloudOn = () => !!(auth.user() && auth.fb())
  return {
    /** Newest first: { id, name, t, here, cloud } */
    async list(docId) {
      const out = new Map()
      for (const v of (await here.by('doc', docId).catch(() => [])) || []) out.set(v.id, { id: v.id, name: v.name, t: v.t, here: true })
      if (cloudOn()) {
        const f = auth.fb()
        for (const d of (await f.fs.getDocs(col(docId)).catch(() => ({ docs: [] }))).docs) out.set(d.id, { ...(out.get(d.id) || {}), id: d.id, name: d.data().name, t: d.data().t, cloud: true })
      }
      return [...out.values()].sort((a, b) => b.t - a.t)
    },
    /** Saves the document as it is now. Returns { version, where: 'both' | 'here' } */
    async save(docId, doc, name) {
      const v = { id: newId('v'), doc: docId, name: String(name || '').trim() || `Version ${new Date().toLocaleString()}`, t: Date.now(), data: JSON.stringify(doc) }
      await here.put(v)
      if (!cloudOn()) return { version: v, where: 'here' }
      if (v.data.length >= 1000000) return { version: v, where: 'here', tooBig: true }
      const f = auth.fb()
      await f.fs.setDoc(f.fs.doc(col(docId), v.id), { name: v.name, t: v.t, data: v.data })
      return { version: v, where: 'both' }
    },
    async load(docId, v) {
      const l = v.here && (await here.get(v.id).catch(() => null))
      let raw = l?.data
      if (!raw && v.cloud) { const f = auth.fb(); const s = await f.fs.getDoc(f.fs.doc(col(docId), v.id)); raw = s.exists() ? s.data().data : null }
      return raw ? JSON.parse(raw) : null
    },
    async remove(docId, v) {
      if (v.here) await here.del(v.id).catch(() => {})
      if (v.cloud) { const f = auth.fb(); await f.fs.deleteDoc(f.fs.doc(col(docId), v.id)) }
    },
  }
}

export function createLinks(app, { files = null } = {}) {
  const auth = app.use('auth')
  const ref = (id) => { const f = auth.fb(); return f.fs.doc(f.fs.collection(f.db(), 'shares'), id) }
  return {
    /** Publishes (or updates) a snapshot. Returns { id, skipped } (files too big to share). */
    async publish(id, doc, label) {
      const u = needUser(auth), f = auth.fb(), { fs } = f
      id ||= fs.doc(fs.collection(f.db(), 'shares')).id
      const { body, files: fl } = files ? files.split(doc) : { body: doc, files: {} }
      const r = ref(id)
      const had = new Set((await fs.getDocs(fs.collection(r, 'files')).catch(() => ({ docs: [] }))).docs.map((x) => x.id))
      // The link's document first: the files' rule checks who owns it.
      await fs.setDoc(r, { owner: u.uid, label: String(label || 'Untitled').slice(0, 300), updated: Date.now(), data: JSON.stringify(body) })
      let skipped = 0
      const sent = []
      for (const [k, data] of Object.entries(fl)) { if (data.length >= 1000000) { skipped++; continue } sent.push(k); if (!had.has(k)) await fs.setDoc(fs.doc(r, 'files', k), { data }) }
      for (const k of had) if (!sent.includes(k)) await fs.deleteDoc(fs.doc(r, 'files', k)).catch(() => {})
      return { id, skipped }
    },
    /** Anyone (signed out too). null = the link no longer works. */
    async load(id) {
      await auth.ready
      const f = auth.fb()
      if (!f) return null
      const s = await f.fs.getDoc(ref(id)).catch(() => null)
      if (!s?.exists()) return null
      const body = JSON.parse(s.data().data), fl = {}
      if (files) (await f.fs.getDocs(f.fs.collection(ref(id), 'files'))).forEach((x) => { fl[x.id] = x.data().data })
      return { ...(files ? files.join(body, fl) : body), updated: s.data().updated }
    },
    async stop(id) {
      needUser(auth)
      const { fs } = auth.fb()
      for (const x of (await fs.getDocs(fs.collection(ref(id), 'files'))).docs) await fs.deleteDoc(x.ref)
      await fs.deleteDoc(ref(id))
    },
    url: (id) => (app.router.mode === 'hash' ? `${location.origin}${location.pathname}#/view/${id}` : `${location.origin}${app.router.href(`/view/${id}`)}`),
  }
}
