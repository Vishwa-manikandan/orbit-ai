import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import type { FullConfig } from "@playwright/test";
import { setEnv } from "./convex";

/** Points the local backend at the stand-in for Google. */
export default function globalSetup(config: FullConfig) {
  const local = readFileSync(".env.local", "utf8");
  if (!/^NEXT_PUBLIC_CONVEX_URL=http:\/\/(127\.0\.0\.1|localhost):/m.test(local)) {
    throw new Error("These tests change server settings, so they run only on a local deployment.");
  }
  setEnv({
    SITE_URL: String(config.projects[0].use.baseURL),
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
    GOOGLE_TEST_BASE_URL: "http://127.0.0.1:4600",
    TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  });
}
