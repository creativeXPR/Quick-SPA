// End to end: the example app in a frame — home, notes, typing, undo, saving, deleting with "are you sure?".
import { test, expect, until } from './runner.js'

let w, d
const $ = (s) => d.querySelector(s)
const type = (el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })) }

test('the app opens on Home with the top bar', async () => {
  const f = document.createElement('iframe')
  f.style.cssText = 'width:1000px;height:700px;border:0;position:fixed;left:-2000px'
  f.src = '../index.html#/'
  document.body.appendChild(f)
  await until(() => f.contentWindow?.app?.store)
  w = f.contentWindow; d = w.document
  await until(() => $('.home h1'))
  expect($('.top .brand').textContent).toContain('Quick SPA')
  expect([...d.querySelectorAll('.top nav a')].map((a) => a.textContent)).toEqual(['Home', 'Notes'])
})

test('notes: new, type, undo, redo, saved', async () => {
  w.location.hash = '#/notes'
  await until(() => $('[data-act="note.new"]'))
  $('[data-act="note.new"]').click()
  await until(() => $('#note-title'))
  type($('#note-title'), 'Shopping')
  type($('#note-body'), 'Milk')
  await until(() => /Saved/.test($('#note-bar').textContent), 4000)
  expect(w.app.store.get().history.canUndo).toBe(true)
  $('[data-act="note.undo"]').click()
  await until(() => $('#note-body').value === '')
  $('[data-act="note.redo"]').click()
  await until(() => $('#note-body').value === 'Milk')
  w.location.hash = '#/notes'
  await until(() => [...d.querySelectorAll('.card strong')].some((s) => s.textContent === 'Shopping'))
})

test('delete asks first, then removes the note', async () => {
  [...d.querySelectorAll('.card')].find((c) => /Shopping/.test(c.textContent)).click()
  await until(() => $('#note-title')?.value === 'Shopping')
  $('[data-act="note.delete"]').click()
  await until(() => $('.modal [data-no]'))
  $('.modal [data-no]').click() // "Cancel" keeps it
  await until(() => !$('.modal'))
  expect($('#note-title').value).toBe('Shopping')
  $('[data-act="note.delete"]').click()
  await until(() => $('.modal [data-yes]'))
  $('.modal [data-yes]').click()
  await until(() => w.location.hash === '#/notes' && w.app.store.get().notes.list && !w.app.store.get().notes.list.some((n) => n.title === 'Shopping'))
})

test('Keep and links ask to sign in when signed out; versions work locally', async () => {
  $('[data-act="note.new"]').click()
  await until(() => $('#note-title'))
  type($('#note-title'), 'Draft')
  $('[data-act="note.keep"]').click()
  await until(() => $('.modal'))
  expect($('.modal').textContent).toContain('Sign in first')
  $('.modal [data-close]').click()
  $('[data-act="note.versions"]').click()
  await until(() => $('.modal [name="name"]'))
  $('.modal [name="name"]').value = 'v1'
  $('.modal form button').click()
  await until(() => [...d.querySelectorAll('.ver-row')].some((r) => /v1/.test(r.textContent) && /this device/.test(r.textContent)))
  $('.modal [data-close]').click()
  $('[data-act="note.delete"]').click()
  await until(() => $('.modal [data-yes]'))
  $('.modal [data-yes]').click()
  await until(() => w.location.hash === '#/notes')
})

test('unknown page shows "Nothing here"; a dead view-only link says so', async () => {
  w.location.hash = '#/nope'
  await until(() => /Nothing here/.test($('#page').textContent))
  w.location.hash = '#/view/abc'
  await until(() => /no longer works/.test($('#page').textContent))
})
