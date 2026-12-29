/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as activity from "../activity.js";
import type * as agent from "../agent.js";
import type * as approvals from "../approvals.js";
import type * as auth from "../auth.js";
import type * as calendar from "../calendar.js";
import type * as chat from "../chat.js";
import type * as cleanup from "../cleanup.js";
import type * as crons from "../crons.js";
import type * as google from "../google.js";
import type * as home from "../home.js";
import type * as inbox from "../inbox.js";
import type * as lib_agentLoop from "../lib/agentLoop.js";
import type * as lib_authz from "../lib/authz.js";
import type * as lib_crypto from "../lib/crypto.js";
import type * as lib_email from "../lib/email.js";
import type * as lib_env from "../lib/env.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_google_calendar from "../lib/google/calendar.js";
import type * as lib_google_client from "../lib/google/client.js";
import type * as lib_google_gmail from "../lib/google/gmail.js";
import type * as lib_google_session from "../lib/google/session.js";
import type * as lib_limits from "../lib/limits.js";
import type * as lib_llmPlanner from "../lib/llmPlanner.js";
import type * as lib_llmProvider from "../lib/llmProvider.js";
import type * as lib_planner from "../lib/planner.js";
import type * as lib_policy from "../lib/policy.js";
import type * as lib_runGuard from "../lib/runGuard.js";
import type * as lib_stream from "../lib/stream.js";
import type * as lib_time from "../lib/time.js";
import type * as lib_tools from "../lib/tools.js";
import type * as lib_types from "../lib/types.js";
import type * as lib_when from "../lib/when.js";
import type * as mailer from "../mailer.js";
import type * as messages from "../messages.js";
import type * as orchestrator from "../orchestrator.js";
import type * as ownership from "../ownership.js";
import type * as runtime from "../runtime.js";
import type * as tasks from "../tasks.js";
import type * as threads from "../threads.js";
import type * as users from "../users.js";
import type * as workspace from "../workspace.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  activity: typeof activity;
  agent: typeof agent;
  approvals: typeof approvals;
  auth: typeof auth;
  calendar: typeof calendar;
  chat: typeof chat;
  cleanup: typeof cleanup;
  crons: typeof crons;
  google: typeof google;
  home: typeof home;
  inbox: typeof inbox;
  "lib/agentLoop": typeof lib_agentLoop;
  "lib/authz": typeof lib_authz;
  "lib/crypto": typeof lib_crypto;
  "lib/email": typeof lib_email;
  "lib/env": typeof lib_env;
  "lib/errors": typeof lib_errors;
  "lib/google/calendar": typeof lib_google_calendar;
  "lib/google/client": typeof lib_google_client;
  "lib/google/gmail": typeof lib_google_gmail;
  "lib/google/session": typeof lib_google_session;
  "lib/limits": typeof lib_limits;
  "lib/llmPlanner": typeof lib_llmPlanner;
  "lib/llmProvider": typeof lib_llmProvider;
  "lib/planner": typeof lib_planner;
  "lib/policy": typeof lib_policy;
  "lib/runGuard": typeof lib_runGuard;
  "lib/stream": typeof lib_stream;
  "lib/time": typeof lib_time;
  "lib/tools": typeof lib_tools;
  "lib/types": typeof lib_types;
  "lib/when": typeof lib_when;
  mailer: typeof mailer;
  messages: typeof messages;
  orchestrator: typeof orchestrator;
  ownership: typeof ownership;
  runtime: typeof runtime;
  tasks: typeof tasks;
  threads: typeof threads;
  users: typeof users;
  workspace: typeof workspace;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authEmail: import("@convex-dev/auth/components/email/_generated/component.js").ComponentApi<"authEmail">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  resend: import("@convex-dev/resend/_generated/component.js").ComponentApi<"resend">;
};
