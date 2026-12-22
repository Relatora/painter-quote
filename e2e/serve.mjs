/**
 * Builds the app and serves it the way production does, service worker included, on an empty
 * database of its own, so a test run can
 * neither see nor change the quotes in .wrangler/state.
 */
import { spawn, spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'

const STATE_DIR = '.wrangler/e2e-state'
const node = (args, options) => [process.execPath, args, { stdio: 'inherit', ...options }]

rmSync(STATE_DIR, { recursive: true, force: true })
const migrated = spawnSync(
  ...node(
    ['node_modules/wrangler/bin/wrangler.js', 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', STATE_DIR],
    { env: { ...process.env, CI: '1' } },
  ),
)
if (migrated.status !== 0) process.exit(migrated.status ?? 1)

const vite = 'node_modules/vite/bin/vite.js'
const built = spawnSync(...node([vite, 'build', '--logLevel', 'warn']))
if (built.status !== 0) process.exit(built.status ?? 1)

const server = spawn(...node([vite, 'preview', '--port', process.env.PORT ?? '5199', '--strictPort'], { env: { ...process.env, STATE_DIR } }))
const stop = () => server.kill()
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
server.on('exit', (code) => process.exit(code ?? 0))
