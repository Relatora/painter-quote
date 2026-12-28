import { describe, expect, it } from 'vitest'
import app from './index'
import { SESSION_COOKIE } from './auth/session'

describe('the signing key', () => {
  const visit = (env: object) =>
    app.request('/api/quotes', { headers: { cookie: `${SESSION_COOKIE}=forged` } }, env)

  it('is never the public development one on a real deployment', async () => {
    expect((await visit({ DEMO_MODE: '0' })).status).toBe(503)
  })

  it('turns a forged session away once it is set', async () => {
    expect((await visit({ DEMO_MODE: '0', SESSION_SECRET: 'a-real-secret' })).status).toBe(401)
  })
})
