/**
 * Sign in with Google (Firebase Auth). A module: add it to the modules list.
 * State: auth = { ready, user: { uid, name, email, photo } | null, cloud: true|false }
 *   cloud: false = no Firebase config, or it couldn't load (offline on first visit).
 * API: app.use('auth').signIn() / signOut() / fb() (the Firebase handles, or null)
 */
import { firebaseReady } from './firebase.js'

const REDIRECT = 'spa:signin-redirect'

export default {
  name: 'auth',
  state: { auth: { ready: false, user: null, cloud: false } },
  setup(app) {
    let fb = null
    const ready = firebaseReady(app.config).then((f) => {
      fb = f
      if (!f) { app.store.update('auth', { ready: true, user: null, cloud: false }); return null }
      const { auth, authMod } = f
      if (sessionStorage.getItem(REDIRECT)) {
        sessionStorage.removeItem(REDIRECT)
        authMod.getRedirectResult(auth, authMod.browserPopupRedirectResolver).catch((e) => app.ui.toast('Couldn’t sign in: ' + (e.message || e), { kind: 'error' }))
      }
      authMod.onAuthStateChanged(auth, (u) => {
        app.store.update('auth', { ready: true, cloud: true, user: u && { uid: u.uid, name: u.displayName, email: u.email, photo: u.photoURL } })
        app.bus.emit('auth:changed', u)
      })
      return f
    }).catch((err) => {
      console.warn('Cloud unavailable:', err)
      app.store.update('auth', { ready: true, user: null, cloud: false })
      return null
    })
    // A page that needs sign-in, opened before we knew who you are: show it again once we do.
    app.store.select((s) => s.auth.ready, (r) => r && app.store.get().route && app.router.refresh(), { now: false })

    const api = {
      ready,
      fb: () => fb,
      user: () => app.store.get().auth.user,
      async signIn() {
        const f = await ready
        if (!f) throw new Error('Sign-in isn’t set up (add your Firebase config in apps/config.js)')
        const { auth, authMod } = f
        const p = new authMod.GoogleAuthProvider()
        try { await authMod.signInWithPopup(auth, p, authMod.browserPopupRedirectResolver) } catch (err) {
          const code = err.code || ''
          if (/closed-by-user|cancelled/i.test(code)) return
          if (/popup/i.test(code)) { sessionStorage.setItem(REDIRECT, '1'); return authMod.signInWithRedirect(auth, p, authMod.browserPopupRedirectResolver) }
          throw err
        }
      },
      async signOut() { const f = await ready; if (f) await f.authMod.signOut(f.auth) },
    }
    app.actions.add({
      'auth.signIn': ({ el }) => app.ui.busy(el, () => api.signIn()),
      'auth.signOut': async () => { await api.signOut(); app.ui.toast('Signed out. Your work stays on this device.') },
    })
    return api
  },
}
