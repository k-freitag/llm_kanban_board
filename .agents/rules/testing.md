---
trigger: glob
globs: "packages/**/*.test.ts, tests/**/*.test.ts"
description: "Vitest conventions for filesystem safety and state machine coverage."
---
- Always create and clean up an isolated temp directory (`fs.mkdtemp`) for `.kanban/` filesystem tests.
- Explicitly test invalid state transitions, unmet `depends_on` guards, and single-ticket WIP locks.
- Mock or stub shell execution when testing the `testing` gate; verify exit code `0` moves to `done` and non-zero bounces to `in_progress` with trimmed output appended to `## Notes`.
- Keep test fixtures minimal and self-contained.