// Tests for the core: store, history, views, actions, keys, router, modules.
import { test, expect, until } from './runner.js'
import { createStore, createHistory, setIn, shallowEqual } from '../apps/core/store.js'
import { html, raw, region } from '../apps/core/view.js'
import { createApp } from '../apps/core/app.js'

test('setIn copies only the path it changes', () => {
  const a = { x: { y: 1 }, z: { k: 2 } }
  const b = setIn(a, 'x.y', 5)
  expect(b.x.y).toBe(5)
  expect(b.z).toBe(a.z)
  expect(a.x.y).toBe(1)
  expect(setIn(a, 'x.y', 1)).toBe(a) // nothing changed → same object
})

test('select fires only when its slice changes', () => {
  const s = createStore({ a: 1, b: 1 })
  let n = 0
  s.select((x) => x.a, () => n++)
  s.set({ b: 2 })
  s.set({ a: 2 })
  expect(n).toBe(2) // once now, once for a
})

test('batch sends one round of notifications', () => {
  const s = createStore({ a: 0, b: 0 })
  let n = 0
  s.select((x) => ({ a: x.a, b: x.b }), () => n++, { equal: shallowEqual, now: false })
  s.batch(() => { s.set({ a: 1 }); s.set({ b: 1 }) })
  expect(n).toBe(1)
})

test('history: commit, undo, redo, merge', () => {
  const s = createStore({ doc: { t: 'a' } })
  const h = createHistory(s, 'doc')
  h.commit(); s.update('doc.t', 'b')
  h.commit('typing'); s.update('doc.t', 'bc')
  h.commit('typing'); s.update('doc.t', 'bcd') // merged with the step before
  expect(s.get().history.canUndo).toBe(true)
  h.undo(); expect(s.get().doc.t).toBe('b')
  h.undo(); expect(s.get().doc.t).toBe('a')
  h.redo(); expect(s.get().doc.t).toBe('b')
})

test('html escapes values, raw and nested html do not', () => {
  const out = String(html`<p title="${'"x"'}">${'<b>'}${raw('<i>ok</i>')}${[html`<s>1</s>`, html`<s>2</s>`]}${null}${false}</p>`)
  expect(out).toBe('<p title="&quot;x&quot;">&lt;b&gt;<i>ok</i><s>1</s><s>2</s></p>')
})

test('region redraws on change and keeps the caret in a field', () => {
  const box = document.createElement('div')
  document.body.appendChild(box)
  const s = createStore({ v: 'a', other: 0 })
  let paints = 0
  const off = region(box, s, (x) => x.v, (v) => (paints++, html`<input id="t-field" value="${v}">`))
  const f = box.querySelector('#t-field')
  f.focus(); f.setSelectionRange(1, 1)
  s.set({ other: 1 })
  expect(paints).toBe(1)
  s.set({ v: 'ab' })
  expect(paints).toBe(2)
  expect(document.activeElement.id).toBe('t-field')
  expect(document.activeElement.selectionStart).toBe(1)
  off(); box.remove()
})

test('modules: needs order, APIs, actions, keys, routes', async () => {
  const order = []
  const a = { name: 'a', needs: ['b'], state: { a: 1 }, setup: (app) => { order.push('a'); app.actions.add({ 'a.hi': ({ data }) => (app.store.set({ said: data.word })) }); return { hello: () => 'hi' } } }
  const b = { name: 'b', setup: (app) => { order.push('b'); app.router.add('/t', { view: () => html`<p id="t-route">route</p>` }) } }
  const host = document.createElement('div')
  document.body.appendChild(host)
  const app = createApp({ config: { name: 'T' }, modules: [a, b] }).start(host)
  expect(order).toEqual(['b', 'a'])
  expect(app.use('a').hello()).toBe('hi')
  expect(app.store.get().a).toBe(1)
  const btn = document.createElement('button')
  btn.dataset.act = 'a.hi'; btn.dataset.word = 'yo'
  document.body.appendChild(btn)
  btn.click()
  await until(() => app.store.get().said === 'yo')
  btn.remove()
  app.router.go('/t')
  await until(() => host.querySelector('#t-route'))
  expect(app.store.get().route.path).toBe('/t')
  let k = 0
  app.keys.add('mod+k', () => k++)
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: !/Mac/.test(navigator.platform), metaKey: /Mac/.test(navigator.platform), bubbles: true }))
  await until(() => k === 1)
  location.hash = ''
  host.remove()
})

test('a missing module is a clear error', () => {
  expect(() => createApp({ modules: [{ name: 'x', needs: ['nope'] }] })).toThrow()
})

test('confirm resolves true / false', async () => {
  const app = createApp({ modules: [] })
  const p = app.ui.confirm({ title: 'Sure?' })
  document.querySelector('.modal [data-yes]').click()
  expect(await p).toBe(true)
  const q = app.ui.confirm({ title: 'Sure?' })
  document.querySelector('.modal [data-no]').click()
  expect(await q).toBe(false)
})
