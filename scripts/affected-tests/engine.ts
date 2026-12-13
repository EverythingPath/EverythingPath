import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

const sourceLock = z.object({
  engine: z.object({
    files: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
  }),
});

// The installed source package is absent from Git's listing. Its logical
// paths still belong to browser workspaces, fingerprints and import graphs.
export function engineSources(root: string) {
  const lock = join(root, 'packages.lock.json');
  if (!existsSync(lock)) return [];
  const { engine } = sourceLock.parse(JSON.parse(readFileSync(lock, 'utf8')));
  const names = Object.keys(engine.files);
  for (const file of names) {
    if (
      !/^(src\/lib|scripts\/catalog)\/[a-zA-Z0-9._/-]+$/.test(file) ||
      file.includes('..')
    ) {
      throw new Error('Invalid engine source path');
    }
  }
  return names;
}
