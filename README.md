# Orbit AI

![Orbit AI — Meet on Friday? → Friday at 10 is open → Approve the invitation](docs/motion/workflow.svg)

**TypeScript · Next.js · React · Convex · Zod · Vitest · Playwright**

Orbit is a personal assistant for email, calendar and follow-ups. It reads your Gmail and Google Calendar, tells you what needs you today, writes replies and new emails, and keeps your calendar. Orbit sends an email or adds an event only after you approve it.

**[Try the interactive simulation ↗](https://vishwa-agent-demos.funnycurio512.chatgpt.site/#orbit)** — Check a calendar conflict, edit an invitation and test a duplicate approval. No Google account or real invitations.

**[What happens if you approve an email twice?](ENGINEERING_DECISIONS.md)** · [Run locally](#run-it-on-your-computer) · [Browser tests](#tests) · [CI runs](https://github.com/Vishwa-manikandan/orbit-ai/actions/workflows/ci.yml)

[Walk through a double click, a stale draft and an interrupted send](ENGINEERING_DECISIONS.md#try-three-cases) with no Google account.

Every account is separate, every number on screen comes from the person's own data, and every step Orbit takes is recorded.

![Home](screenshots/home.png)

| Approvals | Inbox |
| --- | --- |
| ![Approvals](screenshots/approvals.png) | ![Inbox](screenshots/inbox.png) |

![Orbit on a phone](screenshots/phone.png)

## What people can do

1. **Create an account** with an email address and password, and confirm the address from an emailed link.
2. **Answer a short welcome**: name, time zone, and whether to connect Google.
3. **Connect Google**, or skip it and use follow-ups and their own events on their own.
4. **Start the day on Home**: a written brief, waiting approvals, open follow-ups, email waiting for a reply, and today's schedule.
5. **Ask in plain words**, from Chat or from anywhere with Ctrl K (⌘K on a Mac).
6. **Approve or decline** each email or event Orbit prepares, after seeing exactly what it is.
7. **Work in the inbox**: read, reply, write new emails, download attachments, and mark what needs no answer. Drafts save by themselves.
8. **Plan the week** in Calendar: add, change and delete events in Google Calendar, with guests.
9. **Look back** in Activity at every request, step and decision.
10. **Stay in control** in Settings: change the email or password, download all data, disconnect Google, or delete the account.

## Run it on your computer

You need Node.js 22 or newer. You do not need a Convex, Google or email account to start.

```bash
npm install
npx convex dev      # first terminal: starts a local backend and writes .env.local
npm run dev         # second terminal: http://localhost:3000
```

Create an account in the app. On your own computer no email is sent. Read the confirmation link with:

```bash
npx convex run mailer:latest '{"to":"you@example.com"}'
```

Open the link in the same browser that you signed up in. This shortcut works only while `SITE_URL` is a local address.

## Put it online

All secrets live on the Convex deployment and never reach the browser. Set each one with `npx convex env set NAME value`, adding `--prod` for production.

| Name | Needed for | Value |
| --- | --- | --- |
| `SITE_URL` | everything | The https address of the web app |
| `RESEND_API_KEY` | sign-up and password reset | A [Resend](https://resend.com) API key |
| `EMAIL_FROM` | sign-up and password reset | `Orbit <hello@your-domain>`, on a domain verified in Resend |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Gmail and Calendar | See below |
| `TOKEN_ENCRYPTION_KEY` | Gmail and Calendar | `openssl rand -base64 32` |
| `OPENAI_API_KEY` | free-form requests (optional) | A key for OpenAI or a compatible provider |
| `OPENAI_MODEL`, `OPENAI_BASE_URL` | optional | A different model or provider |

The public pages (front page, privacy policy, terms) show who runs the site. Set these where the web app is **built**. They are visible to everyone:

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | The https address, for link previews and the sitemap |
| `NEXT_PUBLIC_OPERATOR_NAME` | The person or company that runs the site |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Where people can ask about their data |

Read `app/(public)/privacy/page.tsx` and `app/(public)/terms/page.tsx` before you open the site. They describe what the code does, but they are not legal advice, and local law may ask for more.

Then deploy the backend with `npx convex deploy`, and host the Next.js app anywhere that runs Node, with `NEXT_PUBLIC_CONVEX_URL` set to the deployment's address when it builds.

Without `RESEND_API_KEY`, a public deployment refuses new sign-ups instead of creating accounts that nobody can confirm.

### Google

1. In the Google Cloud console, create a project and turn on the **Gmail API** and the **Google Calendar API**.
2. Set up the OAuth consent screen with the scopes `gmail.readonly`, `gmail.send` and `calendar.events`.
3. Create an OAuth client of type **Web application** with the redirect address `https://your-site/connect/google`. For local work add `http://localhost:3000/connect/google`.

While the consent screen is in testing, only the test users you list can connect, and Google ends their connection after 7 days. `gmail.readonly` is a restricted scope, so opening Orbit to the public needs Google's verification, which can include a security assessment. Plan time for it. Google also asks for a public front page and a privacy policy, which are at `/` and `/privacy`.

### Language model

Without a model, Orbit understands a fixed set of requests: finding and summarizing email, drafting replies, writing to an address you give, meetings and clashes, meeting preparation, adding an event, and follow-ups. With a model it accepts free wording and can combine steps. Settings shows which one is active.

With a model, the parts of an email or calendar that a request needs are sent to that provider.

## How it works

```text
Browser (Next.js) ──── live queries ────► Convex
                                            │
        a request ─────────────────────────►│ 1. plan with the model, or the built-in planner
                                            │ 2. check each step's input with Zod
                                            │ 3. run the safe steps and feed results back
                                            │ 4. stop at any step that sends something
        approve or decline ────────────────►│ 5. carry it out once, or end the run
                                            │ 6. record every step
Google ◄──── sync every 10 minutes ─────────┘
```

- `convex/orchestrator.ts` runs a request. `convex/lib/agentLoop.ts` is the loop, and `convex/lib/tools.ts` lists the tools.
- `convex/google.ts` handles connecting, syncing, sending and disconnecting. `convex/lib/google/` talks to Google.
- `convex/calendar.ts` writes events, `convex/account.ts` exports and deletes accounts, and `convex/cleanup.ts` settles work that was cut off.
- `convex/lib/authz.ts` identifies the signed-in person. Every public function starts there.
- `app/(public)`, `app/(auth)`, `app/(setup)` and `app/(app)` hold the public, signing-in, first-run and main screens.

## Security

- The server works out who is asking from the session. No function accepts a user id from the browser.
- Google tokens are encrypted with AES-GCM before they are stored, and disconnecting revokes them and deletes the synced data.
- Sending needs an approval on the server. The recipient is fixed when the draft is made, so mail that arrives later cannot redirect an approved reply. An approved email is sent at most once, also when the browser closes right after the approval.
- Attachments are read from Gmail only when someone downloads one. They are never stored or opened in the page.
- Deleting an account needs the password, ends every session at once, gives back the Google access, and removes the data.
- Sign-in, sign-up, email and requests are rate limited.
- Text from emails is treated as data. Remote images in answers are blocked, and other sites cannot frame the app.

## Tests

```bash
npm run typecheck
npm test                          # unit and backend tests
npx playwright install chromium   # once
npm run test:e2e                  # the whole app in a browser, on desktop and phone sizes
npm run build
```

GitHub runs all of these for every pull request (`.github/workflows/ci.yml`).

The browser tests start everything themselves on a local deployment. They use local stand-ins for Google (`tests/fixtures/fake-google.mjs`) and for the language model (`tests/fixtures/mock-llm-server.mjs`), so they need no keys and send nothing. Sign-ups are limited per hour, also locally: if repeated runs report "Too many tries", stop the backend and delete `.convex/local`, which also deletes your local accounts.

## Limits

- The real Google, Resend and OpenAI services are not part of the automated tests. Try each one with your own keys before you invite people.
- Orbit syncs up to 40 inbox conversations from the last 30 days, and the main calendar from 7 days back to 60 days ahead.
- Emails are plain text, and files cannot be attached to them. Attachments over 8 MB open in Gmail instead.
- A change to a repeating event affects only that day.
- An event made before Google was connected stays in Orbit.
- There is no second sign-in step (two-factor) yet.

## License

[MIT](LICENSE)
