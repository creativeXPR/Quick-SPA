// Tests for the services that work without the cloud: local storage, the sync wrapper, auth off.
import { test, expect, until } from './runner.js'
import { createApp } from '../apps/core/app.js'
import { localCollection, newId } from '../apps/services/local-db.js'
import { createSync } from '../apps/services/sync.js'
import auth from '../apps/services/auth.js'

test('localCollection: put, get, all (newest first), del', async () => {
  const c = localCollection('spa-test-' + newId(), 'items')
  await c.put({ id: 'a', updated: 1 })
  await c.put({ id: 'b', updated: 2 })
  expect((await c.get('a')).id).toBe('a')
  expect((await c.all()).map((x) => x.id)).toEqual(['b', 'a'])
  await c.del('a')
  expect(await c.get('a')).toBe(undefined)
})

test('auth without a Firebase config: ready, signed out, cloud off', async () => {
  const app = createApp({ config: { firebase: { options: { apiKey: 'YOUR_API_KEY' } } }, modules: [auth] })
  app.start(document.createElement('div'))
  await until(() => app.store.get().auth.ready)
  expect(app.store.get().auth.user).toBe(null)
  expect(app.store.get().auth.cloud).toBe(false)
})

test('sync signed out: local saves work and stamp the time', async () => {
  const app = createApp({ config: {}, modules: [auth] })
  app.start(document.createElement('div'))
  const s = createSync(app, { kind: 'things', local: localCollection('spa-test-' + newId(), 'things') })
  const d = await s.local.put({ id: 'x', title: 'Hi' })
  expect(typeof d.updated).toBe('number')
  expect((await s.local.get('x')).title).toBe('Hi')
  expect(await s.unsynced(['x'])).toBe(null) // signed out
  await s.local.del('x')
  expect(await s.local.get('x')).toBe(undefined)
})
