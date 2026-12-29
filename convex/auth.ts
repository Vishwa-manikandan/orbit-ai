import { setupEmailPassword } from "@convex-dev/auth/methods/email-password/server";
import { setupConvexAuth } from "@convex-dev/auth/server";
import type { ComponentApi as ResendApi } from "@convex-dev/resend/_generated/component.js";
import { makeFunctionReference } from "convex/server";
import { components, internal } from "./_generated/api";
import { siteUrl } from "./lib/env";

const auth = setupConvexAuth({ component: components.auth });
export const { signOut, refreshSession, isAuthenticated } = auth;

// Named rather than imported from `internal`: the generated API includes this
// file, so using it here would make the types circular.
const deliver = makeFunctionReference<"mutation">(
  "mailer:deliver",
) as unknown as ResendApi["lib"]["sendEmail"];
const site = siteUrl();

export const {
  signUpWithEmailPassword,
  completeSignUpWithEmailPassword,
  signInWithEmailPassword,
  changePassword,
  startChangeEmail,
  completeChangeEmail,
  startPasswordRecovery,
  checkPasswordRecovery,
  completePasswordRecovery,
} = setupEmailPassword(auth, {
  component: components.authEmail,
  passwordComponent: components.authPassword,
  emailSender: {
    kind: "resend",
    // Our own mutation, with the same signature as the Resend component's. It
    // forwards to Resend, or keeps the message locally during development.
    sendEmail: deliver,
    // The mailer reads the real key itself, so it never crosses a component
    // boundary as an argument.
    apiKey: "managed-by-mailer",
    from: process.env.EMAIL_FROM ?? "Orbit <no-reply@localhost>",
  },
  urls: {
    signUp: `${site}/verify-email`,
    changeEmail: `${site}/change-email`,
    recovery: `${site}/reset-password`,
  },
}).attachUserCallbacks({ createUser: internal.users.create });
