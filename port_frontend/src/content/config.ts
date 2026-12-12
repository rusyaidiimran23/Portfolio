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
      icon: z.string().optional(),   // a name from src/lib/archIcons.ts (default: by kind)
      brand: z.string().optional(),  // maker's name, shown as a badge: "Kunak", "Campbell Scientific"
      /** Logos: a Simple Icons slug ("postgresql", "nvidia", "python") or a file in public/logos/ ("/logos/kunak.svg"). */
      logos: z.array(z.string()).default([]),
      specs: z.array(z.string()).default([]), // short lines listed on the card
      edge: z.string().optional(),   // label on the arrow to the next box: "every 5 min", "MQTT"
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
