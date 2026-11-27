# Fil — your dating companion

Fil is an AI dating assistant built with Expo SDK 54 and Expo Router. Fil, the purple companion, reads your conversations, tells you where things stand, and helps you decide and write your next move.

## Run it

```bash
npm install
cp .env.example .env        # then set ANTHROPIC_API_KEY
npx expo start              # press i / a, or scan the QR code with Expo Go
```

AI features call the server route in `app/api/ai+api.ts`, which runs on the Expo dev server during development. Without `ANTHROPIC_API_KEY`, the app still works: people, conversations, signals, Next Move, momentum watch, timeline, dates, the Daily Brief and Insights all run on device. AI screens then show a clear "not connected" state.

## Accounts, plans and encrypted backup (Supabase)

1. Apply the files in `supabase/migrations/` in order, `0001` to `0004` (SQL Editor, or the Management API). They create `profiles` (plan: `free`, `plus`, `gold` or `vip`, plus email and username), `ai_usage` (daily quota, counted atomically by `consume_ai_quota`) and `backups` (ciphertext only), all behind row-level security.
2. Sign-in is email + password with email confirmation turned off (Authentication → "Confirm email" off, minimum password length 8).
3. In `.env`, set `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and, server side only, `SUPABASE_SECRET_KEY`. Restart the dev server.

Once `SUPABASE_SECRET_KEY` is set, the AI route requires a signed-in user and counts each request against their plan's daily quota (free 20, plus 50, gold 100, vip 400; prices and quotas live in `src/domain/plans.ts`). Without it, development runs open and production refuses AI calls. Plans are changed server side only (`update profiles set plan = 'gold' where id = ...`); in-app payment is not wired yet.

Backups are sealed on the phone (XSalsa20-Poly1305 via tweetnacl) with a key derived from a 25-character recovery code that never leaves the device (SecureStore). Supabase only ever receives ciphertext. Losing the code means losing the backup. Photos are not included.

## Share to Fil

`expo-share-intent` lets users share screenshots (or text) from any app straight into the import screen. It needs native code, so it does nothing in Expo Go: build a development client (`npx expo run:android`, or `eas build --profile development`). iOS also needs an Apple Developer account for the share extension.

## Going live

Deploy the server with EAS Hosting: `npx expo export --platform web`, then `eas deploy`. Set `ANTHROPIC_API_KEY`, `SUPABASE_SECRET_KEY` and the two public Supabase variables in the EAS environment, and point native builds at it with `EXPO_PUBLIC_FIL_API_URL`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Strict TypeScript check |
| `npm run lint` | ESLint (Expo config) |
| `npm test` | Unit tests and UI flow tests (Jest + Expo Router testing library) |
| `npm run build:web` | Web + server export, including the AI route |
| `npm run build:native` | iOS and Android JS bundles |
| `npm run doctor` | Expo project health checks |
| `npm run assets:fil` | Rebuilds icons and runtime art from `assets/fil/source` |

## Architecture

```
app/                 Routes (Expo Router). Tabs: Home, People, Fil, Dates, You.
  api/ai+api.ts      Server route: validates requests, calls Claude, never logs content.
src/
  design/            Tokens: colors, typography, spacing, radius, motion.
  ui/                Primitives: Text, Button, Card, Chip, Sheet, Slider, Screen, meters…
  fil/               Fil: moods, aura, particles, speech bubble, thinking state, empty/error states.
  domain/            Pure, tested logic: parser, signals, ghosting, Next Move, stage,
                     timeline, Daily Brief, insights, notification planning, Fil's mood.
  features/          Screen-level building blocks per area (home, people, person, import…).
  services/          AI client + shared zod schemas, images, haptics, clipboard, notifications.
  server/            Server-only prompts and Claude handler (model: claude-haiku-5-5).
  state/             Persisted zustand stores (profile, people, dates, history) and actions.
  hooks/             Readings, AI task lifecycle, time, network, reduced motion.
tests/               UI flow tests rendered through the real router.
assets/fil/source/   The original Fil artwork, never modified.
```

## Privacy

Everything is stored on the device. Screenshots are read in memory for a single analysis and never saved. AI requests send only the conversation needed for the task. Every person, conversation, AI history item and all data can be deleted from Settings.
