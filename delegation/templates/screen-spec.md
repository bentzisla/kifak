# Brief: Screen Spec `{{SCREEN_NAME}}`

**Tier:** T2 · **Output:** `docs/screens/{{screen-slug}}.md`

## Read first
- `docs/01-product-spec.md` (the section for this screen), `docs/03-design-system.md` (tokens, components), `docs/02-architecture.md` §3 if the screen uses the lesson engine.

## Produce
1. **Purpose** — one sentence; the user's job on this screen.
2. **Entry/exit** — where from, where to, deep link route (Expo Router path).
3. **Layout** — RTL wireframe in ASCII (top → bottom), using design-system component names only.
4. **States** — loading, empty, error, offline, success; plus every exercise/feedback variant if relevant.
5. **Interactions & motion** — gestures, haptics (`light|medium|success|error`), animations with token durations; reduce-motion fallback.
6. **Copy** — all Hebrew UI strings with i18n keys (`screen.element.state`) where the screen uses them (most screens in code hard-code the Hebrew copy).
7. **Accessibility** — focus order, labels (Arabic content with `accessibilityLanguage="ar"`), min touch target 48dp, contrast.
8. **Data** — what it reads/writes (local SQLite tables / Zustand stores / events emitted for sync; there are no per-screen analytics events; the only usage data is ADR 0029's daily batch).
9. **Acceptance tests** — 3–8 plain-language steps a person can follow on a device or that the web e2e (`apps/mobile/e2e`, Playwright) can play. There is no Maestro in the repo.
