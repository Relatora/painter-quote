import { defineConfig } from '@playwright/test'

/**
 * Whole flows, in a real browser, against the real Worker.
 *
 * WebKit is Safari's engine, which is what every iPhone and iPad runs. The sizes are CSS
 * pixels: the short one is an iPad mini on its side once Safari's bars have taken their share,
 * the tightest place the two-pane layout has to work.
 */
const PORT = 5199

export default defineConfig({
  testDir: 'e2e',
  // Each test signs in as its own painter, so they can share one server and database.
  fullyParallel: true,
  workers: 2,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: { baseURL: `http://localhost:${PORT}`, actionTimeout: 5_000, trace: 'retain-on-failure' },
  projects: [
    { name: 'phone', use: { browserName: 'webkit', viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: 'ipad-portrait', use: { browserName: 'webkit', viewport: { width: 820, height: 1180 }, hasTouch: true } },
    { name: 'ipad-landscape', use: { browserName: 'webkit', viewport: { width: 1180, height: 820 }, hasTouch: true } },
    { name: 'ipad-mini-short', use: { browserName: 'webkit', viewport: { width: 1133, height: 660 }, hasTouch: true } },
    { name: 'android-tablet', use: {
        browserName: 'chromium',
        viewport: { width: 1280, height: 752 },
        hasTouch: true,
        // Draws the website's 3D room without needing a graphics card.
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
      } },
  ],
  webServer: {
    command: 'node e2e/serve.mjs',
    url: `http://localhost:${PORT}/api/health`,
    env: { PORT: String(PORT) },
    timeout: 120_000,
  },
})
