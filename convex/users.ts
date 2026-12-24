import { ConvexError, v } from "convex/values";
import { components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { currentUserId, requireUserId } from "./lib/authz";
import { isTimeZone } from "./lib/time";

/** Called by the auth component once per new account. */
export const create = internalMutation({
  args: {
    method: v.object({
      name: v.literal("emailPassword"),
      profile: v.object({}),
    }),
  },
  returns: v.id("users"),
  handler: async (ctx): Promise<Id<"users">> => ctx.db.insert("users", {}),
});

/** Null when signed out: the app reads this while a session starts and ends. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const userId = await currentUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    if (!user) throw new ConvexError("Your account could not be found.");
    const email: string | null = await ctx.runQuery(
      components.authEmail.verifiedEmails.getPrimaryEmail,
      { userId },
    );
    return {
      name: user.name ?? null,
      email,
      timeZone: user.timeZone ?? null,
      onboarded: Boolean(user.onboardedAt),
    };
  },
});

export const updateProfile = mutation({
  args: { name: v.string(), timeZone: v.string() },
  returns: v.null(),
  handler: async (ctx, { name, timeZone }) => {
    const userId = await requireUserId(ctx);
    const clean = name.replace(/\s+/g, " ").trim();
    if (!clean) throw new ConvexError("Enter your name.");
    if (clean.length > 80) throw new ConvexError("Keep your name under 80 characters.");
    if (!isTimeZone(timeZone)) throw new ConvexError("Choose a time zone from the list.");
    await ctx.db.patch(userId, { name: clean, timeZone });
    return null;
  },
});

export const finishOnboarding = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const user = await ctx.db.get(userId);
    if (!user?.name) throw new ConvexError("Add your name first.");
    if (!user.onboardedAt) await ctx.db.patch(userId, { onboardedAt: Date.now() });
    return null;
  },
});

export const profile = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId);
    return { name: user?.name ?? "", timeZone: user?.timeZone ?? "UTC" };
  },
});
