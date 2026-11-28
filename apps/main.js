/**
 * The entry point: the app's settings and the list of modules. That's all.
 * A new feature = a new folder in modules/ and one line here.
 */
import { createApp } from './core/app.js'
import { config } from './config.js'
import auth from './services/auth.js'
import offline from './services/offline.js'
import shell from './modules/shell/shell.js'
import home from './modules/home/home.js'
import notes from './modules/notes/notes.js'

createApp({ config, modules: [auth, offline, shell, home, notes] }).start()
