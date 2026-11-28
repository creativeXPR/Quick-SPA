/**
 * Local-first cloud sync for one kind of document (notes, designs, forms…).
 * Documents live on this device (a localCollection); signed in, they also sync
 * to users/{uid}/{kind}/{id} in Firestore, live, from every device, and offline.
 *
 *   const notes = createSync(app, {
 *     kind: 'notes',                              // the cloud folder and the name in state.sync
 *     local: localCollection('my-app', 'notes'),
 *     label: (d) => d.title, relabel: (d, t) => ({ ...d, title: t }),   // for "(conflict copy)"
 *     files: { split, join },                     // optional: big data (pictures) in their own docs, see below
 *   })
 *   const docs = notes.local                      // use THIS for put/del: it tells the cloud
 *   await docs.put(note); await docs.del(id)
 *   app.bus.on('sync:arrived', ({ kind, ids }) => …)   // documents that came from another device
 *
 * Rules (per document, by content, not by clock):
 * - "synced" = the content hash both sides last agreed on (kept per account).
 * - Only this side changed → upload. Only the cloud changed → take it.
 * - Both changed → the newer one wins; the other is kept as "(conflict copy)".
 * - Gone from the cloud after being synced → deleted elsewhere → removed here
 *   (unless changed here since; then it goes back up).
 *
 * files.split(doc) → { body, files: { key: string } } and files.join(body, files) → doc let a
 * document keep large strings (data URLs) outside its 1 MB Firestore limit; each file
 * is one document in …/{id}/files/{key} (under 1 MB each; bigger ones stay on the device).
 *
 * An app that already has data in the cloud keeps its layout with these options:
 *   path: (uid) => ['users', uid, 'designs']      the folder (default users/{uid}/{kind})
 *   fields: { label: 'name', files: 'assets' }    names of the label and file-list fields
 *   filesName: 'assets'                           the files subcollection (default 'files')
 *   extra: (doc) => ({ w, h, n })                 more small fields on each cloud document
 *   hash: (doc) => string                         its own content check (default: the body, stably)
 *   storageKey: 'qd:synced:'                      where "what we agreed" is kept (+ uid)
 */
const MAX = 1000000
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) } return (h >>> 0).toString(36) + s.length.toString(36) }
const stable = (v) => (Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v)

export function createSync(app, { kind, local, label = (d) => d.title || 'Untitled', relabel = (d, t) => ({ ...d, title: t }), files = null,
  path = null, fields = {}, filesName = 'files', extra = null, hash = null, storageKey = null }) {
  const LABEL = fields.label || 'label', FILES = fields.files || 'files'
  const auth = app.use('auth')
  const st = { uid: null, unsub: null, seen: false, timers: new Map(), remote: new Map(), arrived: new Set() }
  const setState = (patch) => app.store.update(['sync', kind], (o) => ({ busy: 0, error: null, ...o, ...patch }))
  setState({})
  const splitDoc = (d) => { const { updated, ...rest } = d; return files ? files.split(rest) : { body: rest, files: {} } }
  const hashOf = (d) => (hash ? hash(d) : fnv(JSON.stringify(stable(splitDoc(d).body))))
  const key = () => (storageKey ? storageKey + st.uid : `spa:synced:${kind}:${st.uid}`)
  const getSynced = () => { try { return JSON.parse(localStorage.getItem(key()) || '{}') } catch { return {} } }
  const mark = (id, h) => { const m = getSynced(); if (h) m[id] = h; else delete m[id]; localStorage.setItem(key(), JSON.stringify(m)) }

  const F = () => auth.fb()
  const col = () => F().fs.collection(F().db(), ...(path ? path(st.uid) : ['users', st.uid, kind]))

  async function upload(id) {
    const d = await local.get(id)
    if (!d || !st.uid) return
    const { fs } = F()
    const { body, files: fl } = splitDoc(d)
    const h = hashOf(d)
    const ref = fs.doc(col(), id)
    const had = new Set(st.remote.get(id)?.[FILES] || [])
    const sent = []
    let tooBig = 0
    for (const [k, data] of Object.entries(fl)) { // files first: the cloud copy never points at a missing one
      if (data.length >= MAX) { tooBig++; continue }
      sent.push(k)
      if (!had.has(k)) await fs.setDoc(fs.doc(ref, filesName, k), { data })
    }
    if (tooBig) app.ui.toast(`Something in “${label(d)}” is too large to sync. It stays on this device.`, { kind: 'error' })
    await fs.setDoc(ref, { [LABEL]: String(label(d)).slice(0, 300), ...(extra ? extra(d) : {}), updated: d.updated || Date.now(), hash: h, data: JSON.stringify(body), [FILES]: sent })
    for (const k of had) if (!sent.includes(k)) fs.deleteDoc(fs.doc(ref, filesName, k)).catch(() => {})
    mark(id, h)
  }
  async function download(meta) {
    const { fs } = F()
    const body = JSON.parse(meta.data)
    const fl = {}
    if (meta[FILES]?.length) (await fs.getDocs(fs.collection(fs.doc(col(), meta.id), filesName))).forEach((s) => { fl[s.id] = s.data().data })
    return { ...(files ? files.join(body, fl) : body), updated: meta.updated }
  }
  async function removeRemote(id) {
    const { fs } = F()
    const ref = fs.doc(col(), id)
    try { await Promise.all((await fs.getDocs(fs.collection(ref, filesName))).docs.map((s) => fs.deleteDoc(s.ref))) } catch { /* already gone */ }
    await fs.deleteDoc(ref)
    mark(id, null)
  }
  async function reconcile(id, meta) {
    const synced = getSynced()[id]
    const loc = await local.get(id)
    const lh = loc ? hashOf(loc) : null
    if (!meta) {
      if (!loc) return
      if (synced && lh === synced) { await local.del(id); mark(id, null); st.arrived.add(id); return } // deleted elsewhere
      return upload(id)
    }
    const remoteChanged = meta.hash !== synced, localChanged = !!loc && lh !== synced
    if (!loc) { await local.put(await download(meta)); mark(id, meta.hash); st.arrived.add(id); return }
    if (lh === meta.hash) { mark(id, meta.hash); return }
    if (remoteChanged && !localChanged) { await local.put(await download(meta)); mark(id, meta.hash); st.arrived.add(id); return }
    if (localChanged && !remoteChanged) return upload(id)
    const theirs = await download(meta) // both changed: the newer wins, the other becomes a copy
    const copyId = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
    if ((loc.updated || 0) >= (meta.updated || 0)) { await local.put({ ...relabel(theirs, `${label(theirs)} (conflict copy)`), id: copyId }); await upload(id) }
    else { await local.put({ ...relabel(loc, `${label(loc)} (conflict copy)`), id: copyId }); await local.put(theirs); mark(id, meta.hash) }
    st.arrived.add(id); st.arrived.add(copyId); changed(copyId)
    app.ui.toast(`“${label(loc)}” changed on two devices. The other version is kept as a conflict copy.`)
  }
  async function run(fn) {
    setState({ busy: (app.store.get().sync[kind].busy || 0) + 1 })
    try { await fn(); setState({ error: null }) } catch (err) { console.error(err); setState({ error: err.message || String(err) }) } finally {
      setState({ busy: app.store.get().sync[kind].busy - 1 })
      if (st.arrived.size) { app.bus.emit('sync:arrived', { kind, ids: [...st.arrived] }); st.arrived.clear() }
    }
  }
  function start(uid) {
    stop()
    st.uid = uid
    if (!uid || !F()) return
    st.unsub = F().fs.onSnapshot(col(), (snap) => run(async () => {
      const first = !st.seen
      st.seen = true
      for (const s of snap.docs) st.remote.set(s.id, { id: s.id, ...s.data() })
      for (const ch of snap.docChanges()) if (ch.type === 'removed') st.remote.delete(ch.doc.id)
      if (first) { const ids = new Set([...snap.docs.map((s) => s.id), ...(await local.all()).map((x) => x.id)]); for (const id of ids) await reconcile(id, st.remote.get(id)) }
      else for (const ch of snap.docChanges()) { if (!ch.doc.metadata.hasPendingWrites) await reconcile(ch.doc.id, ch.type === 'removed' ? null : st.remote.get(ch.doc.id)) }
    }), (err) => setState({ error: err.message }))
  }
  function stop() { st.unsub?.(); st.unsub = null; st.seen = false; st.remote.clear(); for (const t of st.timers.values()) clearTimeout(t); st.timers.clear(); st.uid = null }
  function changed(id) {
    if (!st.uid) return
    clearTimeout(st.timers.get(id))
    st.timers.set(id, setTimeout(() => run(async () => { const d = await local.get(id); if (d && hashOf(d) !== getSynced()[id]) await upload(id) }), 1500))
  }
  function deleted(id) { if (st.uid && (getSynced()[id] || st.remote.has(id))) run(() => removeRemote(id)) }

  app.store.select((s) => s.auth.user?.uid, (uid) => start(uid || null))
  return {
    /** The local collection that tells the cloud about every save and delete. */
    local: {
      ...local,
      put: async (d) => { const doc = { ...d, updated: Date.now() }; await local.put(doc); changed(doc.id); return doc },
      del: async (id) => { await local.del(id); deleted(id) },
      /** Adds a document brought from elsewhere (import) as it is, then syncs it. */
      add: async (d) => { await local.put(d); changed(d.id) },
    },
    /** Tell it about a save / delete made without .local (an app with its own storage). */
    changed,
    deleted,
    syncNow: () => st.uid && run(async () => { const ids = new Set([...(await local.all()).map((x) => x.id), ...st.remote.keys()]); for (const id of ids) await reconcile(id, st.remote.get(id)) }),
    /** Signed in: which of these local ids the cloud doesn't have as they are now (null = signed out). */
    unsynced: async (ids) => { if (!st.uid) return null; const m = getSynced(); const out = []; for (const id of ids) { const d = await local.get(id); if (d && hashOf(d) !== m[id]) out.push(id) } return out },
  }
}
