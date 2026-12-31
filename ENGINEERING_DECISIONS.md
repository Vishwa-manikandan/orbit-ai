# What happens if you approve an email twice?

Suppose you approve a reply on your phone, then click Send in a second tab before the first tab updates. Orbit has to decide which request may contact Gmail.

## Try three cases

![Orbit approval screen](screenshots/approvals.png)

<details>
<summary><strong>Two tabs approve the same draft. Which one sends it?</strong></summary>

The server checks the owner and claims the draft in a Convex mutation. The first successful claim changes the state from `draft` to `sending`. The other request sees that state or the completed send and cannot claim it again.

</details>

<details>
<summary><strong>You edit the reply after Orbit requests approval. Is the old approval valid?</strong></summary>

The claim compares the last update with the approval timestamp. If the draft changed later, the server rejects the stale approval. A reply also keeps the recipient selected when it was drafted.

</details>

<details>
<summary><strong>Gmail might have accepted the message, but the connection drops. Retry?</strong></summary>

A missing response leaves delivery uncertain. Orbit can record that ambiguity and ask the user to check Sent. Blind retries could deliver the same email twice. This choice makes an interrupted send less convenient in exchange for reducing duplicates.

</details>

## Where the checks live

```mermaid
sequenceDiagram
  participant U as User
  participant A as Orbit
  participant D as Convex
  participant G as Gmail
  U->>A: Approve draft
  A->>D: Check owner, version and state
  alt Draft changed or already claimed
    D-->>A: Reject claim
    A-->>U: Ask for review
  else Claim succeeds
    D-->>A: Mark sending
    A->>G: Send approved reply
    alt Confirmed
      G-->>A: Accepted
      A->>D: Record sent
    else Delivery unknown
      A->>D: Record uncertainty
    end
  end
```

[The agent loop](convex/lib/agentLoop.ts) plans work. [The Google integration](convex/google.ts) implements `claimDraft` and `settleDraft`. Keeping the state transition on the server protects against two clients acting on the same stale screen.

## Verify locally

Follow the [test setup](README.md#tests). The browser suite uses [a Google stand-in](tests/fixtures/fake-google.mjs) and [a local model fixture](tests/fixtures/mock-llm-server.mjs). Those tests can exercise the interface without credentials. Live provider behavior needs a separate check.

For a manual regression check, open the same draft in two sessions with the test provider, approve both, and inspect the provider's accepted message count. The expected count for a successful delivery is one.

---

[Project overview](README.md) · [Workflow configuration](.github/workflows/ci.yml) · [More projects](https://github.com/Vishwa-manikandan)
