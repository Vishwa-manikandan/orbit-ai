import { execFileSync } from "node:child_process";

/** Runs the Convex CLI, on a local deployment only. */
export function convex(...args: string[]): string {
  return execFileSync("npx", ["convex", ...args], {
    encoding: "utf8",
    shell: process.platform === "win32",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export function setEnv(values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) convex("env", "set", name, value);
}

export function unsetEnv(...names: string[]) {
  for (const name of names) convex("env", "unset", name);
}
