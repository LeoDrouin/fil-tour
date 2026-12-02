/**
 * The computer tour: Fil's web app driven in a real browser (Chrome, plus
 * Edge / Firefox / WebKit when asked), button by button, like the phone tour
 * (.maestro/). AI and accounts come from the stand-in server
 * (scripts/mock-ai.mjs + mock-supabase.mjs); nothing real is touched.
 *
 *   npx playwright test                 # Chrome, every flow
 *   npx playwright test --project=edge  # another browser
 *   DESKTOP_BUILD=1 npx playwright test # against the production build (expo export)
 *
 * Screenshots of every step land in tests/desktop/shots/ (not committed).
 */
import { defineConfig, devices } from '@playwright/test';

const PROD = !!process.env.DESKTOP_BUILD;
const WEB_PORT = PROD ? 8098 : 8099;
const env = {
  EXPO_NO_DOTENV: '1',
  EXPO_PUBLIC_FIL_API_URL: 'http://localhost:8787',
  EXPO_PUBLIC_SUPABASE_URL: 'http://localhost:8787',
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'mock-publishable-key',
  CI: '1',
  BROWSER: 'none',
};

export default defineConfig({
  testDir: 'tests/desktop',
  outputDir: 'tests/desktop/results',
  // One stand-in server holds the accounts: flows run one after the other.
  workers: 1,
  fullyParallel: false,
  timeout: 240_000,
  expect: { timeout: 15_000 },
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    viewport: { width: 1440, height: 900 },
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    permissions: ['clipboard-read', 'clipboard-write'],
    // Like the phone tour: Fil's animations shortened ("reduce motion"), each step doesn't wait for them.
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1440, height: 900 } } },
    { name: 'edge', use: { ...devices['Desktop Edge'], channel: 'msedge', viewport: { width: 1440, height: 900 } } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 }, permissions: [] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 }, permissions: [] } },
    // Phones' browsers: Safari on iPhone, Chrome on Android (touch, small screen: the phone layout).
    { name: 'iphone', use: { ...devices['iPhone 15'], permissions: [] } },
    { name: 'android', use: { ...devices['Pixel 7'], channel: 'chrome' } },
    // The real Chrome of an Android phone / emulator (adb): REAL_PHONE=android, see scripts/phone-browser-android.sh.
    ...(process.env.REAL_PHONE === 'android' ? [{ name: 'android-real', use: { ...devices['Desktop Chrome'], channel: 'chrome' } }] : []),
    // A tablet sideways: the computer layout, with touch.
    { name: 'ipad', use: { ...devices['iPad Pro 11 landscape'], permissions: [] } },
    // Every kind of computer: small laptop, common office screen, Mac Retina, very large screen.
    { name: 'laptop-1280', use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1280, height: 720 } } },
    { name: 'office-1366', use: { ...devices['Desktop Edge'], channel: 'msedge', viewport: { width: 1366, height: 768 } } },
    { name: 'mac-retina', use: { ...devices['Desktop Safari'], viewport: { width: 1512, height: 982 }, deviceScaleFactor: 2, permissions: [] } },
    { name: 'large-2560', use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 2560, height: 1440 } } },
  ],
  webServer: [
    {
      command: 'node scripts/mock-ai.mjs 8787',
      url: 'http://localhost:8787/api/ai',
      reuseExistingServer: true,
      env: { ...env, MOCK_AI_DELAY_MS: '600' },
    },
    PROD
      ? {
          command: 'npx expo export --platform web --output-dir dist-desktop && npx expo serve --port 8098 dist-desktop',
          url: 'http://localhost:8098',
          reuseExistingServer: true,
          timeout: 600_000,
          env,
        }
      : {
          command: 'npx expo start --web --port 8099',
          url: 'http://localhost:8099',
          reuseExistingServer: true,
          timeout: 300_000,
          env,
        },
  ],
});
