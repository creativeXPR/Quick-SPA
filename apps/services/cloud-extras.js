/**
 * Keep, named versions and view-only links: the three cloud extras every
 * Quality-Tools-style app has. Each needs the auth module.
 *
 * KEEP — a shelf of things to paste later (text, links, colours, pictures, objects),
 * shared across your apps in one database (config.keep.database, default "suite"):
 *   keeps/{uid}/items/{id} = { kind, app, label, payload (JSON string ≤ 200,000 chars), createdAt }
 *   Shared kinds (text, link, color by default) are saved with app: null and show in every app (a
 *   colour kept before it was shared still shows everywhere). Other kinds show only in the app that
 *   made them, and in its family (`family`: apps built on the same model that read each other's
 *   items, e.g. ['quickdesign', 'motionview']).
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

export function createKeep(app, { appId = app.config.id || 'app', database = app.config.keep?.database || 'suite', family = [], sharedKinds = ['text', 'link', 'color'] } = {}) {
  const auth = app.use('auth')
  const fam = new Set([appId, ...family]), shared = new Set(sharedKinds)
  const visible = (x) => !x.app || fam.has(x.app) || shared.has(x.kind)
  const col = () => { const f = auth.fb(); return f.fs.collection(f.db(database), 'keeps', needUser(auth).uid, 'items') }
  // Kept colours, live, for colour pickers (newest first).
  let colours = [], unsubColours = null
  app.store.select((s) => s.auth.user?.uid, (uid) => {
    unsubColours?.(); unsubColours = null; colours = []
    const f = auth.fb()
    if (!uid || !f) return
    unsubColours = f.fs.onSnapshot(f.fs.query(col(), f.fs.where('kind', '==', 'color')), (snap) => {
      colours = byNewest(snap).map((x) => { try { return JSON.parse(x.payload).hex } catch { return null } }).filter(Boolean)
      app.bus.emit('keep:colours', colours)
    }, () => {})
  })
  return {
    colours: () => colours,
    /** Change a kept item's label and/or payload in place. */
    update: async (id, { label, payload } = {}) => { const f = auth.fb(), o = {}; if (label != null) o.label = String(label).slice(0, 200); if (payload != null) o.payload = payload; return f.fs.updateDoc(f.fs.doc(col(), id), o) },
    appId,
    family: [...fam],
    visible,
    make: (kind, data, label, everywhere = shared.has(kind)) => ({ kind, app: everywhere ? null : appId, label: String(label || 'Untitled').slice(0, 200), payload: JSON.stringify(data) }),
    read: (x) => { try { return JSON.parse(x.payload) } catch { return null } },
    save: async (item) => { const f = auth.fb(); if (item.payload.length > 200000) throw new Error('That’s too big to keep'); return f.fs.addDoc(col(), { ...item, createdAt: f.fs.serverTimestamp() }) },
    rename: async (id, label) => { const f = auth.fb(); return f.fs.updateDoc(f.fs.doc(col(), id), { label: String(label).slice(0, 200) }) },
    remove: async (id) => { const f = auth.fb(); return f.fs.deleteDoc(f.fs.doc(col(), id)) },
    /** Newest first; this app's (and its family's) kinds and the shared ones. Returns unsubscribe. */
    watch(onChange, onError = () => {}) {
      if (!auth.user()) { onError(new Error('signed-out')); return () => {} }
      const f = auth.fb()
      return f.fs.onSnapshot(col(), (s) => onChange(byNewest(s).filter(visible)), onError)
    },
  }
}

export function createVersions(app, { kind, dbName = app.config.id || 'app' }) {
  // (.cloud = the account part alone, for an app that keeps its own local copies)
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
    cloud: {
      list: async (docId) => { const f = auth.fb(); return (await f.fs.getDocs(col(docId))).docs.map((d) => ({ id: d.id, name: d.data().name, t: d.data().t })) },
      save: async (docId, v) => { const f = auth.fb(); return f.fs.setDoc(f.fs.doc(col(docId), v.id), { name: v.name, t: v.t, data: v.data }) },
      load: async (docId, vid) => { const f = auth.fb(); const s = await f.fs.getDoc(f.fs.doc(col(docId), vid)); return s.exists() ? s.data().data : null },
      remove: async (docId, vid) => { const f = auth.fb(); return f.fs.deleteDoc(f.fs.doc(col(docId), vid)) },
    },
  }
}

/** Options for an existing layout: fields: { label: 'name' }, filesName: 'assets', extra: (doc) => ({ w, h }). */
export function createLinks(app, { files = null, fields = {}, filesName = 'files', extra = null } = {}) {
  const LABEL = fields.label || 'label'
  const auth = app.use('auth')
  const ref = (id) => { const f = auth.fb(); return f.fs.doc(f.fs.collection(f.db(), 'shares'), id) }
  return {
    /** Publishes (or updates) a snapshot. Returns { id, skipped } (files too big to share). */
    async publish(id, doc, label) {
      const u = needUser(auth), f = auth.fb(), { fs } = f
      id ||= fs.doc(fs.collection(f.db(), 'shares')).id
      const { body, files: fl } = files ? files.split(doc) : { body: doc, files: {} }
      const r = ref(id)
      const had = new Set((await fs.getDocs(fs.collection(r, filesName)).catch(() => ({ docs: [] }))).docs.map((x) => x.id))
      // The link's document first: the files' rule checks who owns it.
      await fs.setDoc(r, { owner: u.uid, [LABEL]: String(label || 'Untitled').slice(0, 300), ...(extra ? extra(doc) : {}), updated: Date.now(), data: JSON.stringify(body) })
      let skipped = 0
      const sent = []
      for (const [k, data] of Object.entries(fl)) { if (data.length >= 1000000) { skipped++; continue } sent.push(k); if (!had.has(k)) await fs.setDoc(fs.doc(r, filesName, k), { data }) }
      for (const k of had) if (!sent.includes(k)) await fs.deleteDoc(fs.doc(r, filesName, k)).catch(() => {})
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
      if (files) (await f.fs.getDocs(f.fs.collection(ref(id), filesName))).forEach((x) => { fl[x.id] = x.data().data })
      return { ...(files ? files.join(body, fl) : body), updated: s.data().updated }
    },
    async stop(id) {
      needUser(auth)
      const { fs } = auth.fb()
      for (const x of (await fs.getDocs(fs.collection(ref(id), filesName))).docs) await fs.deleteDoc(x.ref)
      await fs.deleteDoc(ref(id))
    },
    url: (id) => (app.router.mode === 'hash' ? `${location.origin}${location.pathname}#/view/${id}` : `${location.origin}${app.router.href(`/view/${id}`)}`),
  }
}
