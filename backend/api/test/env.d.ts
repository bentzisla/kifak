import type { D1Migration } from "cloudflare:test";
import type { Env as AppBindings } from "../src/env";

// `cloudflare:workers` types `env` as Cloudflare.Env; tell it about our bindings and the test-only migrations.
declare global {
  namespace Cloudflare {
    interface Env extends AppBindings {
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
