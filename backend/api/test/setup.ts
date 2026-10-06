import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

// Idempotent: applied migrations are recorded in d1_migrations, so every test file can run this.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
