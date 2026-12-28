import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BoardAlreadyInitializedError,
  BoardNotInitializedError,
  createTicket,
  initBoard,
  listTickets,
  moveTicket,
  PhaseNotFoundError,
  readPhases,
  readTicket,
  setActivePhase,
  TicketNotFoundError,
  toTicketSummary,
  writePhases,
} from './store.js';
import { TransitionError } from './state-machine.js';

describe('store', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), 'llm-kanban-core-'));
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('throws BoardNotInitializedError before init', async () => {
    await expect(readPhases(tmpDir)).rejects.toThrow(BoardNotInitializedError);
    await expect(listTickets(tmpDir)).rejects.toThrow(BoardNotInitializedError);
  });

  it('initializes board and prevents double-init', async () => {
    const manifest = await initBoard(tmpDir, { project: 'demo' });
    expect(manifest.project).toBe('demo');
    expect(manifest.active_phase).toBe(1);

    await expect(initBoard(tmpDir)).rejects.toThrow(BoardAlreadyInitializedError);
  });

  it('reads and switches active phase', async () => {
    await initBoard(tmpDir);
    await writePhases(tmpDir, {
      project: 'demo',
      active_phase: 1,
      phases: [
        { id: 1, name: 'Phase 1', goal: 'Core' },
        { id: 2, name: 'Phase 2', goal: 'Test gate' },
      ],
    });

    const updated = await setActivePhase(tmpDir, 2);
    expect(updated.active_phase).toBe(2);

    await expect(setActivePhase(tmpDir, 99)).rejects.toThrow(PhaseNotFoundError);
  });

  it('creates sequential tickets and filters lists', async () => {
    await initBoard(tmpDir);
    const t1 = await createTicket(tmpDir, {
      title: 'Build schema',
      priority: 'high',
      file_hints: ['packages/core/src/schema.ts'],
    });
    const t2 = await createTicket(tmpDir, {
      title: 'Build parser',
      depends_on: ['T-001'],
      review_by: 'llm',
    });

    expect(t1.frontmatter.id).toBe('T-001');
    expect(t2.frontmatter.id).toBe('T-002');
    expect(t1.filePath).toContain('T-001-build-schema.md');

    const all = await listTickets(tmpDir);
    expect(all.map((t) => t.frontmatter.id)).toEqual(['T-001', 'T-002']);

    const summary = toTicketSummary(t2);
    expect(summary).toEqual({
      id: 'T-002',
      title: 'Build parser',
      status: 'backlog',
      priority: 'medium',
      depends_on: ['T-001'],
    });

    const loaded = await readTicket(tmpDir, 'T-001');
    expect(loaded.frontmatter.title).toBe('Build schema');
    await expect(readTicket(tmpDir, 'T-999')).rejects.toThrow(TicketNotFoundError);
  });

  it('enforces state machine rules and persists moves without losing body', async () => {
    await initBoard(tmpDir);
    await createTicket(tmpDir, {
      title: 'First task',
      review_by: 'human',
      body: '## Description\nKeep this body.\n\n## Notes\nImportant note.\n',
    });
    await createTicket(tmpDir, {
      title: 'Dependent task',
      depends_on: ['T-001'],
    });

    await expect(moveTicket(tmpDir, 'T-002', 'in_progress')).rejects.toThrow(TransitionError);

    await moveTicket(tmpDir, 'T-001', 'in_progress');
    await moveTicket(tmpDir, 'T-001', 'review');

    await expect(moveTicket(tmpDir, 'T-001', 'testing')).rejects.toThrow(TransitionError);
    await moveTicket(tmpDir, 'T-001', 'testing', { approvedBy: 'human' });
    await moveTicket(tmpDir, 'T-001', 'done');

    const doneTicket = await readTicket(tmpDir, 'T-001');
    expect(doneTicket.frontmatter.status).toBe('done');
    expect(doneTicket.body).toContain('Keep this body.');
    expect(doneTicket.body).toContain('Important note.');

    const unblocked = await moveTicket(tmpDir, 'T-002', 'in_progress');
    expect(unblocked.ticket.frontmatter.status).toBe('in_progress');
  });
});
