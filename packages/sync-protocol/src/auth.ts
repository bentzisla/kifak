import { z } from "zod";
import { IsoTimestamp } from "./primitives";

/** What anyone may see about a user (friends, search). Never include the email here. */
export const PublicUser = z.object({
  id: z.string().min(1),
  displayName: z.string(),
  handle: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  createdAt: IsoTimestamp,
});
export type PublicUser = z.infer<typeof PublicUser>;

export const Visibility = z.enum(["followers", "private"]);
export type Visibility = z.infer<typeof Visibility>;

/** POST /v1/auth/google: the Google OpenID Connect ID token the client obtained. */
export const GoogleAuthRequest = z.object({
  idToken: z.string().min(1).max(8192),
  deviceLabel: z.string().max(64).optional(),
});
export type GoogleAuthRequest = z.infer<typeof GoogleAuthRequest>;

/** Response of /v1/auth/google and /v1/auth/refresh. */
export const AuthResponse = z.object({
  accessToken: z.string().min(1),
  accessTokenExpiresAt: IsoTimestamp,
  refreshToken: z.string().min(1),
  user: PublicUser,
});
export type AuthResponse = z.infer<typeof AuthResponse>;

export const RefreshRequest = z.object({ refreshToken: z.string().min(1).max(512) });
export type RefreshRequest = z.infer<typeof RefreshRequest>;

/** GET /v1/me: the owner sees their own email and privacy switches. */
export const MeResponse = z.object({
  user: PublicUser.extend({
    email: z.string(),
    visibility: Visibility,
    searchable: z.boolean(),
  }),
});
export type MeResponse = z.infer<typeof MeResponse>;

/**
 * PATCH /v1/me. Only the fields present change; unknown keys are ignored. `handle` is length-bounded here and checked
 * by `validateHandle` (friends.ts) plus the Worker's blocklist, so a bad one answers 400 `handle_invalid`, and a taken
 * one 409 `handle_taken`.
 */
export const UpdateMeRequest = z.object({
  displayName: z.string().trim().min(1).max(40).optional(),
  handle: z.string().max(64).optional(),
  visibility: Visibility.optional(),
  searchable: z.boolean().optional(),
});
export type UpdateMeRequest = z.infer<typeof UpdateMeRequest>;

/**
 * POST /v1/me/previous-account: the signed-in learner's device holds a local store owned by another account `userId`,
 * whose sync log used `deviceId`. `deleted` is true when that account was deleted (DELETE /v1/me) while this device id
 * had synced to it: the store is then the learner's own progress and is adopted as guest progress. Asking needs both ids,
 * so knowing someone's account id alone never tells whether they deleted it.
 */
export const PreviousAccountRequest = z.object({
  userId: z.string().min(1).max(64),
  deviceId: z.string().min(1).max(64),
});
export type PreviousAccountRequest = z.infer<typeof PreviousAccountRequest>;

export const PreviousAccountResponse = z.object({ deleted: z.boolean() });
export type PreviousAccountResponse = z.infer<typeof PreviousAccountResponse>;

/** Every non-2xx JSON body from /v1/*; no stack traces, no personal data. */
export const ApiError = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
export type ApiError = z.infer<typeof ApiError>;
