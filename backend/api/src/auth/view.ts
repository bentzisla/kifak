import type { AuthResponse, MeResponse, PublicUser } from "@app/sync-protocol";
import type { users } from "../db/schema";

type UserRow = typeof users.$inferSelect;

/** What other users may see. Built field by field, so a column added to `users` later is never exposed by accident. */
export const toPublicUser = (u: UserRow): PublicUser => ({
  id: u.id,
  displayName: u.displayName,
  handle: u.handle,
  avatarUrl: u.avatarUrl,
  createdAt: u.createdAt,
});

/** What the owner sees about their own account (adds the email and the privacy switches). */
export const toMeUser = (u: UserRow): MeResponse["user"] => ({
  ...toPublicUser(u),
  email: u.email,
  visibility: u.visibility,
  searchable: u.searchable,
});

export const authResponse = (
  access: { token: string; expiresAt: Date },
  refreshToken: string,
  user: UserRow,
): AuthResponse => ({
  accessToken: access.token,
  accessTokenExpiresAt: access.expiresAt.toISOString(),
  refreshToken,
  user: toPublicUser(user),
});
