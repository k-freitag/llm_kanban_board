# Agent Instructions

## Precedence
- A direct user instruction in the current prompt overrides all files.
- A role file (`docs/roles/*.md`) overrides general workflow defaults (e.g., reviewer never edits source code).
- Hard Rules and Token & Cost Guardrails apply to every role and cannot be loosened by lower files.

## Project
Local-first CLI Kanban board stored as Markdown + YAML frontmatter in `.kanban/`. Built in Node.js + TypeScript (npm workspaces) with a planned React + Tailwind local web UI sharing the same core package. Designed to keep LLM context windows small, token costs predictable, and task verification deterministic.

## Stack & Packages
- Runtime: Node.js 20+ with TypeScript (ESM, `strict: true`)
- Monorepo: npm workspaces (`packages/core`, `packages/cli`, `packages/web`)
- Core (`packages/core`): `zod` for schema validation, `gray-matter` (or strict YAML frontmatter parser)
- CLI (`packages/cli`): `commander`
- Web (`packages/web`, Phase 4): React, Vite, Tailwind CSS
- Testing & Lint: `vitest`, `eslint`, `tsc --noEmit`

## Commands
- Install: `npm install`
- Build all: `npm run build`
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`
- Test (targeted): `npx vitest run <path/to/file.test.ts>`
- Test (full): `npm test`
- Run CLI in dev: `npm run dev -w packages/cli -- <command>`

## Source of Truth
- Read `docs/SPEC.md`, `docs/PHASES.md`, and `docs/TICKET_SCHEMA.md` before implementing.
- Work only on the active phase listed in `docs/PHASES.md`.

## Kanban Board Workflow (CLI, not MCP)
- Use the `board` CLI to inspect and move tickets; do not invent or require an MCP server.
- Typical flow: `board phase` → `board list` → `board show <id>` → `board move <id> in_progress` → implement → `board move <id> review` → `board test <id>`.

## Hard Rules
- Never use an LLM call for deterministic logic (status transitions, dependency checks, WIP locks, test exit codes).
- Put shared types, Zod schemas, parser, and state machine logic in `packages/core` so both `cli` and `web` reuse them.
- Never import React or UI code into `packages/core` or `packages/cli`.
- Do not add external dependencies without explaining why they are needed.
- Never write to the repo's own `.kanban/` folder during automated tests; use temporary directories.

## Token & Cost Guardrails
- **One task at a time:** Work on only the single assigned ticket or phase. Do not inspect or modify unrelated modules, docs, or future-phase files.
- **No broad repo scans:** Start from the ticket's `file_hints` or explicit paths. Skip directory dumps, lockfiles, `node_modules/`, `dist/`, and coverage output.
- **Read minimally:** Search for exact symbols or line ranges instead of loading entire large files when only one section is needed.
- **2-retry circuit breaker:** If the same command or test fails twice after attempted fixes, STOP. Summarize the exact failure in 5–10 lines and ask the user for direction.
- **Quiet tool output:** Run targeted Vitest files during iteration. Truncate verbose output (`| tail -n 50` or `--silent`).
- **Minimal responses:** Give concise status updates. Do not reprint unchanged code blocks or repeat specs already stored in `docs/`.
- **Single-agent default:** Do not spawn parallel subagents or swarms for sequential work unless explicitly asked.
- **No unrequested refactors:** Do not rewrite working code or clean up unrelated files.

## Definition of Done
- Implementation matches acceptance criteria in `docs/SPEC.md` and the active phase in `docs/PHASES.md`.
- Targeted and full tests pass (`npm test`); `npm run typecheck` and `npm run lint` report zero errors.
- No files outside the current phase's scope were modified.