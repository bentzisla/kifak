#!/usr/bin/env node
// DEV / TEST ONLY. Not part of the deployed Worker (wrangler bundles src/, never scripts/).
//
// Signs a user in WITHOUT Google, for the two-device sync e2e (apps/mobile/e2e/sync.web.mjs): writes a SQL file that
// seeds one user plus N auth sessions into a LOCAL D1, and prints the matching tokens as JSON. The tokens are minted
// exactly as src/auth/tokens.ts does it: access = HS256 JWT (sub = user id, sid = auth session id, iat, exp = +1 h)
// signed with JWT_SECRET; refresh = 32 random bytes base64url whose SHA-256 (hex) is the only thing stored.
//
//   node scripts/dev-seed-session.mjs --secret <JWT_SECRET, 32+ chars> --sql-out <file> [--sessions 2] [--name Dev]
//   -> stdout: {"userId", "sessions": [{"accessToken", "accessTokenExpiresAt", "refreshToken", "userId"}, ...]}
//
// Apply the SQL with: wrangler d1 execute arabic --local --persist-to <dir> --file <file>
// Every device gets its OWN auth session (as in real life): two devices sharing one refresh token would revoke the
// session the first time either of them rotated it.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { SignJWT } from "jose";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const value = process.argv[i + 1];
  if (!value || value.startsWith("--")) throw new Error(`--${name} needs a value`);
  return value;
}

const secret = arg("secret");
const sqlOut = arg("sql-out");
const count = Number(arg("sessions", "1"));
const displayName = arg("name", "Dev");
if (!secret || secret.length < 32) throw new Error("--secret must be at least 32 characters (MIN_JWT_SECRET_LENGTH)");
if (!sqlOut) throw new Error("--sql-out is required");
if (!Number.isInteger(count) || count < 1 || count > 10) throw new Error("--sessions must be 1 to 10");

const q = (s) => `'${String(s).replaceAll("'", "''")}'`;
const now = new Date();
const iso = now.toISOString();
const userId = randomUUID();
const statements = [
  `INSERT INTO users (id, google_sub, email, display_name, visibility, searchable, created_at) VALUES (${q(userId)}, ${q(`dev-sub-${userId}`)}, ${q(`dev-${userId}@example.invalid`)}, ${q(displayName)}, 'private', 1, ${q(iso)});`,
];

const sessions = [];
for (let n = 0; n < count; n++) {
  const sessionId = randomUUID();
  const refreshToken = randomBytes(32).toString("base64url");
  const refreshHash = createHash("sha256").update(refreshToken).digest("hex");
  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + 60 * 60;
  const accessToken = await new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(userId)
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(new TextEncoder().encode(secret));
  const expiresAt = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000).toISOString();
  statements.push(
    `INSERT INTO auth_sessions (id, user_id, refresh_hash, device_label, created_at, expires_at) VALUES (${q(sessionId)}, ${q(userId)}, ${q(refreshHash)}, ${q(`dev-${n}`)}, ${q(iso)}, ${q(expiresAt)});`,
  );
  sessions.push({ accessToken, accessTokenExpiresAt: new Date(exp * 1000).toISOString(), refreshToken, userId });
}

writeFileSync(sqlOut, statements.join("\n") + "\n");
process.stdout.write(JSON.stringify({ userId, sessions }) + "\n");
