import { TicketStatusSchema, type Ticket, type TicketStatus } from './schema.js';

export const ALLOWED_TRANSITIONS: Readonly<Record<TicketStatus, readonly TicketStatus[]>> = {
  backlog: ['in_progress'],
  in_progress: ['review'],
  review: ['testing', 'in_progress'],
  testing: ['done', 'in_progress'],
  done: [],
};

export interface TransitionContext {
  ticketsInBoard: readonly Ticket[];
  approvedBy?: string;
  force?: boolean;
}

export interface TransitionResult {
  allowed: boolean;
  reason?: string;
  overridden?: boolean;
}

export class TransitionError extends Error {
  readonly ticketId: string;
  readonly from: TicketStatus;
  readonly to: string;

  constructor(ticketId: string, from: TicketStatus, to: string, reason: string) {
    super(`Cannot move ${ticketId} from ${from} to ${to}: ${reason}`);
    this.name = 'TransitionError';
    this.ticketId = ticketId;
    this.from = from;
    this.to = to;
  }
}

export function evaluateTransition(
  ticket: Ticket,
  toStatus: TicketStatus,
  context: TransitionContext,
): TransitionResult {
  const parsedStatus = TicketStatusSchema.safeParse(toStatus);
  if (!parsedStatus.success) {
    return {
      allowed: false,
      reason: `invalid target status "${String(toStatus)}"`,
    };
  }

  const fromStatus = ticket.frontmatter.status;
  const target = parsedStatus.data;

  if (context.force) {
    return {
      allowed: true,
      overridden: true,
    };
  }

  if (fromStatus === target) {
    return {
      allowed: false,
      reason: `ticket is already in "${fromStatus}"`,
    };
  }

  const allowedTargets = ALLOWED_TRANSITIONS[fromStatus];
  if (!allowedTargets.includes(target)) {
    const allowedText =
      allowedTargets.length > 0 ? allowedTargets.join(', ') : 'none (terminal state)';
    return {
      allowed: false,
      reason: `transition "${fromStatus} -> ${target}" is not allowed (allowed from ${fromStatus}: ${allowedText})`,
    };
  }

  if (fromStatus === 'backlog' && target === 'in_progress') {
    const byId = new Map(context.ticketsInBoard.map((t) => [t.frontmatter.id, t]));
    const unmetDeps: string[] = [];

    for (const depId of ticket.frontmatter.depends_on) {
      const dep = byId.get(depId);
      if (!dep) {
        unmetDeps.push(`${depId} (missing)`);
      } else if (dep.frontmatter.status !== 'done') {
        unmetDeps.push(`${depId} (${dep.frontmatter.status})`);
      }
    }

    if (unmetDeps.length > 0) {
      return {
        allowed: false,
        reason: `unmet dependencies: ${unmetDeps.join(', ')}`,
      };
    }

    const activeInPhase = context.ticketsInBoard.find(
      (t) =>
        t.frontmatter.id !== ticket.frontmatter.id &&
        t.frontmatter.phase === ticket.frontmatter.phase &&
        t.frontmatter.status === 'in_progress',
    );
    if (activeInPhase) {
      return {
        allowed: false,
        reason: `WIP limit reached for phase ${ticket.frontmatter.phase} (${activeInPhase.frontmatter.id} is already in_progress)`,
      };
    }
  }

  if (fromStatus === 'review' && target === 'testing') {
    if (ticket.frontmatter.review_by === 'human' && context.approvedBy !== 'human') {
      return {
        allowed: false,
        reason: 'ticket requires human review approval (--approved-by human)',
      };
    }
  }

  return { allowed: true };
}
