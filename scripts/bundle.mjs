// Optional: one minified file for release (faster first load than many small modules).
//   npm run bundle   →  dist/  (deploy that folder; the source keeps working without it)
// Uses esbuild through npx (downloaded on first use; nothing is added to the project).
// Firebase stays loaded from gstatic on demand, so it isn't in the bundle.
import { execSync } from 'node:child_process'
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const OUT = join(ROOT, 'dist')
rmSync(OUT, { recursive: true, force: true })
execSync(`npx --yes esbuild@0.24.0 apps/main.js --bundle --format=esm --minify --sourcemap --target=es2022 --external:https://* --outfile=dist/apps/main.js`, { cwd: ROOT, stdio: 'inherit' })
for (const p of ['index.html', 'sw.js', 'styles', 'assets', 'serve.json', '_redirects', 'netlify.toml']) if (existsSync(join(ROOT, p))) cpSync(join(ROOT, p), join(OUT, p), { recursive: true })
// Bump the service worker's cache, so open tabs offer "Reload" for this release.
const sw = join(OUT, 'sw.js')
writeFileSync(sw, readFileSync(sw, 'utf8').replace(/const VERSION = .*/, `const VERSION = '${Date.now().toString(36)}'`))
console.log('\nBundled to dist/. Deploy that folder.')
