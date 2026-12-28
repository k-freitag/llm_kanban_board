import { describe, expect, it } from 'vitest';
import type { Ticket, TicketFrontmatter } from './schema.js';
import { evaluateTransition } from './state-machine.js';

function makeTicket(overrides: Partial<TicketFrontmatter> = {}): Ticket {
  return {
    frontmatter: {
      id: 'T-001',
      title: 'Test ticket',
      phase: 1,
      status: 'backlog',
      priority: 'medium',
      depends_on: [],
      review_by: 'human',
      file_hints: [],
      created_at: '2026-12-28',
      ...overrides,
    },
    body: '## Description\nTest\n',
  };
}

describe('evaluateTransition', () => {
  it('allows valid lifecycle transitions', () => {
    const tBacklog = makeTicket({ status: 'backlog' });
    expect(evaluateTransition(tBacklog, 'in_progress', { ticketsInBoard: [tBacklog] }).allowed).toBe(
      true,
    );

    const tInProgress = makeTicket({ status: 'in_progress' });
    expect(evaluateTransition(tInProgress, 'review', { ticketsInBoard: [tInProgress] }).allowed).toBe(
      true,
    );

    const tReviewLlm = makeTicket({ status: 'review', review_by: 'llm' });
    expect(evaluateTransition(tReviewLlm, 'testing', { ticketsInBoard: [tReviewLlm] }).allowed).toBe(
      true,
    );
    expect(
      evaluateTransition(tReviewLlm, 'in_progress', { ticketsInBoard: [tReviewLlm] }).allowed,
    ).toBe(true);

    const tReviewHuman = makeTicket({ status: 'review', review_by: 'human' });
    expect(
      evaluateTransition(tReviewHuman, 'in_progress', { ticketsInBoard: [tReviewHuman] }).allowed,
    ).toBe(true);

    const tTesting = makeTicket({ status: 'testing' });
    expect(evaluateTransition(tTesting, 'done', { ticketsInBoard: [tTesting] }).allowed).toBe(true);
    expect(evaluateTransition(tTesting, 'in_progress', { ticketsInBoard: [tTesting] }).allowed).toBe(
      true,
    );
  });

  it('rejects disallowed transitions', () => {
    const tBacklog = makeTicket({ status: 'backlog' });
    expect(evaluateTransition(tBacklog, 'done', { ticketsInBoard: [tBacklog] }).allowed).toBe(false);
    expect(evaluateTransition(tBacklog, 'review', { ticketsInBoard: [tBacklog] }).allowed).toBe(
      false,
    );

    const tDone = makeTicket({ status: 'done' });
    expect(evaluateTransition(tDone, 'in_progress', { ticketsInBoard: [tDone] }).allowed).toBe(
      false,
    );
  });

  it('blocks backlog -> in_progress when dependencies are unmet or missing', () => {
    const dep = makeTicket({ id: 'T-001', status: 'in_progress' });
    const blocked = makeTicket({ id: 'T-002', status: 'backlog', depends_on: ['T-001'] });

    const resUnmet = evaluateTransition(blocked, 'in_progress', {
      ticketsInBoard: [dep, blocked],
    });
    expect(resUnmet.allowed).toBe(false);
    expect(resUnmet.reason).toContain('T-001');

    const missingDep = makeTicket({ id: 'T-003', status: 'backlog', depends_on: ['T-999'] });
    const resMissing = evaluateTransition(missingDep, 'in_progress', {
      ticketsInBoard: [missingDep],
    });
    expect(resMissing.allowed).toBe(false);
    expect(resMissing.reason).toContain('missing');
  });

  it('allows backlog -> in_progress when all dependencies are done', () => {
    const dep = makeTicket({ id: 'T-001', status: 'done' });
    const ready = makeTicket({ id: 'T-002', status: 'backlog', depends_on: ['T-001'] });
    expect(
      evaluateTransition(ready, 'in_progress', { ticketsInBoard: [dep, ready] }).allowed,
    ).toBe(true);
  });

  it('enforces WIP limit of 1 in_progress ticket per phase', () => {
    const activePhase1 = makeTicket({ id: 'T-001', phase: 1, status: 'in_progress' });
    const candidatePhase1 = makeTicket({ id: 'T-002', phase: 1, status: 'backlog' });
    const candidatePhase2 = makeTicket({ id: 'T-003', phase: 2, status: 'backlog' });

    const resSamePhase = evaluateTransition(candidatePhase1, 'in_progress', {
      ticketsInBoard: [activePhase1, candidatePhase1],
    });
    expect(resSamePhase.allowed).toBe(false);
    expect(resSamePhase.reason).toContain('WIP limit');

    const resOtherPhase = evaluateTransition(candidatePhase2, 'in_progress', {
      ticketsInBoard: [activePhase1, candidatePhase2],
    });
    expect(resOtherPhase.allowed).toBe(true);
  });

  it('requires approvedBy=human for review_by=human when moving review -> testing', () => {
    const ticket = makeTicket({ status: 'review', review_by: 'human' });
    const blocked = evaluateTransition(ticket, 'testing', { ticketsInBoard: [ticket] });
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toContain('--approved-by human');

    const approved = evaluateTransition(ticket, 'testing', {
      ticketsInBoard: [ticket],
      approvedBy: 'human',
    });
    expect(approved.allowed).toBe(true);
  });

  it('allows force override for valid target statuses', () => {
    const ticket = makeTicket({ status: 'backlog' });
    const result = evaluateTransition(ticket, 'done', {
      ticketsInBoard: [ticket],
      force: true,
    });
    expect(result.allowed).toBe(true);
    expect(result.overridden).toBe(true);
  });
});
