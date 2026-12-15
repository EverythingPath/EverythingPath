import { fetchCatalog, installDiagnostic, updateCatalog } from './cache.ts';
import { CatalogInstallError } from './lock.ts';

async function main() {
  const [action, path, ...other] = process.argv.slice(2);
  if (
    other.length ||
    (action !== 'fetch' && action !== 'update') ||
    (action === 'update' && !path)
  ) {
    throw new CatalogInstallError(
      'Use pnpm catalog:fetch [release.json] or pnpm catalog:update release.json.',
    );
  }
  const options = { root: process.cwd(), environment: process.env };
  const lock =
    action === 'update' && path
      ? await updateCatalog({ ...options, path })
      : (await fetchCatalog({ ...options, path })).lock;
  process.stdout.write(
    `Verified ${lock.scope} release ${lock.releaseNumber} (${lock.artifactFingerprint}).\n`,
  );
}

main().catch((error: unknown) => {
  process.stderr.write(installDiagnostic(error) + '\n');
  process.exitCode = 1;
});
