# Agent Workflow

`llm-kanban` uses **sequential role isolation**: one agent runs at a time in a **fresh context window**, reading only the role instructions and the exact artifacts needed for that column. This prevents context poisoning (an author reviewing its own assumptions), avoids multi-agent swarm overhead, and keeps token costs predictable.

## Lifecycle Overview

    backlog -> in_progress -> review -> testing -> done

1. **Plan (Tier 1 & 2):** Check the active phase (`board phase`) and compact ticket index (`board list`). Only load a full ticket (`board show <id>`) after choosing it.
2. **Build (`in_progress`):** Claim the ticket, implement the smallest change using `file_hints`, run targeted checks, and move to `review`.
3. **Review (`review`):** Open a **new session** with `docs/roles/reviewer.md`. Inspect only the acceptance criteria and `git diff`—never the builder's conversation history.
4. **Test (`testing`):** Optionally run a fresh session with `docs/roles/tester.md` to write tests from the public interface and acceptance criteria. Then run `board test <id>` so exit codes decide pass (`done`) or fail (bounce back to `in_progress` with trimmed output in `## Notes`).

## Role Isolation & Model Routing

| Column | Role File | Context Loaded | Recommended Model |
| --- | --- | --- | --- |
| `in_progress` | `docs/roles/builder.md` | `AGENTS.md`, `board show <id>`, `file_hints` | Fast / everyday model (e.g., Helium) |
| `review` | `docs/roles/reviewer.md` | `AGENTS.md`, acceptance criteria, `git diff` | Stronger reasoning model (e.g., Neon) or human |
| `testing` (authoring) | `docs/roles/tester.md` | `AGENTS.md`, `.agents/rules/testing.md`, public types/schemas | Fast / everyday model (e.g., Helium) |
| `testing` (gate) | None (`board test <id>`) | Target `test_command` only | Deterministic shell exit code (0 LLM tokens) |

> **Tip for core logic tickets:** Run the **Tester** pass *before* the **Builder** pass (write failing Vitest tests from the acceptance criteria first), then let the Builder make them pass and send the diff to the **Reviewer**.

## Copy-Paste Session Starters

Always start each role in a **fresh chat/session**:

- **Build:** `Follow docs/roles/builder.md for ticket T-001.`
- **Review:** `Follow docs/roles/reviewer.md for ticket T-001.`
- **Test:** `Follow docs/roles/tester.md for ticket T-001.`

## Guardrails That Keep Costs Low
- **Single-ticket WIP limit:** Only one ticket is `in_progress` per phase at a time.
- **No parallel swarms for sequential work:** Running 3 short sequential sessions with minimal context is cheaper and more reliable than parallel subagents re-reading the repo.
- **2-retry circuit breaker:** Stop and summarize in 5–10 lines if the same check fails twice.
- **Human gate on risky work:** Keep `review_by: human` on schema, parser, auth, or state-machine changes (`board move <id> testing --approved-by human`).