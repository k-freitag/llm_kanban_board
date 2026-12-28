import { describe, expect, it } from 'vitest';
import {
  formatTicketId,
  nextTicketId,
  parseTicket,
  serializeTicket,
  slugifyTitle,
  TicketValidationError,
} from './parser.js';

const SAMPLE_TICKET = `---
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
test_command: "npx vitest run packages/core/src/parser.test.ts"
created_at: 2026-12-28
---

## Description
Parse \`.kanban/tickets/*.md\` files into validated objects.

## Acceptance Criteria
- Rejects missing required fields.
- Round-trips frontmatter and body.

## Notes
Line 1
  Indented line 2
`;

describe('parseTicket & serializeTicket', () => {
  it('parses valid ticket frontmatter including unquoted YAML date', () => {
    const ticket = parseTicket(SAMPLE_TICKET, 'T-001-parser.md');
    expect(ticket.frontmatter).toEqual({
      id: 'T-001',
      title: 'Implement Markdown and YAML ticket parser',
      phase: 1,
      status: 'backlog',
      priority: 'high',
      depends_on: [],
      review_by: 'human',
      file_hints: ['packages/core/src/parser.ts', 'packages/core/src/schema.ts'],
      test_command: 'npx vitest run packages/core/src/parser.test.ts',
      created_at: '2026-12-28',
    });
    expect(ticket.body).toContain('## Description');
    expect(ticket.body).toContain('## Notes');
    expect(ticket.body).toContain('  Indented line 2');
    expect(ticket.filePath).toBe('T-001-parser.md');
  });

  it('round-trips frontmatter and body without losing content or key order', () => {
    const original = parseTicket(SAMPLE_TICKET);
    const serialized = serializeTicket(original);
    const reparsed = parseTicket(serialized);

    expect(reparsed.frontmatter).toEqual(original.frontmatter);
    expect(reparsed.body).toBe(original.body);
    expect(serialized).toContain('---\n\n## Description');
    expect(serialized).not.toContain('---\n\n\n## Description');

    const idIndex = serialized.indexOf('id: T-001');
    const titleIndex = serialized.indexOf('title:');
    const createdIndex = serialized.indexOf('created_at:');
    expect(idIndex).toBeGreaterThan(-1);
    expect(titleIndex).toBeGreaterThan(idIndex);
    expect(createdIndex).toBeGreaterThan(titleIndex);
  });

  it('throws TicketValidationError on missing required fields', () => {
    const invalid = `---
id: T-002
phase: 1
---

## Description
Missing fields.
`;
    expect(() => parseTicket(invalid, 'bad.md')).toThrow(TicketValidationError);
  });

  it('throws TicketValidationError on invalid status or priority', () => {
    const invalid = SAMPLE_TICKET.replace('status: backlog', 'status: unknown');
    expect(() => parseTicket(invalid)).toThrow(TicketValidationError);
  });
});

describe('ID and slug helpers', () => {
  it('formats sequential ticket IDs', () => {
    expect(formatTicketId(1)).toBe('T-001');
    expect(formatTicketId(42)).toBe('T-042');
    expect(formatTicketId(1000)).toBe('T-1000');
  });

  it('computes the next ticket ID from existing IDs', () => {
    expect(nextTicketId([])).toBe('T-001');
    expect(nextTicketId(['T-001', 'T-005', 'T-002'])).toBe('T-006');
  });

  it('slugifies ticket titles safely', () => {
    expect(slugifyTitle('Implement Markdown & YAML Parser!')).toBe(
      'implement-markdown-yaml-parser',
    );
    expect(slugifyTitle('   ')).toBe('ticket');
    expect(slugifyTitle('a'.repeat(80), 20)).toHaveLength(20);
  });
});
