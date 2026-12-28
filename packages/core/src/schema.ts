import { z } from 'zod';

export const TicketStatusSchema = z.enum([
  'backlog',
  'in_progress',
  'review',
  'testing',
  'done',
]);
export type TicketStatus = z.infer<typeof TicketStatusSchema>;

export const TicketPrioritySchema = z.enum(['low', 'medium', 'high']);
export type TicketPriority = z.infer<typeof TicketPrioritySchema>;

export const ReviewBySchema = z.enum(['human', 'llm']);
export type ReviewBy = z.infer<typeof ReviewBySchema>;

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected ISO-8601 date in YYYY-MM-DD format');

export const TicketIdSchema = z
  .string()
  .regex(/^T-\d{3,}$/, 'Expected ticket ID matching T-001 format');

export const TicketFrontmatterSchema = z.object({
  id: TicketIdSchema,
  title: z.string().trim().min(1, 'Title must not be empty'),
  phase: z.number().int().positive(),
  status: TicketStatusSchema,
  priority: TicketPrioritySchema,
  depends_on: z.array(z.string()),
  review_by: ReviewBySchema,
  file_hints: z.array(z.string()),
  test_command: z.string().nullable().optional(),
  created_at: IsoDateSchema,
});
export type TicketFrontmatter = z.infer<typeof TicketFrontmatterSchema>;

export const FRONTMATTER_KEY_ORDER: readonly (keyof TicketFrontmatter)[] = [
  'id',
  'title',
  'phase',
  'status',
  'priority',
  'depends_on',
  'review_by',
  'file_hints',
  'test_command',
  'created_at',
] as const;

export interface Ticket {
  frontmatter: TicketFrontmatter;
  body: string;
  filePath?: string;
}

export interface TicketSummary {
  id: string;
  title: string;
  status: TicketStatus;
  priority: TicketPriority;
  depends_on: string[];
}

export const PhaseEntrySchema = z.object({
  id: z.number().int().positive(),
  name: z.string().trim().min(1),
  goal: z.string().trim().min(1),
});
export type PhaseEntry = z.infer<typeof PhaseEntrySchema>;

export const PhasesManifestSchema = z.object({
  project: z.string().trim().min(1).optional(),
  active_phase: z.number().int().positive(),
  phases: z.array(PhaseEntrySchema).min(1),
});
export type PhasesManifest = z.infer<typeof PhasesManifestSchema>;
