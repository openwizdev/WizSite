from pathlib import Path
import json
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class Landing(unittest.TestCase):
    def test_release_switch_builds_both_states_and_preserves_the_export_on_a_failed_read(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'site'
            shutil.copytree(ROOT, root, ignore=shutil.ignore_patterns('.git', 'dist', 'node_modules'))
            (root / 'node_modules').symlink_to(ROOT / 'node_modules', target_is_directory=True)
            config = root / 'release.json'
            saved = json.loads(config.read_text())
            saved.pop('landing', None)
            config.write_text(json.dumps(saved))

            def build():
                return subprocess.run(['node', 'build.mjs'], cwd=root, capture_output=True, text=True, timeout=60)

            def built():
                run = build()
                self.assertEqual(run.returncode, 0, run.stderr)
                return (root / 'dist/index.html').read_bytes()

            original = built()
            config.write_text(json.dumps({**saved, 'landing': 'off'}))
            self.assertEqual(built(), original)
            config.write_text(json.dumps({**saved, 'landing': 'on'}))
            changelog = subprocess.run(
                ['node', 'scripts/changelog.mjs'], cwd=root, capture_output=True, text=True, timeout=60,
            )
            self.assertEqual(changelog.returncode, 0, changelog.stderr)
            shipped = built()
            self.assertIn(b'T3 Code', shipped)
            self.assertIn(b'Only <code>local</code> is on', shipped)
            self.assertIn(b'<code class="install-line">Install OpenWiz</code>', shipped)
            browser = subprocess.run(
                ['node', 'scripts/landing-check.mjs', '--shipped', str(root / 'dist')],
                cwd=ROOT, capture_output=True, text=True, timeout=90,
            )
            self.assertEqual(browser.returncode, 0, browser.stdout + browser.stderr)
            print(browser.stdout, end='')
            unrelated = root / 'dist/changelog/index.html'
            prior = unrelated.read_bytes()

            for bad in ('{', '{"landing": "ON"}'):
                with self.subTest(bad=bad):
                    config.write_text(bad)
                    failed = build()
                    self.assertNotEqual(failed.returncode, 0, 'a failed switch read must stop the build')
                    self.assertIn('release.json:', failed.stderr)
                    self.assertEqual((root / 'dist/index.html').read_bytes(), shipped)
                    self.assertEqual(unrelated.read_bytes(), prior)

            landing = root / 'index.html'
            source = landing.read_text()
            live = '<div class="install-box" data-install="live">'
            self.assertEqual(source.count(live), 1)
            landing.write_text(source.replace(live, '<div class="install-box" data-install="coming-soon">'))
            config.write_text(json.dumps({**saved, 'landing': 'on'}))
            held = built()
            self.assertEqual(held.count(b'class="install-box" data-install="coming-soon"'), 1)
            self.assertIn(b'T3 Code', held)

            landing.write_text(source)
            config.write_text(json.dumps({**saved, 'landing': 'off'}))
            self.assertEqual(built(), original)
            self.assertEqual(unrelated.read_bytes(), prior)

    def test_landing_in_a_browser(self):
        run = subprocess.run(['node', 'scripts/landing-check.mjs'], cwd=ROOT, capture_output=True, text=True, timeout=600)
        self.assertEqual(run.returncode, 0, run.stdout + run.stderr)


if __name__ == '__main__':
    unittest.main()
