# Model & account routing

Coordinator policy for choosing an agent/model per task. Update the quota snapshot whenever you check it
(`orca account list --json` → `result.rateLimits`; `agy usage`). Orca launches workers with
`orca orchestration worker-start --agent <agent> --model <id> [--effort <level>]`.

## Available (snapshot 2026-12-06 16:55 EST)
| Agent (Orca id) | Account / plan | Models | Quota state |
|---|---|---|---|
| `antigravity` | ravi104@purdue.edu (GCP, **active**) | Gemini 4 Carbon (low/medium/high), Gemini 4 Neon (low/medium/high/xhigh), Gemini 4 Hydrogen (low/medium/high), Gemini 4 Argon (low/medium/high), Gemini 3.8/3.7/3.6 Flash, Gemini 3.1 Pro, Claude Opus 5.5 (low/medium/high/max), Claude Sonnet 5.5 (low/medium/high/max) | every model bucket at 0 % used (10:20 and 16:55); carries every worker (3–8 at a time) |
| `antigravity` | kav1nraavii@gmail.com (consumer, inactive) | same | Gemini five-hour 100%, weekly 29% — fallback only |
| `codex` | ChatGPT Plus | — | **Do not use** (user decision 2026-12-06 13:32) |
| `claude` | Claude Pro | Claude Code models | session 2%, weekly 33% (16:55; weekly resets Sat 14:59). Barely used: `--agent claude` is the only fallback author or reviewer (whether to keep it is a pending user question) |
| `copilot` | GitHub Free | — | **Do not use** (user decision 2026-12-06 13:32) |

Capacity note (2026-12-06 21:37–21:50): Gemini 4 Neon returned "temporarily at capacity" for about 15 minutes
while Claude kept working. A worker that has not changed anything yet moves to the fallback column at once
(B2c → claude-sonnet); a worker with work in progress gets a continue hand-off after a few minutes (B6a).

Since 2026-12-06 13:32 the user does not allow the ChatGPT (Codex) or GitHub Copilot plans for this project. Every
worker runs on `antigravity` (Gemini + Claude); `claude` (Claude Pro through Claude Code) is the only fallback agent.

Antigravity model ids (pass verbatim to `--model`): `gemini-4-carbon-{low,medium,high}`,
`gemini-4-neon-{low,medium,high,xhigh}`, `gemini-4-hydrogen-{low,medium,high}`, `gemini-4-argon-{low,medium,high}`,
`gemini-3.8-flash-{low,medium,high}`, `claude-opus-5-5-{low,medium,high,max}`,
`claude-sonnet-5-5-{low,medium,high,max}`.

## Routing policy (strengths → task types)
| Task type | Primary | Fallback | Why |
|---|---|---|---|
| Coordination, final architecture calls, integration review | Claude Opus 5.5 Max (coordinator) | Gemini 4 Carbon High | Highest-stakes judgment |
| Product/market web research | Gemini 4 Neon High | Gemini 4 Hydrogen High | Strong agentic search + Google grounding, fast |
| Technical verification research (platform/licensing/limits) | Gemini 4 Carbon High | Claude Opus 5.5 High | Deepest Gemini reasoning, verification-oriented |
| Domain science (formulas, algorithms) | Claude Opus 5.5 High | Gemini 4 Carbon High | Careful quantitative reasoning |
| Sync/auth/crypto design & backend code | Claude Opus 5.5 High | Gemini 4 Carbon High | Correctness-critical systems code |
| Anything UI related: UI design (directions, theme and tokens, glyphs and icons, screen restyles, charts), front-end feature work, UI fix rounds, UI reviews and re-checks, the Q3 audits and Q4 (performance and accessibility) | Claude Opus 5.5 High and Gemini 4 Neon High by default, inside Antigravity: one family authors, the other reviews; Gemini 4 Carbon High may also author or review UI design work when it helps the design, paired with Opus (Kavin, 21:13 UTC) | the other of the two; if one is at capacity, the review waits for it | Kavin, 2026-12-08 04:09–04:11, widened at 20:51 UTC, Carbon added for UI design at 21:13 UTC; Opus runs inside Antigravity (`claude-opus-5-5-high`), not through Claude Code |
| Feature implementation (frontend) | Gemini 4 Neon High or Claude Opus 5.5 High, reviewed by the other (the UI row) | the other of the two | Kavin, 2026-12-08 20:51 UTC (was Claude Sonnet 5.5 and Neon, split by module) |
| Scaffold / tooling / config (no UI) | Claude Sonnet 5.5 High | Gemini 4 Neon High | Reliable multi-file config work |
| Test writing & test-fix loops (tests that change no UI; a test that comes with a UI change follows the UI row) | Gemini 4 Hydrogen High | Gemini 4 Neon Medium | Fast and cheap for iteration |
| Security review | Gemini 4 Carbon High, verified by Claude Opus 5.5 High | Gemini 4 Neon High | The main security code (B3, B4b) is Claude-authored, so the reviewer is Gemini |
| Mechanical edits, data conversion, doc formatting | Gemini 3.8 Flash Medium / Hydrogen Low | — | Cheapest adequate |

Rules:
- Reviews use a **different model family** than the author when possible.
- UI work (Kavin, 2026-12-08 04:09–04:16, widened at 20:51 UTC, amended at 21:13 UTC): anything UI related (UI design,
  front-end feature work, UI fix rounds, UI reviews and re-checks) runs on Claude Opus 5.5 or Gemini 4 Neon inside
  Antigravity, one family authoring and the other reviewing. Since 21:13 Gemini 4 Carbon may also author or review UI
  design work when it helps the design; the family rule holds, so Carbon pairs with Opus (a Carbon author gets an Opus
  reviewer, and Carbon may review Opus-authored design work). Opus and Neon stay the default. Claude Sonnet, Gemini
  Argon, Hydrogen and Flash stay off UI work. UI work already running at 20:51 may finish on its model, but its review
  or re-check is Opus or Neon. The coordinator (Opus) counts as the reviewer only for Gemini-authored (Neon or Carbon)
  work.
- Applied at 20:58 UTC: Q3-0 (the screenshot capture, started on Sonnet at 20:47) was stopped before its first commit
  and restarted on Opus (`ctx_0ae79609f2f7`) with a Neon review; Q4 moves from Carbon with a Sonnet reviewer to Neon
  with an Opus reviewer, because its accessibility half is a UI review and its performance half measures the front end;
  the K57-K58 (M1, M2) and K65 follow-ups, K62, K66, K64's `ActiveWorkoutBar.test.tsx` flake, every Q3 fix round and the
  other UI follow-ups (app icons, K39, K43, the chart wrappers, the service-worker update race) go to Opus or Neon.
  Batch 14 already complies: every front-end part in it has an Opus or Neon review or re-check. The 21:13 amendment
  changes none of these: Q4 tests and measures rather than designs, so it stays on Neon with an Opus reviewer, and Q3-0
  stays on Opus.
- Earlier UI routing: UI-theme on Neon with an Opus review; UI-glyphs moved from Claude Sonnet to Opus at 04:16 (the
  Sonnet draft is kept as `adc5591`) with a Neon review; CH-1 and UI-refresh Neon-authored with Opus reviews.
- Non-UI tasks keep their models: Q1's journey tests (Hydrogen with a Sonnet reviewer), Q2 security (Carbon with an
  Opus verifier), L1 docs (Sonnet with a Neon verifier), backend, sync and server code, and K64's server-side unit
  timeouts (HV-1, HV-2 and B8 ran as dispatched).
- Use max/xhigh effort only for hard decisions or after a failed attempt. Default to high for code, medium for routine.
- If a provider hits its limit: switch to the fallback column; for Antigravity, the gmail account can be selected
  after its window resets (`orca account select`); Claude Code resets on the time shown above.
- Record every dispatch (task, agent, model) in `docs/TASKS.md`.
- Dispatch flags that bit us (05:15): `--effort` requires `--model`; `--worktree current` rejects creation flags
  (`--name`, `--base-branch`, `--setup`, …).
- Antigravity ids carry the effort suffix (`--model gemini-4-neon-high`); Orca splits it into model and effort.
- Message bodies: always `orchestration send … --body-file <file>`. Inline bodies with quotes fail in PowerShell 5.1
  ("Unknown command"). Sending to a running worker delivers mail; sending to a finished worker opens a follow-up
  dispatch in the same worktree and conversation, which is how fix rounds and re-reviews are run. Bodies up to
  ~25 KB have worked.
- Parallel worktrees need distinct E2E ports (K8): the Playwright config derives one per checkout; set `E2E_PORT` on a
  collision.
- Review pairs: Gemini authors get Claude reviewers and Claude authors get Gemini reviewers; for UI work the pair is
  Opus and Neon, or Opus and Carbon for UI design (since 21:13). (Before the 13:32 decision, B1b was written by Codex
  and reviewed by Claude.) A small doc-only fix round may be verified by the coordinator instead.
