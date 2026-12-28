#!/usr/bin/env node
import { Command } from 'commander';
import {
  runAdd,
  runInit,
  runList,
  runMove,
  runPhaseSet,
  runPhaseShow,
  runShow,
  type CommandIO,
} from './commands.js';

function collect(value: string, previous: string[]): string[] {
  return [...previous, value];
}

export function createProgram(io: CommandIO): Command {
  const program = new Command();

  program
    .name('board')
    .description('Local-first Git-friendly Kanban CLI backed by .kanban/')
    .version('0.1.0');

  program
    .command('init')
    .description('Initialize .kanban/ folder, phases.json, and tickets/')
    .option('--project <name>', 'Project name for phases.json')
    .action(async (opts: { project?: string }) => {
      await runInit(io, opts);
    });

  const phaseCmd = program
    .command('phase')
    .description('Show the active phase manifest (Tier 1) or switch active phase')
    .option('--json', 'Output JSON')
    .action(async (opts: { json?: boolean }) => {
      await runPhaseShow(io, opts);
    });

  phaseCmd
    .command('set <id>')
    .description('Switch the active phase ID')
    .action(async (id: string) => {
      await runPhaseSet(io, id);
    });

  program
    .command('add <title>')
    .description('Create a new ticket in backlog with the next sequential ID')
    .option('--phase <id>', 'Phase number (defaults to active phase)')
    .option('--priority <level>', 'Priority: low | medium | high (default: medium)')
    .option('--review-by <reviewer>', 'Reviewer: human | llm (default: human)')
    .option('--depends-on <ids>', 'Dependency ticket ID (repeatable or comma-separated)', collect, [])
    .option('--file-hints <paths>', 'Relevant file path (repeatable or comma-separated)', collect, [])
    .option('--test-command <cmd>', 'Targeted test command for board test')
    .action(async (title: string, opts) => {
      await runAdd(io, title, opts);
    });

  program
    .command('list')
    .description('Print compact ticket index (Tier 2). Defaults to active phase.')
    .option('--phase <id>', 'Filter by phase number')
    .option('--status <status>', 'Filter by status')
    .option('--json', 'Output JSON')
    .action(async (opts: { phase?: string; status?: string; json?: boolean }) => {
      await runList(io, opts);
    });

  program
    .command('show <id>')
    .description('Print full ticket content and frontmatter (Tier 3)')
    .option('--json', 'Output JSON')
    .action(async (id: string, opts: { json?: boolean }) => {
      await runShow(io, id, opts);
    });

  program
    .command('move <id> <status>')
    .description('Validate and apply a ticket status transition')
    .option('--approved-by <who>', 'Approval source (e.g. human)')
    .option('--force', 'Override transition guardrails (manual human override)')
    .action(async (id: string, status: string, opts: { approvedBy?: string; force?: boolean }) => {
      await runMove(io, id, status, opts);
    });

  return program;
}

export async function runCli(argv: string[], io: CommandIO): Promise<number> {
  const program = createProgram(io);
  program.exitOverride();
  program.configureOutput({
    writeOut: (str) => io.stdout(str),
    writeErr: (str) => io.stderr(str),
  });

  try {
    await program.parseAsync(argv);
    return 0;
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: unknown }).code === 'commander.helpDisplayed'
    ) {
      return 0;
    }
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: unknown }).code === 'commander.version'
    ) {
      return 0;
    }
    const message = err instanceof Error ? err.message : String(err);
    io.stderr(`Error: ${message}\n`);
    return 1;
  }
}

const isMain =
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith('index.js') || process.argv[1].endsWith('index.ts'));

if (isMain) {
  const io: CommandIO = {
    cwd: process.cwd(),
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
  };
  const exitCode = await runCli(process.argv, io);
  process.exitCode = exitCode;
}
