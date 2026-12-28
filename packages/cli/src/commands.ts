import {
  createTicket,
  initBoard,
  listTickets,
  moveTicket,
  readPhases,
  readTicket,
  setActivePhase,
  TicketPrioritySchema,
  TicketStatusSchema,
  ReviewBySchema,
  toTicketSummary,
  type TicketPriority,
  type TicketStatus,
  type ReviewBy,
} from '@llm-kanban/core';

export interface CommandIO {
  cwd: string;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

function parseListFlag(values: string[] | undefined): string[] {
  if (!values) return [];
  return values
    .flatMap((v) => v.split(','))
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function parsePositiveInt(raw: string, label: string): number {
  const value = Number.parseInt(raw, 10);
  if (!Number.isInteger(value) || value <= 0 || String(value) !== raw.trim()) {
    throw new Error(`Invalid ${label}: "${raw}". Expected a positive integer.`);
  }
  return value;
}

export async function runInit(io: CommandIO, options: { project?: string } = {}): Promise<void> {
  const manifest = await initBoard(io.cwd, options);
  io.stdout(`Initialized .kanban/ for "${manifest.project}" (active phase: ${manifest.active_phase}).\n`);
}

export async function runPhaseShow(io: CommandIO, options: { json?: boolean } = {}): Promise<void> {
  const manifest = await readPhases(io.cwd);
  if (options.json) {
    io.stdout(`${JSON.stringify(manifest, null, 2)}\n`);
    return;
  }

  const active = manifest.phases.find((p) => p.id === manifest.active_phase);
  if (manifest.project) {
    io.stdout(`Project: ${manifest.project}\n`);
  }
  io.stdout(
    `Active Phase: ${manifest.active_phase}${active ? ` — ${active.name}: ${active.goal}` : ''}\n`,
  );
  io.stdout('Phases:\n');
  for (const phase of manifest.phases) {
    const marker = phase.id === manifest.active_phase ? '*' : ' ';
    io.stdout(`  ${marker} ${phase.id}: ${phase.name} — ${phase.goal}\n`);
  }
}

export async function runPhaseSet(io: CommandIO, phaseIdRaw: string): Promise<void> {
  const phaseId = parsePositiveInt(phaseIdRaw, 'phase ID');
  const updated = await setActivePhase(io.cwd, phaseId);
  const active = updated.phases.find((p) => p.id === updated.active_phase);
  io.stdout(
    `Active phase set to ${updated.active_phase}${active ? ` (${active.name})` : ''}.\n`,
  );
}

export interface AddCommandOptions {
  phase?: string;
  priority?: string;
  reviewBy?: string;
  dependsOn?: string[];
  fileHints?: string[];
  testCommand?: string;
}

export async function runAdd(
  io: CommandIO,
  title: string,
  options: AddCommandOptions = {},
): Promise<void> {
  const phase = options.phase !== undefined ? parsePositiveInt(options.phase, 'phase') : undefined;

  let priority: TicketPriority | undefined;
  if (options.priority !== undefined) {
    const parsed = TicketPrioritySchema.safeParse(options.priority);
    if (!parsed.success) {
      throw new Error(
        `Invalid priority "${options.priority}". Expected one of: low, medium, high.`,
      );
    }
    priority = parsed.data;
  }

  let reviewBy: ReviewBy | undefined;
  if (options.reviewBy !== undefined) {
    const parsed = ReviewBySchema.safeParse(options.reviewBy);
    if (!parsed.success) {
      throw new Error(`Invalid review-by "${options.reviewBy}". Expected one of: human, llm.`);
    }
    reviewBy = parsed.data;
  }

  const ticket = await createTicket(io.cwd, {
    title,
    phase,
    priority,
    review_by: reviewBy,
    depends_on: parseListFlag(options.dependsOn),
    file_hints: parseListFlag(options.fileHints),
    ...(options.testCommand !== undefined ? { test_command: options.testCommand } : {}),
  });

  io.stdout(
    `Created ${ticket.frontmatter.id}: ${ticket.frontmatter.title} (${ticket.filePath})\n`,
  );
}

export interface ListCommandOptions {
  phase?: string;
  status?: string;
  json?: boolean;
}

export async function runList(io: CommandIO, options: ListCommandOptions = {}): Promise<void> {
  const manifest = await readPhases(io.cwd);
  const phase =
    options.phase !== undefined
      ? parsePositiveInt(options.phase, 'phase')
      : manifest.active_phase;

  let status: TicketStatus | undefined;
  if (options.status !== undefined) {
    const parsed = TicketStatusSchema.safeParse(options.status);
    if (!parsed.success) {
      throw new Error(
        `Invalid status "${options.status}". Expected one of: backlog, in_progress, review, testing, done.`,
      );
    }
    status = parsed.data;
  }

  const tickets = await listTickets(io.cwd, { phase, status });
  const summaries = tickets.map(toTicketSummary);

  if (options.json) {
    io.stdout(`${JSON.stringify(summaries, null, 2)}\n`);
    return;
  }

  if (summaries.length === 0) {
    io.stdout(`No tickets found for phase ${phase}${status ? ` with status ${status}` : ''}.\n`);
    return;
  }

  for (const t of summaries) {
    const deps = t.depends_on.length > 0 ? ` [deps: ${t.depends_on.join(', ')}]` : '';
    io.stdout(`${t.id} | ${t.status} | ${t.priority} | ${t.title}${deps}\n`);
  }
}

export async function runShow(
  io: CommandIO,
  id: string,
  options: { json?: boolean } = {},
): Promise<void> {
  const ticket = await readTicket(io.cwd, id);
  if (options.json) {
    io.stdout(`${JSON.stringify(ticket, null, 2)}\n`);
    return;
  }

  const fm = ticket.frontmatter;
  const lines = [
    `${fm.id}: ${fm.title}`,
    `phase: ${fm.phase} | status: ${fm.status} | priority: ${fm.priority} | review_by: ${fm.review_by}`,
    `depends_on: ${fm.depends_on.length > 0 ? fm.depends_on.join(', ') : '(none)'}`,
    `file_hints: ${fm.file_hints.length > 0 ? fm.file_hints.join(', ') : '(none)'}`,
    `test_command: ${fm.test_command ?? '(none)'}`,
    `created_at: ${fm.created_at}`,
    '',
    ticket.body.trimEnd(),
  ];
  io.stdout(`${lines.join('\n')}\n`);
}

export interface MoveCommandOptions {
  approvedBy?: string;
  force?: boolean;
}

export async function runMove(
  io: CommandIO,
  id: string,
  statusRaw: string,
  options: MoveCommandOptions = {},
): Promise<void> {
  const parsed = TicketStatusSchema.safeParse(statusRaw);
  if (!parsed.success) {
    throw new Error(
      `Invalid status "${statusRaw}". Expected one of: backlog, in_progress, review, testing, done.`,
    );
  }

  const result = await moveTicket(io.cwd, id, parsed.data, {
    approvedBy: options.approvedBy,
    force: options.force,
  });

  const overrideNote = result.overridden ? ' (forced)' : '';
  io.stdout(`Moved ${id}: ${result.from} -> ${result.to}${overrideNote}\n`);
}
