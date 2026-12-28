import { describe, expect, it } from 'vitest';
import {
  PhasesManifestSchema,
  TicketFrontmatterSchema,
} from './schema.js';

const validFrontmatter = {
  id: 'T-001',
  title: 'Implement Markdown and YAML ticket parser',
  phase: 1,
  status: 'backlog',
  priority: 'high',
  depends_on: [],
  review_by: 'human',
  file_hints: ['packages/core/src/parser.ts'],
  test_command: 'npx vitest run packages/core/src/parser.test.ts',
  created_at: '2026-12-28',
};

describe('TicketFrontmatterSchema', () => {
  it('accepts valid frontmatter', () => {
    const result = TicketFrontmatterSchema.safeParse(validFrontmatter);
    expect(result.success).toBe(true);
  });

  it('allows test_command to be omitted or null', () => {
    const { test_command: _, ...withoutTestCommand } = validFrontmatter;
    expect(TicketFrontmatterSchema.safeParse(withoutTestCommand).success).toBe(true);
    expect(
      TicketFrontmatterSchema.safeParse({ ...validFrontmatter, test_command: null }).success,
    ).toBe(true);
  });

  it('rejects invalid id format', () => {
    expect(TicketFrontmatterSchema.safeParse({ ...validFrontmatter, id: '1' }).success).toBe(false);
    expect(TicketFrontmatterSchema.safeParse({ ...validFrontmatter, id: 'T-1' }).success).toBe(
      false,
    );
  });

  it('rejects invalid status, priority, and review_by enums', () => {
    expect(
      TicketFrontmatterSchema.safeParse({ ...validFrontmatter, status: 'blocked' }).success,
    ).toBe(false);
    expect(
      TicketFrontmatterSchema.safeParse({ ...validFrontmatter, priority: 'urgent' }).success,
    ).toBe(false);
    expect(
      TicketFrontmatterSchema.safeParse({ ...validFrontmatter, review_by: 'bot' }).success,
    ).toBe(false);
  });

  it('rejects invalid phase and created_at', () => {
    expect(TicketFrontmatterSchema.safeParse({ ...validFrontmatter, phase: 0 }).success).toBe(
      false,
    );
    expect(TicketFrontmatterSchema.safeParse({ ...validFrontmatter, phase: 1.5 }).success).toBe(
      false,
    );
    expect(
      TicketFrontmatterSchema.safeParse({ ...validFrontmatter, created_at: '12/28/2026' }).success,
    ).toBe(false);
  });

  it('rejects missing required fields', () => {
    const { title: _, ...missingTitle } = validFrontmatter;
    expect(TicketFrontmatterSchema.safeParse(missingTitle).success).toBe(false);
  });
});

describe('PhasesManifestSchema', () => {
  it('accepts a valid manifest', () => {
    const result = PhasesManifestSchema.safeParse({
      project: 'llm-kanban',
      active_phase: 1,
      phases: [{ id: 1, name: 'Phase 1', goal: 'Core storage and CLI' }],
    });
    expect(result.success).toBe(true);
  });

  it('rejects an empty phases array', () => {
    const result = PhasesManifestSchema.safeParse({
      active_phase: 1,
      phases: [],
    });
    expect(result.success).toBe(false);
  });
});
