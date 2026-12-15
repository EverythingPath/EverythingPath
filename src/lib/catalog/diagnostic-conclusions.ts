import { z } from 'zod';

export const diagnosticConclusionRefSchema = z.strictObject({
  evidenceId: z.string().min(1),
  externalKey: z.string().min(1),
});
export const diagnosticConclusionSchema = z.strictObject({
  externalKey: z.string().min(1),
  paragraphs: z.array(z.string().min(1)).min(1),
  suffix: z.string(),
});
