/**
 * Firebase, loaded only when a feature first needs it (so the app opens fast,
 * and works fully offline / without any Firebase config).
 *
 * config.firebase = {
 *   options: { apiKey, authDomain, projectId, appId, … },  // the web app's public config
 *   recaptchaKey: '…',        // App Check (reCAPTCHA Enterprise). Strongly recommended.
 *   database: '(default)',    // or a named Firestore database
 *   appCheckDebugToken: '',   // localhost only; never commit a real one
 *   appName: '[DEFAULT]',     // optional: the Firebase app name. Apps on one address that share
 *                             // this name (and project) share one sign-in. Default: config.id.
 * }
 * Returns null when Firebase isn't configured, so callers can say "cloud is off".
 */
const V = '13.0.0'
const SDK = (m) => `https://www.gstatic.com/firebasejs/${V}/firebase-${m}.js`

let loading = null
export function firebaseReady(config) {
  const fb = config.firebase
  if (!fb?.options?.apiKey || /YOUR_/.test(fb.options.apiKey)) return Promise.resolve(null)
  return (loading ||= (async () => {
    const [appMod, checkMod, authMod, fsMod] = await Promise.all([import(SDK('app')), import(SDK('app-check')), import(SDK('auth')), import(SDK('firestore'))])
    const local = ['localhost', '127.0.0.1'].includes(location.hostname)
    if (local && fb.appCheckDebugToken) self.FIREBASE_APPCHECK_DEBUG_TOKEN = fb.appCheckDebugToken
    const app = appMod.initializeApp(fb.options, fb.appName || config.id || 'app')
    const appCheck = fb.recaptchaKey ? checkMod.initializeAppCheck(app, { provider: new checkMod.ReCaptchaEnterpriseProvider(fb.recaptchaKey), isTokenAutoRefreshEnabled: true }) : null
    // No popup/redirect helper at start-up: it waits on the sign-in domain before saying who
    // is signed in (blocked on some networks). auth.js passes it only when signing in.
    const auth = authMod.initializeAuth(app, { persistence: [authMod.indexedDBLocalPersistence, authMod.browserLocalPersistence] })
    const dbs = new Map()
    /** A Firestore database (the default one, or a named one), with an offline cache for the main one. */
    const db = (name = fb.database || '(default)') => {
      if (!dbs.has(name)) dbs.set(name, fsMod.initializeFirestore(app, name === (fb.database || '(default)') ? { localCache: fsMod.persistentLocalCache() } : {}, name))
      return dbs.get(name)
    }
    return { app, appCheck, auth, db, fs: fsMod, authMod, checkMod }
  })())
}
