# Architecture Decision Records

ADRs are the **source of truth for decisions**. Workers follow accepted ADRs. To change one, propose a new ADR (or an
amendment) in your task note; the coordinator accepts it and marks the old one `Superseded by NNNN`.

| # | Title | Status |
|---|---|---|
| [0001](0001-delivery-platform.md) | Delivery platform: one installable PWA for iPhone (iOS 18.4+) and desktop | Accepted |
| [0002](0002-frontend-stack.md) | Frontend stack, monorepo layout and tooling | Accepted |
| [0003](0003-local-first-data-and-sync.md) | Local-first data (Dexie) and custom sync protocol | Accepted |
| [0004](0004-backend-and-hosting.md) | Backend: Hono on one Cloudflare Worker + D1; Node + SQLite self-host | Accepted |
| [0005](0005-auth-and-e2e-encryption.md) | Accounts, sessions and end-to-end encryption | Accepted |
| [0006](0006-data-sources-and-licensing.md) | Food & exercise data sources, lookup tiers and licensing | Accepted |
| [0007](0007-sync-refinements.md) | Sync refinements: device clock, causal stamping, tombstones, leader election (amends 0003 §5, §8, §11) | Accepted |
| [0008](0008-ask-your-ai.md) | Ask your AI: photo food logging through the user's own assistant (share or copy out, paste the answer back) | Accepted |

## Template

```markdown
# ADR-NNNN: Title
- Status: Proposed | Accepted (YYYY-MM-DD) | Superseded by NNNN
- Inputs: research docs / sections this decision rests on

## Context        — forces, constraints, what must be true
## Decision       — what we do, precisely enough to implement
## Consequences   — good, bad, and what it rules out
## Alternatives   — what we rejected and why (one line each)
## Verification   — spikes/tests that must confirm this decision, and who owns them
```
