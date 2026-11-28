/**
 * Works offline: registers sw.js and offers updates without ever reloading on its own.
 * A module: add it to the modules list (config.offline = false turns it off).
 *
 * - First visit: the service worker caches the app as it's used → "Ready to work offline".
 * - A new release (bump VERSION in sw.js): it waits, and a toast offers "Reload".
 * - Going offline / online: a toast says your work is still saved on this device.
 * State: online (true/false)
 */
export default {
  name: 'offline',
  state: { online: typeof navigator === 'undefined' ? true : navigator.onLine },
  setup(app) {
    addEventListener('online', () => { app.store.set({ online: true }); app.ui.toast('Back online.') })
    addEventListener('offline', () => { app.store.set({ online: false }); app.ui.toast('You’re offline. Your work is still saved on this device.') })
    if (app.config.offline === false || !('serviceWorker' in navigator) || !isSecureContext) return {}
    const url = app.config.serviceWorker || new URL('sw.js', document.baseURI).href // next to index.html
    let reloading = false
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) location.reload() })
    const offer = (reg) => {
      const w = reg.waiting
      if (!w || !navigator.serviceWorker.controller) return
      app.ui.toast('A new version is ready.', { ms: 600000, action: { label: 'Reload', run: () => { reloading = true; w.postMessage('skip-waiting') } } })
    }
    navigator.serviceWorker.register(url).then((reg) => {
      offer(reg)
      reg.addEventListener('updatefound', () => {
        const w = reg.installing
        w?.addEventListener('statechange', () => {
          if (w.state !== 'installed') return
          if (navigator.serviceWorker.controller) offer(reg)
          else app.ui.toast('Ready to work offline.')
        })
      })
      // Check for a new release on load and when the tab comes back into view.
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update().catch(() => {}))
    }).catch((err) => console.warn('Offline mode unavailable:', err))
    return {}
  },
}
