"""Install immutable source packages, keeping catalog fingerprint paths stable."""
import argparse
from hashlib import sha256
import io
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parents[1]
LOCK = ROOT / 'packages.lock.json'
HOST = ('admission.sh', 'bounded-outcome.sh', 'disk_guard.py', 'memory-reservations.tsv')


def git(*args):
    return subprocess.check_output(['git', '-C', ROOT, *args])


def paths(name, commit):
    if not re.fullmatch('[a-f0-9]{40}', commit):
        raise SystemExit('Expected an immutable source commit')
    # Netlify may check out only the app branch. Fetch the exact locked
    # commit, then apply the same file and hash checks as an offline install.
    if os.environ.get('NETLIFY') == 'true' and subprocess.run(
        ['git', '-C', ROOT, 'cat-file', '-e', commit + '^{commit}'],
        stderr=subprocess.DEVNULL,
    ).returncode:
        git('fetch', '--no-tags', '--no-write-fetch-head', '--depth=1',
            'https://github.com/EverythingPath/EverythingPath.git', commit)
    if name == 'tools':
        return ['scripts/orchestration/' + f for f in HOST]
    if name != 'engine':
        raise SystemExit('Unknown source package')
    files = git('ls-tree', '-r', '--name-only', commit, '--', 'src/lib', 'scripts/catalog')
    return [p for p in files.decode().splitlines() if '.test.' not in p]


def sources(name, commit):
    files = paths(name, commit)
    if not files:
        raise SystemExit(f'Empty {name} export')
    contents = {}
    with tarfile.open(fileobj=io.BytesIO(git('archive', '--format=tar', commit, '--', *files))) as archive:
        for item in archive:
            if item.isdir():
                continue
            if (not item.isreg() or item.name not in files or
                    not re.fullmatch(r'[a-zA-Z0-9./_-]+', item.name) or '..' in item.name):
                raise SystemExit(f'Invalid source member {item.name}')
            contents[item.name] = archive.extractfile(item).read()
    if sorted(contents) != sorted(files):
        raise SystemExit('Incomplete source export')
    return contents


def hashes(contents):
    return {path: sha256(value).hexdigest() for path, value in sorted(contents.items())}


def destination(path):
    dest = ROOT / path
    if not dest.is_relative_to(ROOT) or dest.resolve() != dest or dest.is_symlink() or '..' in dest.parts:
        raise SystemExit(f'Invalid installation path {path}')
    return dest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--check', action='store_true', help='verify installed files offline')
    mode.add_argument('--pin', choices=['engine', 'tools'], help='adopt a reviewed packages/<name> commit')
    parser.add_argument('--revision', help='exact local engine commit for isolated adoption')
    parser.add_argument('--host', action='store_true', help='also restore shared-host resource controls')
    args = parser.parse_args()
    if args.revision is not None and (args.pin != 'engine' or not re.fullmatch('[a-f0-9]{40}', args.revision)):
        parser.error('--revision requires --pin engine and a full commit')
    lock = json.loads(LOCK.read_text()) if LOCK.exists() else {}
    if args.pin:
        name = args.pin
        commit = args.revision or git('rev-parse', '--verify', f'refs/heads/packages/{name}^{{commit}}').decode().strip()
        files = hashes(sources(name, commit))
        if name == 'engine' and (not files.get('src/lib/character-sheet.ts') or
                                 git('ls-files', '--', *files)):
            raise SystemExit('Expected an engine export disjoint from tracked application files.')
        lock[name] = dict(commit=commit, files=files)
        LOCK.write_text(json.dumps(lock, indent=2) + '\n')
        marker = '# Installed source packages (scripts/source-packages.py)'
        ignore = ROOT / '.gitignore'
        prefix = ignore.read_text().split(marker)[0].rstrip()
        listing = ''.join('/' + p + '\n' for pkg in lock.values() for p in pkg['files'])
        ignore.write_text(prefix + '\n\n' + marker + '\n' + listing)
        return
    for name in (['engine', 'tools'] if args.host else ['engine']):
        package = lock[name]
        missing = []
        for path, expected in package['files'].items():
            file = destination(path)
            if not file.exists():
                missing.append(path)
            elif sha256(file.read_bytes()).hexdigest() != expected:
                raise SystemExit(f'Local content differs at {path}. Back it up and remove it before restoring.')
        if missing:
            if args.check:
                raise SystemExit(f'Missing {missing[0]}. Run pnpm packages:install.')
            try:
                contents = sources(name, package['commit'])
            except subprocess.CalledProcessError:
                raise SystemExit(f'Fetch packages/{name} with its history before installing {name}.') from None
            if hashes(contents) != package['files']:
                raise SystemExit(f'Unexpected {name} package contents')
            for path in missing:
                file = destination(path)
                file.parent.mkdir(parents=True, exist_ok=True)
                with file.open('xb') as output:
                    output.write(contents[path])
                if name == 'tools' and path.endswith(('.sh', '.py')):
                    file.chmod(0o755)
        print(f"{name} {package['commit'][:12]} verified {len(package['files'])} files")


if __name__ == '__main__':
    main()
