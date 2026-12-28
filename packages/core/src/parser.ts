import matter from 'gray-matter';
import {
  FRONTMATTER_KEY_ORDER,
  TicketFrontmatterSchema,
  type Ticket,
  type TicketFrontmatter,
} from './schema.js';

export class TicketValidationError extends Error {
  readonly filePath?: string;
  readonly issues: string[];

  constructor(message: string, issues: string[] = [], filePath?: string) {
    super(message);
    this.name = 'TicketValidationError';
    this.issues = issues;
    this.filePath = filePath;
  }
}

function formatZodIssues(
  issues: ReadonlyArray<{ path: (string | number)[]; message: string }>,
): string[] {
  return issues.map((issue) => {
    const field = issue.path.length > 0 ? issue.path.join('.') : 'frontmatter';
    return `${field}: ${issue.message}`;
  });
}

function normalizeFrontmatterDates(data: Record<string, unknown>): Record<string, unknown> {
  const normalized: Record<string, unknown> = { ...data };
  if (normalized.created_at instanceof Date && !Number.isNaN(normalized.created_at.getTime())) {
    normalized.created_at = normalized.created_at.toISOString().slice(0, 10);
  }
  return normalized;
}

export function parseTicket(raw: string, filePath?: string): Ticket {
  const parsed = matter(raw);
  if (!parsed.data || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) {
    throw new TicketValidationError('Ticket frontmatter must be a YAML mapping', [], filePath);
  }

  const normalized = normalizeFrontmatterDates(parsed.data as Record<string, unknown>);
  const result = TicketFrontmatterSchema.safeParse(normalized);
  if (!result.success) {
    const issues = formatZodIssues(result.error.issues);
    const location = filePath ? ` (${filePath})` : '';
    throw new TicketValidationError(
      `Invalid ticket frontmatter${location}: ${issues.join('; ')}`,
      issues,
      filePath,
    );
  }

  const body = parsed.content;

  return {
    frontmatter: result.data,
    body,
    ...(filePath !== undefined ? { filePath } : {}),
  };
}

function orderFrontmatter(frontmatter: TicketFrontmatter): Record<string, unknown> {
  const ordered: Record<string, unknown> = {};
  for (const key of FRONTMATTER_KEY_ORDER) {
    const value = frontmatter[key];
    if (value !== undefined) {
      ordered[key] = value;
    }
  }
  return ordered;
}

export function serializeTicket(ticket: Ticket): string {
  const result = TicketFrontmatterSchema.safeParse(ticket.frontmatter);
  if (!result.success) {
    const issues = formatZodIssues(result.error.issues);
    throw new TicketValidationError(
      `Cannot serialize invalid ticket frontmatter: ${issues.join('; ')}`,
      issues,
      ticket.filePath,
    );
  }

  const ordered = orderFrontmatter(result.data);
  const serialized = matter.stringify(ticket.body, ordered);
  return serialized;
}

export function formatTicketId(num: number): string {
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error(`Ticket number must be a positive integer, got: ${num}`);
  }
  return `T-${String(num).padStart(3, '0')}`;
}

export function nextTicketId(existingIds: readonly string[]): string {
  let maxNum = 0;
  for (const id of existingIds) {
    const match = /^T-(\d+)$/.exec(id);
    if (match && match[1]) {
      const value = Number.parseInt(match[1], 10);
      if (value > maxNum) {
        maxNum = value;
      }
    }
  }
  return formatTicketId(maxNum + 1);
}

export function slugifyTitle(title: string, maxLength = 50): string {
  const slug = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const fallback = slug.length > 0 ? slug : 'ticket';
  if (fallback.length <= maxLength) {
    return fallback;
  }
  return fallback.slice(0, maxLength).replace(/-+$/g, '');
}

export function defaultTicketBody(): string {
  return [
    '## Description',
    '',
    '',
    '## Acceptance Criteria',
    '- ',
    '',
    '## Notes',
    '',
  ].join('\n');
}
