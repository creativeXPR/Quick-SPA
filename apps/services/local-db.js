/**
 * A small IndexedDB collection: the local-first home of your app's documents.
 * Roomier than localStorage (pictures fit) and works offline.
 *
 *   const notes = localCollection('my-app', 'notes')
 *   await notes.put({ id: 'n1', title: 'Hello', updated: Date.now() })
 *   await notes.all()        // newest first (by .updated)
 *   await notes.get('n1'); await notes.del('n1')
 *
 * Optional index: localCollection('my-app', 'versions', { index: 'doc' }).by('doc', 'n1')
 */
const opened = new Map()
function open(dbName, store, index) {
  const key = dbName + '/' + store
  if (!opened.has(key)) {
    opened.set(key, new Promise((ok, no) => {
      // One database per collection keeps versions simple (no shared upgrade path).
      const r = indexedDB.open(`${dbName}:${store}`, 1)
      r.onupgradeneeded = () => { const s = r.result.createObjectStore(store, { keyPath: 'id' }); if (index) s.createIndex(index, index) }
      r.onsuccess = () => ok(r.result)
      r.onerror = () => no(r.error)
    }))
  }
  return opened.get(key)
}

export function localCollection(dbName, store, { index } = {}) {
  const tx = async (mode, fn) => {
    const d = await open(dbName, store, index)
    return new Promise((ok, no) => {
      const t = d.transaction(store, mode)
      const req = fn(t.objectStore(store))
      t.oncomplete = () => ok(req?.result)
      t.onerror = () => no(t.error)
    })
  }
  return {
    all: async () => ((await tx('readonly', (s) => s.getAll())) || []).sort((a, b) => (b.updated || 0) - (a.updated || 0)),
    get: (id) => tx('readonly', (s) => s.get(id)),
    put: (item) => tx('readwrite', (s) => s.put(item)),
    del: (id) => tx('readwrite', (s) => s.delete(id)),
    by: (field, value) => tx('readonly', (s) => s.index(field).getAll(value)),
  }
}

export const newId = (p = 'd') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
