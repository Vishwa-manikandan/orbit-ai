import { ConvexError } from "convex/values";
import { internal } from "../../_generated/api";
import type { Doc, Id } from "../../_generated/dataModel";
import type { ActionCtx } from "../../_generated/server";
import { decryptSecret, encryptSecret } from "../crypto";
import { GoogleError, googleConfig, requestToken, type GoogleConfig } from "./client";

export function readConfig(): GoogleConfig | null {
  return googleConfig(process.env as Record<string, string | undefined>);
}

export function requireConfig(): GoogleConfig {
  const value = readConfig();
  if (!value) throw new ConvexError("Google isn't set up on this Orbit server yet.");
  return value;
}

export function googleMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Google didn't answer. Try again.";
}

/** A usable access token, refreshed when it is about to expire. */
export async function accessTokenFor(
  ctx: ActionCtx,
  google: GoogleConfig,
  connection: Doc<"connections">,
): Promise<string> {
  if (connection.accessTokenExpiresAt > Date.now() + 60_000) {
    return decryptSecret(connection.accessToken, google.encryptionKey, connection.userId);
  }
  const tokens = await requestToken(google, {
    grant_type: "refresh_token",
    refresh_token: await decryptSecret(
      connection.refreshToken,
      google.encryptionKey,
      connection.userId,
    ),
  });
  await ctx.runMutation(internal.google.updateAccessToken, {
    connectionId: connection._id,
    accessToken: await encryptSecret(tokens.access_token, google.encryptionKey, connection.userId),
    accessTokenExpiresAt: Date.now() + tokens.expires_in * 1000,
  });
  return tokens.access_token;
}

export type GoogleSession = {
  google: GoogleConfig;
  connection: Doc<"connections">;
  token: string;
};

/** Everything a call to Google on a person's behalf needs, or the reason there is none. */
export async function openSession(ctx: ActionCtx, userId: Id<"users">): Promise<GoogleSession> {
  const google = requireConfig();
  const connection: Doc<"connections"> | null = await ctx.runQuery(
    internal.google.connectionFor,
    { userId },
  );
  if (!connection) throw new ConvexError("Connect Google in Settings first.");
  try {
    return { google, connection, token: await accessTokenFor(ctx, google, connection) };
  } catch (error) {
    if (error instanceof GoogleError && error.reconnect) {
      await ctx.runMutation(internal.google.markReconnect, {
        userId,
        error: googleMessage(error),
      });
    }
    throw new ConvexError(googleMessage(error));
  }
}
