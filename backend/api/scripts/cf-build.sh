#!/usr/bin/env bash
# Cloudflare Workers Builds (README "Deploy", automatic): the build command. Workers Builds runs it in backend/api
# (the root directory, where wrangler.jsonc is); the workspace is two levels up. Builds the content packs and the web
# app, then assembles dist-public. The deploy command (D1 migrations, then wrangler deploy) runs after it.
set -euo pipefail
cd "$(dirname "$0")/../../.."
corepack enable >/dev/null 2>&1 || true   # the pinned pnpm from package.json "packageManager"
pnpm install --frozen-lockfile
pnpm build-content
EXPO_OFFLINE=1 EXPORT_FORCE=1 pnpm --filter @app/mobile export:web
pnpm --filter @app/api assemble
