export function createFakeGoogle(options?: { now?: number; account?: string }): {
  sent: { threadId: string; mime: string }[];
  state: { failSend: number; revoked: boolean; tokenRequests: number; threadReads: number };
  threads: Map<string, { id: string; historyId: string; messages: unknown[] }>;
  events: unknown[];
  fetch: typeof fetch;
};
