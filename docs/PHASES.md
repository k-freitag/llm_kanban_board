# Implementation Phases

**Active Phase:** `1`

---

## Phase 1: Core Storage, Schema & CLI
- **Goal:** Scaffold the npm workspaces monorepo (`packages/core`, `packages/cli`) and build the Zod-validated Markdown + YAML parser, state machine transitions, and core CLI commands.
- **Scope:**
  - `packages/core`: Zod schema, parser/serializer, `.kanban/` store, state machine, dependency/WIP checks
  - `packages/cli`: `init`, `phase`, `add`, `list`, `show`, `move`
- **Deliverable:** Working TypeScript CLI verified by Vitest unit tests using temporary directories.

## Phase 2: Deterministic Test Gate & Output Trimming
- **Goal:** Automate `testing` -> `done` (or bounce back to `in_progress`) without spending LLM tokens.
- **Scope:**
  - `board test <id>` command
  - Configurable output tail truncation (default 50 lines)
  - Appending failure summaries to the ticket's `## Notes` section
- **Deliverable:** Tested pass/fail loop with stubbed commands and clean ticket note updates.

## Phase 3: Bulk LLM Ticket Planner
- **Goal:** Turn a short spec doc into validated ticket files in `backlog`.
- **Scope:**
  - `board plan <spec-file> --phase <id>`
  - `--dry-run` preview before writing any files
  - Strict Zod schema validation and retry/abort on malformed LLM output
- **Deliverable:** Reliable spec-to-ticket generator with mocked-LLM Vitest tests.

## Phase 4: Local React Web Board
- **Goal:** Provide a lightweight visual Kanban board synced with the exact same `.kanban/` files (no Electron).
- **Scope:**
  - `packages/web`: React + Vite + Tailwind UI reusing `@llm-kanban/core` types/schemas
  - Minimal local Node HTTP server exposing read/move/add endpoints over `.kanban/`
  - Drag-and-drop columns, inline ticket editing, and human review approval button
- **Deliverable:** Local browser UI reflecting live CLI and Git changes.