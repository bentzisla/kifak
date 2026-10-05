import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ZodType } from "zod";
import type { AppEnv } from "../env";

/**
 * Reads a request body as text, refusing more than `maxBytes` with 413. The Content-Length header is checked
 * first (cheap, rejects before reading), and the stream is counted as well because a chunked body has no length
 * and a client can lie in the header. Reading stops as soon as the limit is crossed.
 */
export async function readBodyText(req: Request, maxBytes: number): Promise<string> {
  const declared = req.headers.get("content-length");
  if (declared !== null && /^\d+$/.test(declared) && Number(declared) > maxBytes) throw tooLarge();
  if (!req.body) return "";

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge();
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(all);
}

const tooLarge = () => new HTTPException(413, { message: "Request body is too large." });
const malformed = () => new HTTPException(400, { message: "Malformed request." });

/** The parsed JSON of a bounded body, as `unknown`. Throws 413 (too large) or 400 (not JSON); onError renders them. */
export async function readJson(c: Context<AppEnv>, maxBytes: number): Promise<unknown> {
  const text = await readBodyText(c.req.raw, maxBytes);
  try {
    return JSON.parse(text);
  } catch {
    throw malformed();
  }
}

/** Bounded JSON body validated against a Zod schema; a mismatch is a generic 400 (no schema detail is echoed back). */
export async function readValidated<T>(c: Context<AppEnv>, schema: ZodType<T>, maxBytes: number): Promise<T> {
  const parsed = schema.safeParse(await readJson(c, maxBytes));
  if (!parsed.success) throw malformed();
  return parsed.data;
}

/** Small JSON bodies (auth, profile): nothing legitimate there is anywhere near this. */
export const SMALL_BODY_BYTES = 16 * 1024;
