import { drizzle } from "drizzle-orm/d1";
import type { Env } from "../env";
import * as schema from "./schema";

/** Bytes the database held after the latest D1 batch this isolate ran; undefined until the first one. Per isolate, like the rate limits. */
let lastSeenSizeBytes: number | undefined;

/**
 * D1 reports the database size in `meta.size_after` of every result, so the size is known without a query of its own.
 * Only batches pass through here (Drizzle hides the meta of single statements); the sync route starts with one, so a
 * sync always checks the size as of its own first read.
 */
export const lastSeenDbSize = (): number | undefined => lastSeenSizeBytes;

type WithMeta = { meta?: { size_after?: unknown } };

/** The binding, with every batch result's `size_after` noted. Everything else is passed through untouched. */
const observingSize = (d1: D1Database): D1Database =>
  new Proxy(d1, {
    get(target, prop) {
      if (prop === "batch") {
        return async (statements: D1PreparedStatement[]) => {
          const results = await target.batch(statements);
          for (const r of results as WithMeta[]) {
            const size = r.meta?.size_after;
            if (typeof size === "number" && Number.isFinite(size) && size >= 0) lastSeenSizeBytes = size;
          }
          return results;
        };
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

/** The only place the D1 driver is imported; moving to libsql or Postgres means swapping this file. */
export const db = (env: Pick<Env, "DB">) => drizzle(observingSize(env.DB), { schema });

export type Db = ReturnType<typeof db>;
