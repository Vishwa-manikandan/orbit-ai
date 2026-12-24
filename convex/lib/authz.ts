import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx, MutationCtx, QueryCtx } from "../_generated/server";

// Actions can run queries too; the library's parameter type only names the
// query and mutation form.
type AuthCtx = Parameters<typeof getAuthUserId>[0];

/**
 * Every public function starts here. The user id comes from the verified session
 * token, never from an argument, so a caller cannot ask for someone else's data.
 */
export async function requireUserId(
  ctx: QueryCtx | MutationCtx | ActionCtx,
): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx as AuthCtx);
  if (!userId) throw new ConvexError("Please sign in to continue.");
  return userId;
}

/**
 * Loads a document only if it belongs to the user. Missing and not-yours are
 * the same answer on purpose, so ids cannot be probed.
 */
export function owned<T extends { userId: Id<"users"> }>(
  doc: T | null,
  userId: Id<"users">,
  label = "Item",
): T {
  if (!doc || doc.userId !== userId) throw new ConvexError(`${label} not found.`);
  return doc;
}
