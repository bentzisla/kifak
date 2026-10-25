#!/usr/bin/env node
// Shrinks azure-legacy.json: drops the keys that have an ElevenLabs take now (an applied list) or are no longer a clip of
// the course (manifest.json). It never adds a key: since 2026-10-25 no new clip is made with Azure (ADR 0015 §5b).
// Usage: node tools/tts-azure/legacy.mjs   (after apply.mjs or a manifest change; commit the list)
import { readFileSync, writeFileSync } from 'node:fs';
import { azureLegacyPath, manifestPath } from './paths.mjs';
import { loadApplied, loadAzureLegacy } from './eleven-only.mjs';

const rows = new Set(JSON.parse(readFileSync(manifestPath, 'utf8')).map((r) => r.key));
const applied = loadApplied();
const legacy = loadAzureLegacy();
const kept = [...legacy].filter((k) => rows.has(k) && !applied.has(k)).sort();
writeFileSync(azureLegacyPath, `[\n${kept.map((k) => JSON.stringify(k)).join(',\n')}\n]\n`);
console.log(`azure-legacy.json: ${legacy.size} -> ${kept.length} keys (${legacy.size - kept.length} dropped).`);
