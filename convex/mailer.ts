import { v } from "convex/values";
import { components } from "./_generated/api";
import { internalMutation, internalQuery } from "./_generated/server";
import { isLocalDevelopment } from "./lib/env";

/**
 * Delivers account email (confirmation, password reset, security notices).
 *
 * - With RESEND_API_KEY set, the message goes out through Resend.
 * - Without it, and only while SITE_URL is a loopback address, the message is
 *   stored in `devEmails` and printed to the Convex log so a developer can open
 *   the link.
 * - Anywhere else it throws, so a public deployment fails loudly instead of
 *   accepting sign-ups that nobody can confirm.
 */
export const deliver = internalMutation({
  args: {
    from: v.string(),
    to: v.array(v.string()),
    subject: v.optional(v.string()),
    text: v.optional(v.string()),
    html: v.optional(v.string()),
    options: v.object({
      apiKey: v.string(),
      initialBackoffMs: v.number(),
      retryAttempts: v.number(),
      testMode: v.boolean(),
    }),
  },
  returns: v.string(),
  handler: async (ctx, { options, ...message }): Promise<string> => {
    const apiKey = process.env.RESEND_API_KEY;
    if (apiKey) {
      return await ctx.runMutation(components.resend.lib.sendEmail, {
        ...message,
        options: { ...options, apiKey },
      });
    }
    if (!isLocalDevelopment()) {
      throw new Error(
        "Email delivery is not configured. Set RESEND_API_KEY and EMAIL_FROM on the Convex deployment.",
      );
    }
    const id = await ctx.db.insert("devEmails", {
      to: message.to.join(", ").toLowerCase(),
      subject: message.subject ?? "",
      text: message.text ?? "",
      createdAt: Date.now(),
    });
    console.info(`[dev email] To: ${message.to.join(", ")}\n${message.subject}\n\n${message.text}`);
    return id;
  },
});

/** Local development only: `npx convex run mailer:latest '{"to":"you@example.com"}'`. */
export const latest = internalQuery({
  args: { to: v.string() },
  handler: async (ctx, { to }) => {
    const email = await ctx.db
      .query("devEmails")
      .withIndex("by_to", (q) => q.eq("to", to.toLowerCase()))
      .order("desc")
      .first();
    return email ? { subject: email.subject, text: email.text } : null;
  },
});
