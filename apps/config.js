/**
 * Your app's settings. Everything a module needs to know about the app lives here.
 */
export const config = {
  id: 'quick-spa',            // short id: local storage names, Keep's "app", the Firebase app name
  name: 'Quick SPA',          // shown in the top bar and the tab title
  container: '#page',         // where routes render
  debug: true,                // window.app in the console (turn off for production)

  router: {
    mode: 'hash',             // 'hash' (#/notes, works on any host) or 'path' (/notes, needs rewrites: see README)
    base: '',                 // path mode only: the folder the app is served from, e.g. '/my-app'
  },

  // Cloud (sign-in, sync, Keep, versions, links). Leave the placeholders and the app
  // simply works on this device only. See docs/CLOUD.md.
  firebase: {
    options: {
      apiKey: 'YOUR_API_KEY',
      authDomain: 'your-project.firebaseapp.com',
      projectId: 'your-project-id',
      appId: 'YOUR_APP_ID',
    },
    recaptchaKey: '',         // App Check (reCAPTCHA Enterprise site key)
    database: '(default)',    // or your app's named Firestore database
    appCheckDebugToken: '',   // localhost only; never commit a real one
  },
  keep: { database: 'suite' },  // the database your apps share for Keep

  api: { baseURL: 'https://api.example.com', timeout: 15000 },  // for services/http.js
  offline: true,              // service worker (sw.js): works offline, offers updates
}
