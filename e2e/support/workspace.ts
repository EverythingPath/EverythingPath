import { copyFile, cp, mkdir, readdir, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, join } from 'node:path';
import { HarnessFailure } from './diagnostics';
import { listSourceFiles } from './source-files';

export async function copyBuildWorkspace(
  sourceRoot: string,
  workspace: string,
) {
  for (const file of listSourceFiles(sourceRoot)) {
    if (
      file.split('/').some((part) => part.startsWith('.')) ||
      file.startsWith('agent/') ||
      file.startsWith('node_modules/')
    )
      continue;
    const destination = join(workspace, file);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(sourceRoot, file), destination);
  }
  await cp(join(sourceRoot, 'node_modules'), join(workspace, 'node_modules'), {
    recursive: true,
    verbatimSymlinks: true,
    mode: constants.COPYFILE_FICLONE,
  });
}

export async function checkGeneratedBindings(
  sourceRoot: string,
  workspace: string,
) {
  const sourceDirectory = join(sourceRoot, 'convex/_generated');
  const generatedDirectory = join(workspace, 'convex/_generated');
  const bindings = (files: string[]) =>
    files.filter((file) => /\.(?:ts|js)$/.test(file)).sort();
  const source = bindings(await readdir(sourceDirectory));
  const generated = bindings(await readdir(generatedDirectory));
  const refuse = (file: string) => {
    throw new HarnessFailure({ kind: 'generated-drift', file });
  };
  if (source.join('\n') !== generated.join('\n')) refuse('file list');
  for (const file of source)
    if (
      !(await readFile(join(sourceDirectory, file))).equals(
        await readFile(join(generatedDirectory, file)),
      )
    )
      refuse(file);
}
