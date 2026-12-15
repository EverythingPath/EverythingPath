// @vitest-environment node
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { catalogCalculationV1Files } from '../src/lib/catalog/runtime-compatibility';
import {
  currentCalculationIdentity as current,
  priorCalculationIdentity as prior,
} from '../src/lib/catalog/calculation-identities';

it('rotates only the reviewed identities, refusing stale inputs or an incompatible production window before writing', ({
  onTestFinished,
}) => {
  const cwd = mkdtempSync(join(tmpdir(), 'catalog-rotate-'));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  symlinkSync(resolve('node_modules'), join(cwd, 'node_modules'));
  const identities = 'src/lib/catalog/calculation-identities.ts';
  const expectations = 'tests/catalogRuntimeCompatibility.test.ts';
  const production = join(
    cwd,
    'src/lib/catalog/production-calculation-identity.ts',
  );
  for (const file of [
    'package.json',
    'scripts/catalog-pin.ts',
    'scripts/catalog-rotate.ts',
    'src/lib/catalog/calculation-window.ts',
    'src/lib/catalog/runtime-compatibility.ts',
    identities,
    expectations,
    ...catalogCalculationV1Files,
  ]) {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    copyFileSync(file, join(cwd, file));
  }
  const run = (script: string, ...args: string[]) =>
    spawnSync(
      process.execPath,
      ['--import', 'tsx', `scripts/catalog-${script}.ts`, ...args],
      { cwd, encoding: 'utf8' },
    );
  const record = (identity: string) =>
    writeFileSync(
      production,
      `export const productionActivatedCalculationIdentity = '${identity}';\n`,
    );
  const read = (file: string) => readFileSync(join(cwd, file), 'utf8');
  appendFileSync(join(cwd, 'src/lib/character-sheet.ts'), '\n// fixture\n');
  const next = run('pin').stdout.trim();
  expect(next).toMatch(/^sha256:[a-f0-9]{64}$/);
  record(prior);
  expect(run('rotate', current).stderr).toContain('catalog:pin');
  expect(run('rotate', next).stderr).toContain('drops');
  for (const file of [identities, expectations])
    expect(read(file)).toBe(readFileSync(file, 'utf8'));

  record(current);
  expect(run('rotate', next).status).toBe(0);
  expect(run('pin').status).toBe(0);
  expect(
    read(identities)
      .match(/sha256:[a-f0-9]{64}/g)
      ?.slice(0, 3),
  ).toEqual([next, current, prior]);
  expect(read(expectations)).toBe(
    readFileSync(expectations, 'utf8')
      .replace(current, next)
      .replace(prior, current),
  );
}, 30_000);
