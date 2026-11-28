/**
 * Calls to your own API (config.api.baseURL), with a timeout and readable errors.
 * Throws on failure; actions catch it and show a toast, so you rarely need try/catch.
 *
 *   const http = createHttp(app.config.api)
 *   const users = await http.get('/users')
 *   await http.post('/users', { name: 'Ada' })
 */
export function createHttp({ baseURL = '', timeout = 15000, headers = {} } = {}) {
  async function call(method, path, body, opts = {}) {
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), opts.timeout ?? timeout)
    try {
      const r = await fetch(baseURL + path, {
        method,
        signal: ctl.signal,
        headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers, ...opts.headers },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      })
      const type = r.headers.get('content-type') || ''
      const data = type.includes('json') ? await r.json() : await r.text()
      if (!r.ok) throw new Error((data && data.message) || `${method} ${path} failed (${r.status})`)
      return data
    } catch (err) {
      if (err.name === 'AbortError') throw new Error(`${method} ${path} took too long. Check your connection.`)
      throw err
    } finally {
      clearTimeout(t)
    }
  }
  return {
    get: (p, o) => call('GET', p, undefined, o),
    post: (p, b, o) => call('POST', p, b, o),
    put: (p, b, o) => call('PUT', p, b, o),
    patch: (p, b, o) => call('PATCH', p, b, o),
    delete: (p, o) => call('DELETE', p, undefined, o),
  }
}
