import { ConvexError } from "convex/values";

/** The sentence written for the user, or `fallback` for anything unexpected. */
export function messageOf(cause: unknown, fallback = "That didn't work. Try again."): string {
  if (cause instanceof ConvexError && typeof cause.data === "string") return cause.data;
  return fallback;
}

type UserError = { error: string; retryAfterMs?: number };

/** Plain words for every error the sign-in flows can return. */
export function authMessage(userError: UserError): string {
  switch (userError.error) {
    case "INVALID_CREDENTIALS":
    case "USER_NOT_FOUND":
      return "That email and password don't match an account.";
    case "EMAIL_TAKEN":
      return "An account with this email already exists. Sign in instead.";
    case "EMAIL_NOT_FOUND":
      return "No account uses that email.";
    case "INVALID_EMAIL":
      return "Enter a valid email address.";
    case "PASSWORD_TOO_SHORT":
      return "Use at least 10 characters.";
    case "PASSWORD_TOO_LONG":
      return "That password is too long.";
    case "PASSWORD_TOO_COMMON":
      return "That password is too common. Choose another one.";
    case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
      return "A password can't start or end with a space.";
    case "MISSING_SECRET":
    case "INVALID_CHALLENGE":
      return "Open the link in the same browser you started from, or ask for a new one.";
    case "WRONG_USER":
    case "NOT_LOGGED_IN":
      return "Sign in to that account first, then open the link again.";
    case "INCORRECT_CODE":
      return "This link has expired or was already used. Ask for a new one.";
    case "RATE_LIMITED": {
      const minutes = Math.max(1, Math.ceil((userError.retryAfterMs ?? 60_000) / 60_000));
      return `Too many tries. Wait ${minutes} minute${minutes === 1 ? "" : "s"} and try again.`;
    }
    default:
      return "Something went wrong. Try again.";
  }
}
