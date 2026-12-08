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
| UI design work: directions, theme and tokens, glyphs and icons, screen restyles, charts, UI reviews and the Q3 audits | Gemini 4 Neon High and Claude Opus 5.5 High, both on every UI task (one authors, the other reviews; Neon authors by default) | the other of the two | Kavin, 2026-12-08 04:09–04:11; Opus runs inside Antigravity (`claude-opus-5-5-high`), not through Claude Code |
| Feature implementation (frontend) | Claude Sonnet 5.5 High and Gemini 4 Neon High (split by module) | each other | Parallel throughput; cross-family review |
| Scaffold / tooling / config | Claude Sonnet 5.5 High | Gemini 4 Neon High | Reliable multi-file config work |
| Test writing & test-fix loops | Gemini 4 Hydrogen High | Gemini 4 Neon Medium | Fast and cheap for iteration |
| Security review | Gemini 4 Carbon High, verified by Claude Opus 5.5 High | Gemini 4 Neon High | The main security code (B3, B4b) is Claude-authored, so the reviewer is Gemini |
| Mechanical edits, data conversion, doc formatting | Gemini 3.8 Flash Medium / Hydrogen Low | — | Cheapest adequate |

Rules:
- Reviews use a **different model family** than the author when possible.
- UI work (Kavin, 2026-12-08 04:09–04:16): every UI task uses Gemini 4 Neon and Claude Opus 5.5 on Antigravity, one as
  author and the other as reviewer. UI-theme stays on Neon with an Opus review; UI-glyphs moved from Claude Sonnet to
  Opus at 04:16 (the Sonnet draft is kept as `adc5591`) with a Neon review; CH-1 and UI-refresh are Neon-authored with
  Opus reviews. Other tasks keep their models (HV-1, HV-2 and B8 as dispatched; Q1 Hydrogen with a Sonnet reviewer; Q2
  Carbon with an Opus verifier; Q4 Carbon).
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
- Review pairs: Gemini authors get Claude reviewers and Claude authors get Gemini reviewers. (Before the 13:32
  decision, B1b was written by Codex and reviewed by Claude.) A small doc-only fix round may be verified by the
  coordinator instead.
