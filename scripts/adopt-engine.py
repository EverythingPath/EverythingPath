"""Stage an exact local engine commit in a new app checkout. Never rotate or publish."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def git(root, *args):
    return subprocess.check_output(['git', '-C', root, *args], text=True).strip()


def adopt(commit, source, target):
    if not re.fullmatch('[a-f0-9]{40}', commit):
        raise SystemExit('Supply the full reviewed engine commit.')
    if target.exists() or target.is_symlink() or target.resolve().is_relative_to(ROOT):
        raise SystemExit('Choose a new directory outside the application checkout.')
    if git(source, 'rev-parse', '--verify', commit+'^{commit}') != commit:
        raise SystemExit('Expected an engine commit, not a tag.')
    base = git(ROOT, 'rev-parse', 'HEAD')
    previous = json.loads(git(ROOT, 'show', base+':packages.lock.json'))['engine']['commit']
    # Preserve the object independently of branch movement and future Git GC.
    git(ROOT, 'fetch', '--no-tags', '--no-write-fetch-head', str(source.resolve()),
        f'{commit}:refs/engine-candidates/{commit}')
    git(ROOT, 'merge-base', '--is-ancestor', previous, commit)
    git(ROOT, 'worktree', 'add', '--detach', str(target.absolute()), base)
    print(f'Isolated app {base} at {target}', flush=True)
    package = [sys.executable, '-B', 'scripts/source-packages.py']
    for args in (['--pin', 'engine', '--revision', commit], [], ['--check']):
        subprocess.run(package + args, cwd=target, check=True)
    # Use the caller's tsx installation. The new checkout needs no node_modules.
    result = subprocess.run(['node', '--import', 'tsx', '--input-type=module', '-e',
        """import {pathToFileURL} from 'node:url';
        process.chdir(process.argv[1]);
        await import(pathToFileURL(process.cwd() + '/scripts/catalog-pin.ts'));""",
        str(target.absolute())], cwd=ROOT)
    if result.returncode:
        raise SystemExit('Review the candidate calculation and dependency list before proceeding.')
    print('Calculation unchanged. Review the diff and run the affected tests.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('commit')
    parser.add_argument('--from', dest='source', type=Path, default=ROOT.parent/'everythingpath-engine')
    parser.add_argument('--into', type=Path, required=True)
    args = parser.parse_args()
    try:
        adopt(args.commit, args.source, args.into)
    except subprocess.CalledProcessError as error:
        raise SystemExit(f'Engine adoption stopped at {error.cmd[0]} (exit {error.returncode}). '
                         'Check the commit, ancestry and worktree.') from None
