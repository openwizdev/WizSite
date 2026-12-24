import json
import re
import shutil
import subprocess
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

from check import ALL_PAGES, Page, check_discovery

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / 'scripts/changelog-fixtures'
ATOM = {'a': 'http://www.w3.org/2005/Atom'}
FEED = 'changelog/feed.xml'
SELF = 'https://openwiz.dev/' + FEED
MIME = 'application/atom+xml'


class ChangelogFeed(unittest.TestCase):
    def setUp(self):
        temp = self.enterContext(tempfile.TemporaryDirectory())
        self.root = Path(temp) / 'site'
        shutil.copytree(ROOT, self.root, ignore=shutil.ignore_patterns('.git', 'dist', 'node_modules', '__pycache__'))
        (self.root / 'node_modules').symlink_to(ROOT / 'node_modules', target_is_directory=True)
        subprocess.run(['git', 'init', '-q'], cwd=self.root, check=True, timeout=60)
        self.releases = self.root / 'changelog/releases'
        shutil.rmtree(self.releases)
        shutil.copytree(FIXTURES / 'two', self.releases)
        (self.root / 'changelog/stats.json').unlink()
        self.landing = self.root / 'index.html'
        self.set_install_switch('live')
        self.switch = self.root / 'release.json'
        self.output = self.root / 'dist'
        self.feed = self.output / FEED

    def set_install_switch(self, state):
        text, count = re.subn(r'(<div class="install-box" data-install=")[^"]+', rf'\g<1>{state}', self.landing.read_text())
        self.assertEqual(count, 1)
        self.landing.write_text(text)

    def build(self, *, succeeds=True):
        run = subprocess.run(['node', 'build.mjs'], cwd=self.root, capture_output=True, text=True, timeout=120)
        if succeeds:
            self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
            self.assertTrue(self.feed.is_file(), 'the site build must write changelog/feed.xml')
        else:
            self.assertNotEqual(run.returncode, 0)
        return run

    def atom(self):
        return ET.parse(self.feed).getroot()

    def test_built_feed_contains_public_releases_in_page_order(self):
        self.build()
        feed = self.atom()
        self.assertEqual(feed.tag, '{http://www.w3.org/2005/Atom}feed')
        self.assertEqual(feed.findtext('a:id', namespaces=ATOM), SELF)
        self.assertEqual(feed.findtext('a:updated', namespaces=ATOM), '2031-02-03T00:00:00Z')
        self.assertEqual(feed.findtext('a:author/a:name', namespaces=ATOM), 'OpenWiz')
        self.assertEqual(feed.find("a:link[@rel='self']", ATOM).get('href'), SELF)
        entries = feed.findall('a:entry', ATOM)
        self.assertEqual([e.findtext('a:title', namespaces=ATOM) for e in entries], ['0.02', '0.01'])
        self.assertEqual([e.findtext('a:updated', namespaces=ATOM) for e in entries],
                         ['2031-02-03T00:00:00Z', '2031-01-02T00:00:00Z'])
        notes = 'https://github.com/openwizdev/OpenWiz/releases/tag/'
        self.assertEqual([e.findtext('a:id', namespaces=ATOM) for e in entries],
                         [notes + 'v0.1.10', notes + 'v0.1.2'])
        self.assertEqual([e.find("a:link[@rel='alternate']", ATOM).get('href') for e in entries],
                         [notes + 'v0.1.10', notes + 'v0.1.2'])
        summary = entries[0].find('a:summary', ATOM)
        self.assertEqual(list(summary), [])
        self.assertEqual(summary.text, 'Two <em>things</em>.')
        self.assertEqual(entries[0].findtext('a:content', namespaces=ATOM).splitlines(), [
            '- Lists <script>sample</script> threads & specs.', '- Another.',
            '- Costs $$ and keeps $& and $1 as typed, with averyveryverylongidentifierthatmustwrapatthreehundredtwentypixels.',
        ])
        page = (self.output / 'changelog/index.html').read_text()
        self.assertEqual(re.findall(r'<h2 id="v[^"]+">([^<]+) <small>', page), ['0.02', '0.01'])

    def test_both_release_switches_control_the_feed(self):
        shutil.rmtree(self.releases)
        shutil.copytree(FIXTURES / 'ship', self.releases)
        first_release = self.releases / '0.01.json'
        release_data = json.loads(first_release.read_text())
        release_data['bullets'].append('Records the sample workspace settings and shows the current project status.')
        first_release.write_text(json.dumps(release_data))
        for state, titles in [('off', ['0.01']), ('on', ['0.02', '0.01'])]:
            switch = json.loads((FIXTURES / f'ship-{state}.json').read_text())
            self.switch.write_text(json.dumps({**json.loads((ROOT / 'release.json').read_text()), **switch}))
            self.build()
            entries = self.atom().findall('a:entry', ATOM)
            self.assertEqual([e.findtext('a:title', namespaces=ATOM) for e in entries], titles)
            if state == 'on':
                content = entries[0].findtext('a:content', namespaces=ATOM).splitlines()
                self.assertEqual(sum(line.startswith('- ') for line in content), 60)
                self.assertIn('Sample chat', content)
        self.set_install_switch('coming-soon')
        self.build()
        feed = self.atom()
        self.assertEqual(feed.findall('a:entry', ATOM), [])
        self.assertEqual(feed.findtext('a:updated', namespaces=ATOM), '1970-01-01T00:00:00Z')

    def test_failed_release_read_preserves_the_last_feed_and_can_retry(self):
        self.build()
        previous = self.feed.read_bytes()
        release = self.releases / '0.02.json'
        source = release.read_bytes()
        release.unlink()
        release.mkdir()
        failed = self.build(succeeds=False)
        self.assertIn('EISDIR', failed.stderr)
        self.assertEqual(self.feed.read_bytes(), previous)
        release.rmdir()
        release.write_bytes(source)
        self.build()
        self.assertEqual(self.feed.read_bytes(), previous)
        self.assertEqual(release.read_bytes(), source)

    def test_invalid_release_text_and_dates_fail_before_replacing_the_feed(self):
        self.build()
        previous = self.feed.read_bytes()
        release = self.releases / '0.02.json'
        source = release.read_text()
        for original, replacement, error in [
            ('Two <em>', r'Two \u0000<em>', 'character forbidden in XML'),
            ('2031-02-03', '2031-02-30', 'requires a valid release date'),
        ]:
            with self.subTest(error=error):
                self.assertIn(original, source)
                release.write_text(source.replace(original, replacement, 1))
                self.assertIn(error, self.build(succeeds=False).stderr)
                self.assertEqual(self.feed.read_bytes(), previous)
        release.write_text(source)
        self.build()
        self.assertEqual(self.feed.read_bytes(), previous)

    def test_discovery_rejects_broken_atom_and_feed_metadata(self):
        self.build()
        for name, original, replacement, error in [
            (FEED, '</entry>', '</broken>', 'invalid changelog Atom XML'),
            (FEED, '<id>' + SELF + '</id>', '<id>https://example.org/</id>', 'Atom feed id'),
            ('changelog/index.html', 'type="' + MIME + '"', 'type="text/plain"', 'Atom alternate'),
            ('_headers', 'Content-Type: ' + MIME, 'Content-Type: text/plain', 'Atom content type'),
        ]:
            with self.subTest(name=name, error=error):
                target = self.output / name
                text = target.read_text()
                self.assertIn(original, text)
                target.write_text(text.replace(original, replacement, 1))
                try:
                    with self.assertRaisesRegex(AssertionError, error):
                        check_discovery(self.output, {page: Page((self.output / page).read_text()) for page in ALL_PAGES})
                finally:
                    target.write_text(text)
