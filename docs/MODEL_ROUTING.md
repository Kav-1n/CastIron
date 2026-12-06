# Model & account routing

Coordinator policy for choosing an agent/model per task. Update the quota snapshot whenever you check it
(`orca account list --json` → `result.rateLimits`; `agy usage`). Orca launches workers with
`orca orchestration worker-start --agent <agent> --model <id> [--effort <level>]`.

## Available (snapshot 2026-12-06 09:18 EST)
| Agent (Orca id) | Account / plan | Models | Quota state |
|---|---|---|---|
| `antigravity` | ravi104@purdue.edu (GCP, **active**) | Gemini 4 Carbon (low/medium/high), Gemini 4 Neon (low/medium/high/xhigh), Gemini 4 Hydrogen (low/medium/high), Gemini 4 Argon (low/medium/high), Gemini 3.8/3.7/3.6 Flash, Gemini 3.1 Pro, Claude Opus 5.5 (low/medium/high/max), Claude Sonnet 5.5 (low/medium/high/max) | no limit hit yet (Orca reports no limits for this account); carries every Antigravity worker (6–8 at a time) |
| `antigravity` | kav1nraavii@gmail.com (consumer, inactive) | same | Gemini five-hour 100%, weekly 29% — fallback only |
| `codex` | ChatGPT Plus | default `gpt-6.2-sol` (config effort low) | session 88% (resets 10:15), weekly 64% (resets Fri 21:41). About 15% of weekly per full session: keep it for security reviews (Q2). Session nearly spent, so the B3 re-review 2 goes to gemini-4-carbon-high |
| `claude` | Claude Pro | Claude Code models | session 0%, weekly 31% (resets Sat 15:00). Barely used: `--agent claude` is a good fallback author or reviewer |
| `copilot` | GitHub Free | — | chat 57% of monthly used — last resort |

Antigravity model ids (pass verbatim to `--model`): `gemini-4-carbon-{low,medium,high}`,
`gemini-4-neon-{low,medium,high,xhigh}`, `gemini-4-hydrogen-{low,medium,high}`, `gemini-4-argon-{low,medium,high}`,
`gemini-3.8-flash-{low,medium,high}`, `claude-opus-5-5-{low,medium,high,max}`, `claude-sonnet-5-5-{low,medium,high,max}`.

## Routing policy (strengths → task types)
| Task type | Primary | Fallback | Why |
|---|---|---|---|
| Coordination, final architecture calls, integration review | Claude Opus 5.5 Max (coordinator) | Gemini 4 Carbon High | Highest-stakes judgment |
| Product/market web research | Gemini 4 Neon High | Gemini 4 Hydrogen High | Strong agentic search + Google grounding, fast |
| Technical verification research (platform/licensing/limits) | Gemini 4 Carbon High | Claude Opus 5.5 High | Deepest Gemini reasoning, verification-oriented |
| Domain science (formulas, algorithms) | Claude Opus 5.5 High | Gemini 4 Carbon High | Careful quantitative reasoning |
| Sync/auth/crypto design & backend code | Claude Opus 5.5 High / Codex (high) | Gemini 4 Carbon High | Correctness-critical systems code |
| UI/UX design system & visual screens | Gemini 4 Neon High | Claude Sonnet 5.5 High | Gemini is strong at visual front-end |
| Feature implementation (frontend) | Claude Sonnet 5.5 High and Gemini 4 Neon High (split by module) | each other | Parallel throughput; cross-family review |
| Scaffold / tooling / config | Claude Sonnet 5.5 High | Gemini 4 Neon High | Reliable multi-file config work |
| Test writing & test-fix loops | Gemini 4 Hydrogen High | Gemini 4 Neon Medium | Fast and cheap for iteration |
| Security review | Codex (high) | Claude Opus 5.5 High | Independent model family from the authors |
| Mechanical edits, data conversion, doc formatting | Gemini 3.8 Flash Medium / Hydrogen Low | — | Cheapest adequate |

Rules:
- Reviews use a **different model family** than the author when possible.
- Use max/xhigh effort only for hard decisions or after a failed attempt. Default to high for code, medium for routine.
- If a provider hits its limit: switch to the fallback column; for Antigravity, the gmail account can be selected
  after its window resets (`orca account select`); Claude Code and Codex reset on the times shown above.
- Record every dispatch (task, agent, model) in `docs/TASKS.md`.
- Dispatch flags that bit us (05:15): `--effort` requires `--model` (Codex: `--agent codex --model gpt-6.2-sol
  --effort high`); `--worktree current` rejects creation flags (`--name`, `--base-branch`, `--setup`, …).
- Antigravity ids carry the effort suffix (`--model gemini-4-neon-high`); Orca splits it into model and effort.
- Message bodies: always `orchestration send … --body-file <file>`. Inline bodies with quotes fail in PowerShell 5.1
  ("Unknown command"). Sending to a running worker delivers mail; sending to a finished worker opens a follow-up
  dispatch in the same worktree and conversation, which is how fix rounds and re-reviews are run. Bodies up to
  ~25 KB have worked.
- Parallel worktrees need distinct E2E ports (K8): the Playwright config derives one per checkout; set `E2E_PORT` on a
  collision.
- Review pairs so far: Gemini authors get Claude reviewers, Claude authors get Codex or Gemini reviewers, and Codex
  authors get Claude reviewers. A small doc-only fix round may be verified by the coordinator instead.
