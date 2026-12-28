# Ticket Schema

Every ticket is a single Markdown file stored at `.kanban/tickets/<ID>-<slug>.md` with YAML frontmatter and structured body sections. Validated with Zod in `packages/core`.

## Frontmatter Fields
| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | string | Yes | Sequential identifier (e.g., `T-001`). |
| `title` | string | Yes | Concise action title (under ~80 chars). |
| `phase` | integer | Yes | Phase number matching `phases.json`. |
| `status` | enum | Yes | `backlog` \| `in_progress` \| `review` \| `testing` \| `done` |
| `priority` | enum | Yes | `low` \| `medium` \| `high` |
| `depends_on` | string[] | Yes | Ticket IDs that must be `done` before claiming (empty `[]` if none). |
| `review_by` | enum | Yes | `human` \| `llm` |
| `file_hints` | string[] | Yes | Exact files or folders relevant to the ticket (keeps agent scans minimal). |
| `test_command` | string \| null | No | Exact targeted shell command for `board test <id>`. |
| `created_at` | string | Yes | ISO-8601 date (`YYYY-MM-DD`). |

## Body Sections
1. `## Description` — What needs to be built or fixed, in 1–4 sentences.
2. `## Acceptance Criteria` — Checkable bullet list defining "done."
3. `## Notes` — Optional scratchpad; `board test` appends trimmed failure output here on non-zero exit.

## Example Ticket (`T-001-ticket-parser.md`)
```markdown
---
id: T-001
title: Implement Markdown and YAML ticket parser
phase: 1
status: backlog
priority: high
depends_on: []
review_by: human
file_hints:
  - packages/core/src/parser.ts
  - packages/core/src/schema.ts
  - packages/core/src/parser.test.ts
test_command: "npx vitest run packages/core/src/parser.test.ts"
created_at: 2026-12-28
---

## Description
Parse `.kanban/tickets/*.md` files into strictly validated ticket objects and serialize updates back to disk without corrupting body content or frontmatter order.

## Acceptance Criteria
- Rejects missing required frontmatter fields and invalid `status` or `priority` values.
- Round-trips frontmatter and Markdown body without losing whitespace or `## Notes`.
- Passes Vitest unit tests using temporary directories.

## Notes