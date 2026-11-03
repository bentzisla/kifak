// Checks that R8 kept, under their own names, the classes the app only reaches by reflection. R8 cannot see a class that
// is loaded from a name in a manifest or a string, so it removes or renames it, and the release APK fails at run time
// while every test passes (1.9.87 to 1.9.96: Google sign-in failed on Android because Credential Manager's Play Services
// provider was gone). phone-build.ps1 runs this after Gradle and before installing; it reads R8's mapping.txt.
//
//   node tools/phone-build/r8-check.mjs <path to mapping.txt>
//
// Exit 0: every class is kept (or there is no mapping: R8 is off). Exit 1: the list of missing classes.
// A new library that loads a class by name adds its keep rule to app.json (expo-build-properties extraProguardRules)
// and its class here.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Classes loaded by name at run time, with what breaks without them. */
export const REQUIRED = [
  {
    name: 'androidx.credentials.playservices.CredentialProviderPlayServicesImpl',
    why: 'Google sign-in (Credential Manager finds its Play Services provider from a manifest meta-data value)',
  },
  {
    name: 'com.google.android.libraries.identity.googleid.GoogleIdTokenCredential',
    why: 'Google sign-in (the ID token credential)',
  },
];

/** Class names R8 kept under their own name: mapping.txt lines `a.b.C -> a.b.C:` (members are indented). */
export function keptClasses(mapping) {
  const kept = new Set();
  for (const line of mapping.split(/\r?\n/)) {
    if (line === '' || line.startsWith('#') || /^\s/.test(line)) continue;
    const m = /^(\S+) -> (\S+):$/.exec(line);
    if (m && m[1] === m[2]) kept.add(m[1]);
  }
  return kept;
}

/** The required classes the mapping does not keep under their own name. */
export function missingClasses(mapping, required = REQUIRED) {
  const kept = keptClasses(mapping);
  return required.filter((r) => !kept.has(r.name));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: node tools/phone-build/r8-check.mjs <mapping.txt>');
    process.exit(2);
  }
  if (!existsSync(file)) {
    console.log(`r8-check: no ${file} (R8 is off), nothing to check`);
    process.exit(0);
  }
  const missing = missingClasses(readFileSync(file, 'utf8'));
  if (missing.length === 0) {
    console.log(`r8-check: all ${REQUIRED.length} reflection-loaded classes kept`);
    process.exit(0);
  }
  console.error('r8-check: R8 removed or renamed classes the app loads by name:');
  for (const m of missing) console.error(`  ${m.name}: ${m.why}`);
  console.error('Add a keep rule to apps/mobile/app.json (expo-build-properties android.extraProguardRules).');
  process.exit(1);
}
