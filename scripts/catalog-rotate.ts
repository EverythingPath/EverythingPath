// Only rotate a digest the caller reviewed. Never change the calculator's
// dependency list, proof test hashes, deployment record or release artifacts.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import {
  currentCalculationIdentity as current,
  priorCalculationIdentity as prior,
  supersededCalculationIdentities,
} from '../src/lib/catalog/calculation-identities.ts';
import { productionWindowRefusal } from '../src/lib/catalog/calculation-window.ts';
import { productionActivatedCalculationIdentity } from '../src/lib/catalog/production-calculation-identity.ts';

const identities = 'src/lib/catalog/calculation-identities.ts';
const expectations = 'tests/catalogRuntimeCompatibility.test.ts';
function checkRotation(next: string) {
  // catalog:pin exits 1 on an expected mismatch. Refuse all other output.
  const pin = spawnSync(
    process.execPath,
    ['--import', 'tsx', 'scripts/catalog-pin.ts'],
    {
      encoding: 'utf8',
    },
  );
  if (pin.status !== (next === current ? 0 : 1) || pin.stdout.trim() !== next)
    throw new Error('Review the current output of pnpm -s catalog:pin first.');
  if (current === next) return;
  if (
    prior === next ||
    supersededCalculationIdentities.some((old) => old === next)
  )
    throw new Error(
      'An earlier identity needs a separate compatibility review.',
    );
  const refusal = productionWindowRefusal(
    productionActivatedCalculationIdentity,
    {
      current: next,
      prior: current,
    },
  );
  if (refusal) throw new Error(refusal);
}

function rotate(next: string) {
  checkRotation(next);
  if (current === next) return;
  // Validate every replacement before writing any file.
  const edits = new Map<string, string>();
  for (const [file, currentName, priorName] of [
    [identities, 'currentCalculationIdentity', 'priorCalculationIdentity'],
    [expectations, 'expectedIdentity', 'expectedPriorIdentity'],
  ] as const) {
    let text = readFileSync(file, 'utf8');
    function replaceLiteral(name: string, before: string, after: string) {
      const declaration = new RegExp(`(const ${name} =\\s*)'${before}'`, 'g');
      if (text.match(declaration)?.length !== 1)
        throw new Error(`Unexpected ${name} declaration in ${file}`);
      text = text.replace(declaration, `$1'${after}'`);
    }
    replaceLiteral(currentName, current, next);
    replaceLiteral(priorName, prior, current);
    if (file === identities) {
      const history = 'export const supersededCalculationIdentities = [\n';
      if (text.split(history).length !== 2)
        throw new Error('Missing calculation history');
      text = text.replace(history, `${history}  '${prior}',\n`);
    }
    edits.set(file, text);
  }
  for (const [file, text] of edits) writeFileSync(file, text);
  process.stdout.write(
    'Rotated the calculation identities. Review the diff, run the compatibility tests and pin the committed reader in the catalog before rotating its proofs.\n',
  );
}

try {
  const [next, ...extra] = process.argv.slice(2);
  if (!next || extra.length || !/^sha256:[a-f0-9]{64}$/.test(next))
    throw new Error('Usage: pnpm catalog:rotate <reviewed-sha256-identity>');
  rotate(next);
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
