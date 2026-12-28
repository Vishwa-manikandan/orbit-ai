type FakeEvent = {
  id: string;
  summary: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  attendees?: { email: string; responseStatus?: string }[];
};

export function createFakeGoogle(options?: { now?: number; account?: string }): {
  sent: { threadId?: string; mime: string }[];
  state: {
    failSend: number;
    failCalendar: number;
    revoked: boolean;
    tokenRequests: number;
    threadReads: number;
    revokeRequests: number;
  };
  threads: Map<string, { id: string; historyId: string; messages: unknown[] }>;
  events: FakeEvent[];
  calendarWrites: { method: string; id: string; sendUpdates: string | null }[];
  fetch: typeof fetch;
};
