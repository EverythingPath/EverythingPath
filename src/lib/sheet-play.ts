import { z } from "zod";

// Session counters never supply modifiers, grants or catalog references.
const count = z.number().int().min(0).max(9999);
export const playStateSchema = z.object({
  paperHitDice: count.optional(),
  rows: z.array(z.object({
    key: z.string().min(1).max(240),
    label: z.string().max(160).optional(),
    value: count,
  })).max(300),
}).refine(({ rows }) => new Set(rows.map(row => row.key)).size === rows.length);

export type PlayState = z.infer<typeof playStateSchema>;
