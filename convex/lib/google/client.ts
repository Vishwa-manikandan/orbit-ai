import { isLoopback } from "../env";

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/calendar.events",
];

export type GoogleConfig = {
  clientId: string;
  clientSecret: string;
  encryptionKey: string;
  endpoints: { auth: string; token: string; revoke: string; gmail: string; calendar: string };
};

/** Null until the deployment has all three secrets; the UI then says so. */
export function googleConfig(env: Record<string, string | undefined>): GoogleConfig | null {
  const clientId = env.GOOGLE_CLIENT_ID;
  const clientSecret = env.GOOGLE_CLIENT_SECRET;
  const encryptionKey = env.TOKEN_ENCRYPTION_KEY;
  if (!clientId || !clientSecret || !encryptionKey) return null;

  // Tests run against a local stand-in for Google. Only a loopback address is
  // honoured, so this can never redirect real tokens to another host.
  const fake = env.GOOGLE_TEST_BASE_URL;
  const endpoints =
    fake && isLoopback(fake)
      ? {
          auth: `${fake}/auth`,
          token: `${fake}/token`,
          revoke: `${fake}/revoke`,
          gmail: `${fake}/gmail/v1/users/me`,
          calendar: `${fake}/calendar/v3`,
        }
      : {
          auth: "https://accounts.google.com/o/oauth2/v2/auth",
          token: "https://oauth2.googleapis.com/token",
          revoke: "https://oauth2.googleapis.com/revoke",
          gmail: "https://gmail.googleapis.com/gmail/v1/users/me",
          calendar: "https://www.googleapis.com/calendar/v3",
        };
  return { clientId, clientSecret, encryptionKey, endpoints };
}

export class GoogleError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** The user has to connect again; retrying cannot help. */
    readonly reconnect = false,
  ) {
    super(message);
    this.name = "GoogleError";
  }
}

export type TokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
};

export async function requestToken(
  config: GoogleConfig,
  params: Record<string, string>,
): Promise<TokenResponse> {
  const response = await fetch(config.endpoints.token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      ...params,
    }).toString(),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    const expired = body.error === "invalid_grant";
    throw new GoogleError(
      expired
        ? "Google access has expired or was removed. Connect Google again."
        : `Google refused the sign-in (${body.error ?? response.status}).`,
      response.status,
      expired,
    );
  }
  return (await response.json()) as TokenResponse;
}

export async function googleFetch<T>(
  accessToken: string,
  url: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const response = await fetch(url, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 204) return undefined as T;
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
    const detail = body.error?.message?.slice(0, 200) ?? "no detail";
    throw new GoogleError(
      `Google returned an error (${response.status}): ${detail}`,
      response.status,
      response.status === 401,
    );
  }
  return (await response.json()) as T;
}
