import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  defaultTicketBody,
  nextTicketId,
  parseTicket,
  serializeTicket,
  slugifyTitle,
} from './parser.js';
import {
  PhasesManifestSchema,
  type PhasesManifest,
  type ReviewBy,
  type Ticket,
  type TicketPriority,
  type TicketStatus,
  type TicketSummary,
} from './schema.js';
import { evaluateTransition, TransitionError } from './state-machine.js';

export class BoardNotInitializedError extends Error {
  constructor(rootDir: string) {
    super(`Kanban board not initialized in ${rootDir}. Run "board init" first.`);
    this.name = 'BoardNotInitializedError';
  }
}

export class BoardAlreadyInitializedError extends Error {
  constructor(rootDir: string) {
    super(`Kanban board is already initialized in ${path.join(rootDir, '.kanban')}.`);
    this.name = 'BoardAlreadyInitializedError';
  }
}

export class TicketNotFoundError extends Error {
  readonly ticketId: string;

  constructor(ticketId: string) {
    super(`Ticket not found: ${ticketId}`);
    this.name = 'TicketNotFoundError';
    this.ticketId = ticketId;
  }
}

export class PhaseNotFoundError extends Error {
  readonly phaseId: number;

  constructor(phaseId: number) {
    super(`Phase ${phaseId} not found in .kanban/phases.json`);
    this.name = 'PhaseNotFoundError';
    this.phaseId = phaseId;
  }
}

export interface KanbanPaths {
  root: string;
  phasesFile: string;
  ticketsDir: string;
}

export function getKanbanPaths(rootDir: string): KanbanPaths {
  const root = path.join(rootDir, '.kanban');
  return {
    root,
    phasesFile: path.join(root, 'phases.json'),
    ticketsDir: path.join(root, 'tickets'),
  };
}

function isEnoent(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'ENOENT'
  );
}

export interface InitBoardOptions {
  project?: string;
}

export async function initBoard(
  rootDir: string,
  options: InitBoardOptions = {},
): Promise<PhasesManifest> {
  const paths = getKanbanPaths(rootDir);

  try {
    await readFile(paths.phasesFile, 'utf8');
    throw new BoardAlreadyInitializedError(rootDir);
  } catch (err) {
    if (err instanceof BoardAlreadyInitializedError) {
      throw err;
    }
    if (!isEnoent(err)) {
      throw err;
    }
  }

  await mkdir(paths.ticketsDir, { recursive: true });

  const projectName = options.project ?? path.basename(path.resolve(rootDir));
  const manifest: PhasesManifest = {
    project: projectName,
    active_phase: 1,
    phases: [
      {
        id: 1,
        name: 'Phase 1',
        goal: 'Initial project setup and core implementation.',
      },
    ],
  };

  await writePhases(rootDir, manifest);
  return manifest;
}

export async function readPhases(rootDir: string): Promise<PhasesManifest> {
  const paths = getKanbanPaths(rootDir);
  let raw: string;
  try {
    raw = await readFile(paths.phasesFile, 'utf8');
  } catch (err) {
    if (isEnoent(err)) {
      throw new BoardNotInitializedError(rootDir);
    }
    throw err;
  }

  const parsed: unknown = JSON.parse(raw);
  return PhasesManifestSchema.parse(parsed);
}

export async function writePhases(rootDir: string, manifest: PhasesManifest): Promise<void> {
  const validated = PhasesManifestSchema.parse(manifest);
  const paths = getKanbanPaths(rootDir);
  await mkdir(paths.root, { recursive: true });
  await writeFile(paths.phasesFile, `${JSON.stringify(validated, null, 2)}\n`, 'utf8');
}

export async function setActivePhase(rootDir: string, phaseId: number): Promise<PhasesManifest> {
  const manifest = await readPhases(rootDir);
  const exists = manifest.phases.some((p) => p.id === phaseId);
  if (!exists) {
    throw new PhaseNotFoundError(phaseId);
  }

  const updated: PhasesManifest = {
    ...manifest,
    active_phase: phaseId,
  };
  await writePhases(rootDir, updated);
  return updated;
}

export interface ListTicketsFilter {
  phase?: number;
  status?: TicketStatus;
}

function compareTicketIds(a: string, b: string): number {
  const ma = /^T-(\d+)$/.exec(a);
  const mb = /^T-(\d+)$/.exec(b);
  if (ma && ma[1] && mb && mb[1]) {
    return Number.parseInt(ma[1], 10) - Number.parseInt(mb[1], 10);
  }
  return a.localeCompare(b);
}

export async function listTickets(
  rootDir: string,
  filter: ListTicketsFilter = {},
): Promise<Ticket[]> {
  const paths = getKanbanPaths(rootDir);
  let entries: string[];
  try {
    entries = await readdir(paths.ticketsDir);
  } catch (err) {
    if (isEnoent(err)) {
      throw new BoardNotInitializedError(rootDir);
    }
    throw err;
  }

  const mdFiles = entries.filter((name) => name.endsWith('.md')).sort();
  const tickets: Ticket[] = [];

  for (const name of mdFiles) {
    const filePath = path.join(paths.ticketsDir, name);
    const raw = await readFile(filePath, 'utf8');
    const ticket = parseTicket(raw, filePath);

    if (filter.phase !== undefined && ticket.frontmatter.phase !== filter.phase) {
      continue;
    }
    if (filter.status !== undefined && ticket.frontmatter.status !== filter.status) {
      continue;
    }

    tickets.push(ticket);
  }

  tickets.sort((a, b) => compareTicketIds(a.frontmatter.id, b.frontmatter.id));
  return tickets;
}

export function toTicketSummary(ticket: Ticket): TicketSummary {
  return {
    id: ticket.frontmatter.id,
    title: ticket.frontmatter.title,
    status: ticket.frontmatter.status,
    priority: ticket.frontmatter.priority,
    depends_on: [...ticket.frontmatter.depends_on],
  };
}

export async function readTicket(rootDir: string, id: string): Promise<Ticket> {
  const tickets = await listTickets(rootDir);
  const match = tickets.find((t) => t.frontmatter.id === id);
  if (!match) {
    throw new TicketNotFoundError(id);
  }
  return match;
}

export interface CreateTicketInput {
  title: string;
  phase?: number;
  priority?: TicketPriority;
  depends_on?: string[];
  review_by?: ReviewBy;
  file_hints?: string[];
  test_command?: string | null;
  body?: string;
  created_at?: string;
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function createTicket(rootDir: string, input: CreateTicketInput): Promise<Ticket> {
  const manifest = await readPhases(rootDir);
  const phase = input.phase ?? manifest.active_phase;
  const phaseExists = manifest.phases.some((p) => p.id === phase);
  if (!phaseExists) {
    throw new PhaseNotFoundError(phase);
  }

  const existing = await listTickets(rootDir);
  const id = nextTicketId(existing.map((t) => t.frontmatter.id));
  const slug = slugifyTitle(input.title);
  const paths = getKanbanPaths(rootDir);
  const filePath = path.join(paths.ticketsDir, `${id}-${slug}.md`);

  const ticket: Ticket = {
    frontmatter: {
      id,
      title: input.title.trim(),
      phase,
      status: 'backlog',
      priority: input.priority ?? 'medium',
      depends_on: input.depends_on ?? [],
      review_by: input.review_by ?? 'human',
      file_hints: input.file_hints ?? [],
      ...(input.test_command !== undefined ? { test_command: input.test_command } : {}),
      created_at: input.created_at ?? todayIsoDate(),
    },
    body: input.body ?? defaultTicketBody(),
    filePath,
  };

  const content = serializeTicket(ticket);
  await writeFile(filePath, content, 'utf8');
  return ticket;
}

export interface MoveTicketOptions {
  approvedBy?: string;
  force?: boolean;
}

export interface MoveTicketResult {
  ticket: Ticket;
  from: TicketStatus;
  to: TicketStatus;
  overridden: boolean;
}

export async function moveTicket(
  rootDir: string,
  id: string,
  toStatus: TicketStatus,
  options: MoveTicketOptions = {},
): Promise<MoveTicketResult> {
  const allTickets = await listTickets(rootDir);
  const target = allTickets.find((t) => t.frontmatter.id === id);
  if (!target || !target.filePath) {
    throw new TicketNotFoundError(id);
  }

  const from = target.frontmatter.status;
  const evaluation = evaluateTransition(target, toStatus, {
    ticketsInBoard: allTickets,
    approvedBy: options.approvedBy,
    force: options.force,
  });

  if (!evaluation.allowed) {
    throw new TransitionError(id, from, toStatus, evaluation.reason ?? 'transition rejected');
  }

  const updated: Ticket = {
    ...target,
    frontmatter: {
      ...target.frontmatter,
      status: toStatus,
    },
  };

  const content = serializeTicket(updated);
  await writeFile(target.filePath, content, 'utf8');

  return {
    ticket: updated,
    from,
    to: toStatus,
    overridden: Boolean(evaluation.overridden),
  };
}
