import type { ApiError } from "@app/sync-protocol";
import type { Context, ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import { routePath } from "hono/route";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { AppEnv } from "./env";

const CODES: Record<number, string> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  405: "method_not_allowed",
  409: "conflict",
  413: "payload_too_large",
  429: "rate_limited",
};

/** The one shape of every non-2xx JSON body (ApiError). Messages are written by us, never copied from an exception. */
export function apiError(c: Context<AppEnv>, status: ContentfulStatusCode, code: string, message: string) {
  return c.json<ApiError>({ error: { code, message } }, status);
}

/** The registered pattern of the handler that was running (`/v1/users/:userId/summary`); never the requested path. */
function patternOf(c: Context<AppEnv>): string {
  try {
    return routePath(c);
  } catch {
    return "";
  }
}

/**
 * Last-resort error handler. Never returns a stack trace or exception text, and never logs request
 * bodies, headers, tokens, emails or URLs (ADR 0007 §7: no personal data in logs). The log line has the request id, the
 * method, the ROUTE PATTERN (`/v1/users/:userId/summary`, never the path that was requested: paths can hold invite
 * codes and user ids), the response status and the error class; Workers Logs (observability in wrangler.jsonc) keeps it.
 */
export const onError: ErrorHandler<AppEnv> = (err, c) => {
  if (err instanceof HTTPException) {
    return apiError(c, err.status, CODES[err.status] ?? `http_${err.status}`, err.message || "Request failed.");
  }
  console.error(
    JSON.stringify({
      requestId: c.get("requestId"),
      method: c.req.method,
      route: patternOf(c),
      status: 500,
      error: err instanceof Error ? err.name : "unknown",
    }),
  );
  return apiError(c, 500, "internal_error", "Something went wrong. Please try again.");
};
