"""Run adoption against two disposable local Git histories, including a moved tip."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]


def git(repo, *args):
    return subprocess.check_output(['git', '-C', repo, *args], text=True).strip()


def commit(repo):
    git(repo, 'add', '.')
    git(repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
        'commit', '-qm', 'fixture')
    return git(repo, 'rev-parse', 'HEAD')


class Adoption(unittest.TestCase):
    def test_isolated_pin(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            app, engine, staged = root/'app', root/'engine', root/'candidate'
            for repo in [app, engine]:
                repo.mkdir()
                git(repo, 'init', '-q')
            feature = Path('src/lib/character-sheet.ts')
            (engine/feature).parent.mkdir(parents=True)
            (engine/feature).write_text('original')
            original = commit(engine)
            (engine/feature).write_text('reviewed')
            reviewed = commit(engine)
            (engine/feature).write_text('newer')
            commit(engine)

            (app/'scripts').mkdir()
            for script in ('source-packages.py', 'adopt-engine.py'):
                shutil.copy(ROOT/'scripts'/script, app/'scripts')
            (app/'node_modules').symlink_to(ROOT/'node_modules')
            (app/'.gitignore').write_text('/node_modules\n')
            (app/'package.json').write_text('{"type":"module"}')
            (app/'scripts/catalog-pin.ts').write_text(
                "import {readFileSync} from 'node:fs';"
                "if(readFileSync('src/lib/character-sheet.ts','utf8')!=='reviewed') process.exit(1);")
            lock = app/'packages.lock.json'
            lock.write_text(json.dumps({'engine':{'commit':original}}))
            commit(app)
            (app/feature).parent.mkdir(parents=True)
            (app/feature).write_text('local edit')
            cmd = [sys.executable, '-B', str(app/'scripts/adopt-engine.py'),
                   reviewed, '--from', str(engine), '--into', str(staged)]
            subprocess.run(cmd, check=True)
            self.assertEqual((staged/feature).read_text(), 'reviewed')
            self.assertEqual(json.loads((staged/lock.name).read_text())['engine']['commit'], reviewed)
            self.assertEqual(json.loads(lock.read_text())['engine']['commit'], original)
            self.assertEqual((app/feature).read_text(), 'local edit')
            (staged/feature).write_text('another edit')
            self.assertNotEqual(subprocess.run(cmd, capture_output=True).returncode, 0)
            self.assertEqual((staged/feature).read_text(), 'another edit')


if __name__ == '__main__':
    unittest.main()
