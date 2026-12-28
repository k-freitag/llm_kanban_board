import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writePhases } from '@llm-kanban/core';
import { runCli } from './index.js';

describe('board CLI', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), 'llm-kanban-cli-'));
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  async function exec(args: string[]) {
    let stdout = '';
    let stderr = '';
    const exitCode = await runCli(['node', 'board', ...args], {
      cwd: tmpDir,
      stdout: (text) => {
        stdout += text;
      },
      stderr: (text) => {
        stderr += text;
      },
    });
    return { exitCode, stdout, stderr };
  }

  it('runs init, phase, add, list, show, and move workflow', async () => {
    const initRes = await exec(['init', '--project', 'cli-test']);
    expect(initRes.exitCode).toBe(0);
    expect(initRes.stdout).toContain('Initialized .kanban/');

    const phaseRes = await exec(['phase', '--json']);
    expect(phaseRes.exitCode).toBe(0);
    const manifest = JSON.parse(phaseRes.stdout);
    expect(manifest.project).toBe('cli-test');
    expect(manifest.active_phase).toBe(1);

    const add1 = await exec([
      'add',
      'Implement parser',
      '--priority',
      'high',
      '--file-hints',
      'packages/core/src/parser.ts',
    ]);
    expect(add1.exitCode).toBe(0);
    expect(add1.stdout).toContain('T-001');

    const add2 = await exec(['add', 'Add CLI tests', '--depends-on', 'T-001', '--review-by', 'llm']);
    expect(add2.exitCode).toBe(0);
    expect(add2.stdout).toContain('T-002');

    const listJson = await exec(['list', '--json']);
    expect(listJson.exitCode).toBe(0);
    const items = JSON.parse(listJson.stdout);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ id: 'T-001', status: 'backlog', priority: 'high' });

    const showJson = await exec(['show', 'T-001', '--json']);
    expect(showJson.exitCode).toBe(0);
    const shown = JSON.parse(showJson.stdout);
    expect(shown.frontmatter.id).toBe('T-001');
    expect(shown.body).toContain('## Description');

    // Blocked dependency returns non-zero exit code
    const blockedMove = await exec(['move', 'T-002', 'in_progress']);
    expect(blockedMove.exitCode).toBe(1);
    expect(blockedMove.stderr).toContain('unmet dependencies');

    // Move T-001 through lifecycle with human review gate
    expect((await exec(['move', 'T-001', 'in_progress'])).exitCode).toBe(0);
    expect((await exec(['move', 'T-001', 'review'])).exitCode).toBe(0);

    const needsApproval = await exec(['move', 'T-001', 'testing']);
    expect(needsApproval.exitCode).toBe(1);
    expect(needsApproval.stderr).toContain('--approved-by human');

    expect((await exec(['move', 'T-001', 'testing', '--approved-by', 'human'])).exitCode).toBe(0);
    expect((await exec(['move', 'T-001', 'done'])).exitCode).toBe(0);

    // Filter list by status
    const doneList = await exec(['list', '--status', 'done', '--json']);
    expect(doneList.exitCode).toBe(0);
    expect(JSON.parse(doneList.stdout).map((t: { id: string }) => t.id)).toEqual(['T-001']);

    // Force override works
    const forced = await exec(['move', 'T-002', 'done', '--force']);
    expect(forced.exitCode).toBe(0);
    expect(forced.stdout).toContain('(forced)');
  });

  it('switches active phase with board phase set', async () => {
    await exec(['init']);
    await writePhases(tmpDir, {
      project: 'demo',
      active_phase: 1,
      phases: [
        { id: 1, name: 'Phase 1', goal: 'Core' },
        { id: 2, name: 'Phase 2', goal: 'Test gate' },
      ],
    });

    const badSet = await exec(['phase', 'set', '9']);
    expect(badSet.exitCode).toBe(1);

    const goodSet = await exec(['phase', 'set', '2']);
    expect(goodSet.exitCode).toBe(0);
    expect(goodSet.stdout).toContain('Active phase set to 2');
  });
});
