// Case studies: one Markdown file per project in src/content/cases/<project id>.md.
// The file name must match the project's id in port_backend/app/data.py (trx, mpob, ...).
import { defineCollection, z } from 'astro:content';

const cases = defineCollection({
  type: 'content',
  schema: z.object({
    /** One line under the title. */
    lede: z.string(),
    /** Left-to-right pipeline drawn at the top of the page: how the system fits together. */
    architecture: z.array(z.object({
      label: z.string(),            // e.g. "Datalogger"
      detail: z.string().optional(), // e.g. "Campbell CR350"
      kind: z.enum(['field', 'link', 'cloud', 'app', 'people']).default('field'),
    })).min(2),
    /** Optional caption under the diagram. */
    architectureNote: z.string().optional(),
    /** Headline numbers, shown as a strip: "3 stations", "99.2% uptime"... */
    results: z.array(z.object({ value: z.string(), label: z.string() })).default([]),
    /** true while you're still writing it: shows a "draft" tag on the page. */
    draft: z.boolean().default(true),
  }),
});

export const collections = { cases };
