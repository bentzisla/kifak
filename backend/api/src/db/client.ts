import { drizzle } from "drizzle-orm/d1";
import type { Env } from "../env";
import * as schema from "./schema";

/** The only place the D1 driver is imported; moving to libsql or Postgres means swapping this file. */
export const db = (env: Pick<Env, "DB">) => drizzle(env.DB, { schema });

export type Db = ReturnType<typeof db>;
