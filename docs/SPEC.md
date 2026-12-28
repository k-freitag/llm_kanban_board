# llm-kanban Specification (v1)

## 1. Goal & Non-Goals
**Goal:** A local-first, Git-friendly Kanban CLI (Node.js + TypeScript) with an optional React web UI, designed to give coding agents low-token task discovery and deterministic guardrails.

**Non-Goals (v1):**
- Electron or desktop packaging
- MCP server (the CLI avoids MCP schema token overhead; can be added later as a thin wrapper over `packages/core` if needed)
- Cloud sync, hosted database, or multi-user authentication
- Autonomous multi-agent swarm orchestration inside the CLI

## 2. Architecture (npm Workspaces)
- `packages/core` — Zod schemas, Markdown + YAML parser/serializer, `.kanban/` filesystem store, state machine transitions, and dependency/WIP checks. Zero UI or CLI dependencies.
- `packages/cli` — `commander`-based `board` binary exposing deterministic commands over `@llm-kanban/core`.
- `packages/web` (Phase 4) — Lightweight React + Vite + Tailwind local board reading/writing the exact same `.kanban/` files through a thin local HTTP API backed by `@llm-kanban/core`.

## 3. Storage Layout
All board state lives in the target project's `.kanban/` directory:

    .kanban/
    ├── phases.json              # Active phase pointer + phase goals
    └── tickets/
        ├── T-001-init-parser.md
        └── T-002-state-machine.md

Plain Markdown + YAML frontmatter keeps tickets readable by humans, diffable in Git, and editable in any editor with no background daemon required.

## 4. Progressive Disclosure (Low-Context Design)
Agents should never read the entire board or scan the entire repository to pick work. Discovery follows three tiers:
1. **Tier 1 — Phase Manifest (`phases.json`):** Project summary, list of phases, active phase ID, and goal (~150–300 tokens).
2. **Tier 2 — Compact Index (`board list`):** Returns only `id`, `title`, `status`, `priority`, and `depends_on` for tickets in the active phase.
3. **Tier 3 — Single Ticket (`board show <id>`):** Loads full description, acceptance criteria, `file_hints`, `test_command`, and failure notes only *after* a ticket is selected.

## 5. State Machine & Guardrails
Tickets move through five columns:

`backlog` -> `in_progress` -> `review` -> `testing` -> `done`

### Transition Rules
- **`backlog` -> `in_progress`:**
  - All ticket IDs listed in `depends_on` must have status `done`.
  - Default WIP limit: only 1 ticket may be `in_progress` per phase to keep agent context focused.
- **`in_progress` -> `review`:** Allowed when implementation is ready for inspection.
- **`review` -> `testing` (or reject back to `in_progress`):**
  - If `review_by: human`, moving to `testing` requires explicit approval flag (`--approved-by human`).
  - If `review_by: llm`, intended to be run from a clean-context review pass inspecting only `git diff` + the ticket's acceptance criteria.
  - Rejecting a ticket from `review` back to `in_progress` is allowed without `--force`.
- **`testing` -> `done` (or bounce back):**
  - Executed deterministically by `board test <id>` running the ticket's `test_command`.
  - Exit code `0` moves ticket to `done`.
  - Non-zero exit code moves ticket back to `in_progress` and appends **only** the trimmed tail of stderr/stdout (default last 50 lines) to the ticket's `## Notes` section.
- Any transition not listed above is rejected with a non-zero exit code and a descriptive error message.

## 6. CLI Surface (v1)
| Command | Purpose |
| --- | --- |
| `board init` | Create `.kanban/` folder, default `phases.json`, and `tickets/` directory. |
| `board phase [set <id>]` | Show the active phase manifest (Tier 1) or switch the active phase. |
| `board add "<title>"` | Create a new ticket template in `backlog` with the next sequential ID. |
| `board list [--phase <id>] [--status <s>] [--json]` | Print compact ticket index (Tier 2). Defaults to the active phase. |
| `board show <id> [--json]` | Print full ticket content and frontmatter (Tier 3). |
| `board move <id> <status> [--approved-by human] [--force]` | Validate and apply a state transition (`--force` reserved for manual human override). |
| `board test <id>` | Run the ticket's `test_command`, trim output on failure, and update status deterministically. |
| `board plan <spec-file> --phase <id> [--dry-run]` | Send a short spec to an LLM, validate structured JSON against the Zod ticket schema, preview, and bulk-create ticket files in `backlog`. |