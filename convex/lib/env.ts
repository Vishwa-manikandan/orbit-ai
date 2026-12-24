/** Where the web app is served. Emailed links and OAuth redirects point here. */
export function siteUrl(): string {
  return (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

export function isLoopback(url: string): boolean {
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** True only while the app itself is served from this machine. */
export function isLocalDevelopment(): boolean {
  return isLoopback(siteUrl());
}
