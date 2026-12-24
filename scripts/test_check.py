from datetime import datetime, timezone
from hashlib import sha256
from html import escape
from pathlib import Path
import json
import random
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock
from xml.etree import ElementTree

import re

from check import SHARE_IMAGES, SHARE_IMAGE_PINS

from check import ALL_PAGES, ANSWER_PAGES, ART, CTA, DOC_HASHES, FAQ, FAQ_PREREQS, FAQ_WHERE, FOOTER, INSTALL_NOTE_HTML, INSTALL_PREREQS_HTML, FINGERPRINTS, HASHED, INSTALL_SWITCH, ROOT, VERSION, Page, check_changelog, check_current_release, check_discovery, check_image_preloads, check_release_data, check_releases, read_releases, read_versions, split_releases, check_motion, check_privacy, check_ref, check_security_txt, check_site, check_written_versions, discovery_registry, check_vector, check_webp, check_avif, check_png, fingerprint

from check import EXISTING_CSS_BYTES, check_page_delivery

REMOVED_ART = (
    'art/spec-video.mp4',
    'art/spec-video.vtt',
    'art/spec-poster.webp',
    'art/team-boat-poster.webp',
)
REMOVED_LOGS = (
    'tests/ask-red-run.txt',
    'tests/ask-green-run.txt',
    'scripts/changelog-fixtures/red-run-1674.log',
    'scripts/changelog-fixtures/red-run-1674-install.log',
    'scripts/changelog-fixtures/red-run-46-r1.log',
    'scripts/changelog-fixtures/red-run-46-r2.log',
)
WRONG_POSTER = '/favicon.ico'


def edit_built(root, name, change):
    old = next(p for p in root.glob(name.rsplit('.', 1)[0] + '.*.' + name.rsplit('.', 1)[1]))
    was = old.relative_to(root).as_posix()
    data = change(old.read_text()).encode()
    new = fingerprint(name, data)
    old.unlink()
    (root / new).write_bytes(data)
    for page in ALL_PAGES:
        path = root / page
        path.write_text(path.read_text().replace(f'"/{was}"', f'"/{new}"'))


LANDING = ('<html><head><title>OpenWiz</title></head><body><header><nav><a href="/changelog/">Changelog</a></nav></header>'
           '<main><h1>Bring your own everything.</h1></main><footer><a href="/changelog/">Changelog</a></footer></body></html>')
CHANGELOG = ('<html><head><title>Changelog — OpenWiz</title></head><body><main id="main">'
             '<h1>Changelog</h1><p class="lead">What each public release lets you do.</p></main></body></html>')
DATA = {
    '0.01.json': {'name': '0.01', 'semver': '0.1.2', 'date': '2031-01-02', 'headline': 'One thing.',
                  'bullets': ['First line.', 'Second line.'], 'notes': 'https://github.com/openwizdev/OpenWiz/releases/tag/v0.1.2'},
    '0.02.json': {'name': '0.02', 'semver': '0.1.10', 'date': '2031-02-03', 'headline': 'Two things.',
                  'bullets': ['A <b> line & more.', 'Another.', 'Costs $$ and keeps $& as typed.'], 'notes': 'https://github.com/openwizdev/OpenWiz/releases/tag/v0.1.10'},
}
ENTRY = ('<article class="release" aria-labelledby="v{id}"><h2 id="v{id}">{name} <small>· <time datetime="{date}">{day}</time> ({semver})</small></h2>'
         '<p class="headline">{headline}</p><ul>{bullets}</ul><p class="notes"><a href="{notes}">Full notes on GitHub</a></p></article>')
PRE = 'https://github.com/openwizdev/OpenWiz/releases'
LIVE = ('<section class="releases" aria-label="Releases">'
        + ENTRY.format(id='0-02', name='0.02', date='2031-02-03', day='Feb 3, 2031', semver='0.1.10', headline='Two things.',
                       bullets='<li>A &lt;b&gt; line &amp; more.</li><li>Another.</li><li>Costs $$ and keeps $&amp; as typed.</li>', notes=DATA['0.02.json']['notes'])
        + ENTRY.format(id='0-01', name='0.01', date='2031-01-02', day='Jan 2, 2031', semver='0.1.2', headline='One thing.',
                       bullets='<li>First line.</li><li>Second line.</li>', notes=DATA['0.01.json']['notes'])
        + f'<p class="pre">Earlier pre-releases are on <a href="{PRE}">GitHub</a>.</p></section>')
SOON = f'<section class="releases" aria-label="Releases"><p class="pre">No public release yet. The pre-releases are on <a href="{PRE}">GitHub</a>.</p></section>'


def with_switch(state):
    built = (ROOT / 'dist/changelog/index.html').read_text()
    section = subprocess.run(['node', str(ROOT / 'scripts/changelog.mjs'), '--switch', state], capture_output=True, text=True, check=True).stdout
    before, rest = built.split('<!-- releases:start -->')
    return before + '<!-- releases:start -->' + section + '<!-- releases:end -->' + rest.split('<!-- releases:end -->')[1]


class CurrentRelease(unittest.TestCase):
    def test_one_value_changes_the_release_on_every_page_that_names_it(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'site'
            shutil.copytree(ROOT, root, ignore=shutil.ignore_patterns('.git', 'dist', 'node_modules'))
            (root / 'node_modules').symlink_to(ROOT / 'node_modules', target_is_directory=True)
            release = json.loads((root / 'release.json').read_text())
            (root / 'release.json').write_text(json.dumps({**release, 'openwiz': '99.0.0'}))
            build = subprocess.run(['node', 'build.mjs'], cwd=root, capture_output=True, text=True, timeout=120)
            self.assertEqual(build.returncode, 0, build.stderr)
            for name in ('index.html', 'faq/index.html', 'team/index.html', 'drivers/index.html', 'drivers.md',
                         'guides/run-many-coding-agents/index.html', 'SKILL.md', 'llms.txt'):
                with self.subTest(name=name):
                    text = (root / 'dist' / name).read_text()
                    self.assertIn('99.0.0', text)
                    self.assertNotIn(VERSION, text)
            for name in ANSWER_PAGES:
                with self.subTest(name=name):
                    self.assertIn('OpenWiz 99.0.0 runs automatic local fleets', (root / 'dist' / name).read_text())
            for name in ('index.html', 'llms-full.txt', 'SKILL.md'):
                self.assertNotIn('{{', (root / 'dist' / name).read_text())
            check = subprocess.run(['python3', '-B', 'scripts/check.py'], cwd=root, capture_output=True, text=True, timeout=120)
            self.assertNotEqual(check.returncode, 0)
            self.assertIn('add changelog/releases/99.0.0.json from its published notes', check.stderr)

    def test_release_values_and_slots_are_refused_when_wrong(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / 'release.json'
            for bad, error in (('{', 'not readable as JSON'), ('[]', 'openwiz must be'), ('{"wizskills": "0.7.0"}', 'openwiz must be'),
                               ('{"openwiz": "v0.1.4", "wizskills": "0.7.0"}', 'openwiz must be'), ('{"openwiz": "0.1.4"}', 'wizskills must be')):
                with self.subTest(bad=bad):
                    path.write_text(bad)
                    with self.assertRaisesRegex(AssertionError, error):
                        read_versions(path)
                    run = subprocess.run(['node', '--input-type=module', '-e',
                                          "import { pathToFileURL } from 'node:url'; const { readVersions } = await import('./scripts/release.mjs'); readVersions(pathToFileURL(process.argv[1]));",
                                          str(path)], cwd=ROOT, capture_output=True, text=True)
                    self.assertNotEqual(run.returncode, 0)
                    self.assertRegex(run.stderr, error)
        run = subprocess.run(['node', '--input-type=module', '-e', "import { fill } from './scripts/release.mjs'; fill('{{openwizz}}');"],
                             cwd=ROOT, capture_output=True, text=True)
        self.assertNotEqual(run.returncode, 0)
        self.assertIn('unknown release slot {{openwizz}}', run.stderr)

    def test_the_newest_shown_changelog_entry_is_the_current_release(self):
        releases = {'old': {'semver': '0.1.0'}, 'now': {'semver': VERSION}, 'later': {'semver': '99.0.0'}}
        check_current_release(releases, {'99.0.0': 'off'})
        for shown, ship in ((releases, {}), ({'old': releases['old']}, {}), ({}, {})):
            with self.subTest(shown=shown), self.assertRaisesRegex(AssertionError, 'newest Changelog entry'):
                check_current_release(shown, ship)

    def test_a_current_release_written_by_hand_is_refused(self):
        check_written_versions({'page': 'OpenWiz {{openwiz}} is out. Since OpenWiz 0.1.1, more. In OpenWiz 0.1.0, less.'})
        for bad in ('OpenWiz 0.1.3 is out', 'In 0.1.3 the fleet runs here', 'https://github.com/openwizdev/OpenWiz/blob/v0.1.3/docs/install.md'):
            with self.subTest(bad=bad), self.assertRaisesRegex(AssertionError, 'page: write the current release'):
                check_written_versions({'page': bad})


class MarketBrowser(unittest.TestCase):
    def test_browsing_controls_in_the_built_page(self):
        result = subprocess.run(['node', '--input-type=module'], input=r"""
            import { launch, open, SITE, World } from './tests/v2/browser.mjs';

            const browser = await launch();
            try {
                const results = {};
                for (const scripted of [true, false]) {
                    const world = new World();
                    if (!scripted) {
                        const answer = world.answer.bind(world);
                        world.answer = request => /^\/site\.[0-9a-f]+\.js$/.test(new URL(request.url).pathname)
                            ? null : answer(request);
                    }
                    const page = await open(browser, world);
                    try {
                        await page.size(360, 800, true);
                        await page.go(SITE + '/market/');
                        await page.until('location.pathname === "/market/" && document.readyState === "complete"', 'Market');
                        await page.run('document.fonts.ready.then(() => true)');
                        results[scripted ? 'search works with script' : 'search is hidden without script'] = await page.run(`(() => {
                            const search = document.querySelector('#market-q');
                            if (!${scripted}) return search.getClientRects().length === 0;
                            const cards = [...document.querySelectorAll('.market-card')];
                            const name = cards.at(-1).querySelector('h3').textContent;
                            search.value = name.toUpperCase();
                            search.dispatchEvent(new Event('input', { bubbles: true }));
                            const matches = cards.filter(card => !card.classList.contains('is-out'));
                            const found = matches.includes(cards.at(-1)) && matches.length < cards.length;
                            search.value = 'a search with no matching listing';
                            search.dispatchEvent(new Event('input', { bubbles: true }));
                            const empty = document.querySelector('.market-none').getClientRects().length > 0;
                            search.value = '';
                            search.dispatchEvent(new Event('input', { bubbles: true }));
                            return search.getClientRects().length > 0 && found && empty;
                        })()`);
                        for (const width of [320, 360, 375]) {
                            await page.size(width, 800, true);
                            const [fits, canScroll] = await page.run(`(() => {
                                const fit = document.querySelector('.market-tools').getBoundingClientRect().right;
                                const groups = [...document.querySelectorAll('.market-tools fieldset')];
                                const search = document.querySelector('#market-q');
                                const kind = groups[0];
                                const more = kind.querySelector('label[for="market-kind-other"]');
                                kind.scrollLeft = kind.scrollWidth;
                                return [
                                    innerWidth === ${width} && document.documentElement.scrollWidth === ${width} &&
                                        [search, ...groups].every(el => el.getBoundingClientRect().right <= fit),
                                    kind.scrollLeft > 0 && more.getBoundingClientRect().right <= kind.getBoundingClientRect().right,
                                ];
                            })()`);
                            const mode = scripted ? 'with script' : 'without script';
                            results[`controls fit at ${width}px ${mode}`] = fits;
                            results[`More scrolls into view at ${width}px ${mode}`] = canScroll;
                        }
                        if (scripted) {
                            const style = await page.run(`(() => {
                                const tally = document.querySelector('.market-stats .is-verified');
                                const range = document.createRange();
                                range.selectNode(tally.lastChild);
                                const publish = document.querySelector('.market-publish-jump');
                                return {
                                    'verified tally has a gap': range.getBoundingClientRect().left > tally.firstElementChild.getBoundingClientRect().right,
                                    'publish pill has no underline': getComputedStyle(publish).textDecorationLine === 'none',
                                    'phone filter targets are at least 44px tall': [...document.querySelectorAll('.market-tools fieldset label')].every(label => label.offsetHeight >= 44),
                                };
                            })()`);
                            Object.assign(results, style);
                            await page.run(`(() => {
                                const sort = document.querySelector('#market-sort-verified');
                                sort.click();
                                document.querySelector('.market-card .market-tags a').focus();
                            })()`);
                            await page.key('Enter');
                            results['keyboard tag activation keeps focus'] = await page.run(`
                                document.activeElement.matches('.market-card .market-tags a') &&
                                    document.querySelector('.market').classList.contains('is-tagged')
                            `);
                            results['phone clear tag target is at least 44px tall'] =
                                await page.run("document.querySelector('#market-clear-tag').offsetHeight >= 44");
                        }
                        if (world.violations.length) throw new Error(world.violations.join('\n'));
                    } finally {
                        await page.close();
                    }
                }
                console.log(JSON.stringify(results));
            } finally {
                await browser.close();
            }
        """, cwd=ROOT, capture_output=True, text=True, timeout=40)
        self.assertEqual(result.returncode, 0, result.stderr)
        cases = json.loads(result.stdout)
        self.assertEqual(len(cases), 19)
        for behaviour, passed in cases.items():
            with self.subTest(behaviour=behaviour):
                self.assertIs(passed, True)


class Checks(unittest.TestCase):
    def test_valid_site(self):
        check_site(ROOT / 'dist')

    def test_script_written_page_text_fails(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            market = root / 'market/index.html'
            html = market.read_text()
            script_only = (
                '<div id="script-copy"></div><script type="module">'
                'document.getElementById("script-copy").textContent = "Only a script supplies this page copy.";'
                '</script>'
            )
            self.assertIn('</main>', html)
            market.write_text(html.replace('</main>', script_only + '</main>', 1))
            with self.assertRaisesRegex(AssertionError, 'market/index.html:.*empty.*script-copy'):
                check_site(root)

    def test_page_delivery(self):
        copy = ' '.join(['word'] * 40)
        main = f'<main><h1>Heading</h1><p>{copy}</p></main>'
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            path = root / 'sample.html'
            path.write_text(main)
            (root / 'small.css').write_bytes(b'x' * 50_000)
            (root / 'large.css').write_bytes(b'x' * 50_001)
            image = '<img src="/hero.webp" width="600" height="300">'
            preload = '<link rel="preload" as="image" href="/hero.webp">'
            cases = (
                (main.replace('<p>', '<template><p>').replace('</p>', '</p></template>'), 'at least 40 words'),
                (f'<template>{main}</template>', 'at least 40 words'),
                (main.replace('<p>', '<p hidden>'), 'at least 40 words'),
                (main.replace('Heading', ''), 'empty <h1>'),
                (main.replace('Heading', '<span hidden>Heading</span>'), 'empty <h1>'),
                (main.replace('<p>', '<ol><li></li></ol><p>'), 'empty <li>'),
                (main.replace('<p>', '<div class="faq-a"></div><p>'), 'empty <div>'),
                (main.replace('<p>', '<div hidden id="script-copy"></div><p>'), 'empty <div> #script-copy'),
                (main + '<script src="/test.js"></script>', 'render-blocking script'),
                (main + '<script defer>run()</script>', 'render-blocking script'),
                ('<head><script type="module" blocking="render" src="/test.js"></script></head>' + main,
                 'render-blocking script'),
                ('<link rel="stylesheet" href="/large.css">' + main, 'render-blocking CSS'),
                ('<link rel="stylesheet" media="(min-width: 600px)" href="/large.css">' + main, 'render-blocking CSS'),
                (main + '<img src="/small.webp" loading="lazy" width="50">', 'image needs dimensions'),
                (main + image, 'largest eager image must be preloaded'),
                ('<head><link rel="preload" as="image" href="/small.webp"></head>' +
                 main + '<img src="/small.webp" width="50" height="50">' + image,
                 'largest eager image must be preloaded'),
            )
            for html, error in cases:
                with self.subTest(error=error, html=html[:90]):
                    path.write_text(html)
                    with self.assertRaisesRegex(AssertionError, error):
                        check_page_delivery(root, path.name, indexable=True)
            path.write_text(
                '<head><link rel="stylesheet" href="/small.css"><link rel="stylesheet" media="print" href="/large.css">'
                '<script type="application/ld+json">{}</script><script src="/test.js" defer></script>'
                '<script src="/test.js" async></script><script type="module" src="/test.js"></script>'
                + preload + '</head>' + main + image
            )
            with mock.patch('builtins.print') as output:
                check_page_delivery(root, path.name, indexable=True, report=True)
            self.assertIn('50000 B render-blocking CSS', output.call_args.args[0])
            path.write_text(main + '<!--' + random.Random(4073).randbytes(64_000).hex() + '-->')
            with self.assertRaisesRegex(AssertionError, 'compressed HTML'):
                check_page_delivery(root, path.name, indexable=True)

    def test_page_delivery_short_changelog_needs_the_exact_pre_release_copy(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            changelog = root / 'changelog/index.html'
            fallback = with_switch('coming-soon')
            changelog.write_text(fallback)
            landing = root / 'index.html'
            html = landing.read_text()
            landing.write_text(re.sub(r'data-install="[^"]+"', 'data-install="live"', html))
            with self.assertRaisesRegex(AssertionError, 'at least 40 words'):
                check_page_delivery(root, 'changelog/index.html', indexable=True)
            landing.write_text(re.sub(r'data-install="[^"]+"', 'data-install="coming-soon"', html))
            check_page_delivery(root, 'changelog/index.html', indexable=True)
            changelog.write_text(fallback.replace('What each public OpenWiz release lets you do, newest first.', 'Releases.'))
            with self.assertRaisesRegex(AssertionError, 'at least 40 words'):
                check_page_delivery(root, 'changelog/index.html', indexable=True)

    def test_page_delivery_baseline_does_not_allow_growth(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            path = root / 'index.html'
            path.write_text('<link rel="stylesheet" href="/style.css">')
            css = root / 'style.css'
            baseline = EXISTING_CSS_BYTES[path.name]
            css.write_bytes(b'x' * baseline)
            with mock.patch('builtins.print') as output:
                check_page_delivery(root, path.name, indexable=False, report=True)
            self.assertIn('over 50000 B CSS budget', output.call_args.args[0])
            css.write_bytes(b'x' * (baseline + 1))
            with self.assertRaisesRegex(AssertionError, 'render-blocking CSS'):
                check_page_delivery(root, path.name, indexable=False)

    def test_replaced_art_and_run_logs_are_not_shipped(self):
        for name in REMOVED_ART:
            self.assertFalse((ROOT / name).is_file(), name)
            self.assertNotIn(name, ART)
        for name in REMOVED_LOGS:
            self.assertFalse((ROOT / name).is_file(), name)
        self.assertNotIn(WRONG_POSTER.removeprefix('/'), ART)
        text = Path(__file__).read_text()
        self.assertEqual(text.count(f'poster="{WRONG_POSTER}"'), 2)
        replaced = 'spec-' + 'video'
        self.assertNotIn(replaced, (ROOT / 'build.mjs').read_text())
        self.assertNotIn(replaced, (ROOT / 'scripts/test_loudness.py').read_text())

    def test_missing_or_invalid_discovery_output(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            failures = [
                ('index.html', r'<title>.*?</title>', '', 'title'),
                ('drivers/index.html', r'<meta name="description"[^>]*>', '', 'description'),
                ('what-is-openwiz/index.html', r'<link rel="canonical"[^>]*>', '', 'canonical'),
                ('team/index.html', r'<meta property="og:title"[^>]*>', '', 'og:title'),
                ('faq/index.html', r'<meta property="og:image"[^>]*>', '', 'og:image'),
                ('app/index.html', r'<meta name="robots"[^>]*>', '', 'noindex'),
                ('faq/index.html', r'"mainEntity":', '?', 'invalid JSON-LD'),
                ('faq/index.html', r'"text": "The open source kernel', '"text": "A kernel', 'FAQ JSON-LD'),
                ('sitemaps/pages.xml', r'(<url><loc>https://openwiz\.dev/</loc>.*?</url>)', '', 'sitemap must list'),
                ('SKILL.md', r'WizSkills/blob/v[0-9.]+/skills/install', 'WizSkills/blob/maint/0.2/skills/install',
                 'SKILL.md must hand off'),
                ('SKILL.md', r'openwizdev/WizSkills/v[0-9.]+/skills/install', 'openwizdev/WizSkills/maint/0.2/skills/install',
                 'SKILL.md must hand off'),
                ('SKILL.md', r'from WizSkills v[0-9.]+:', 'from WizSkills maint/0.2:', 'SKILL.md must hand off'),
                ('SKILL.md', r'In OpenWiz [0-9]+\.[0-9]+\.[0-9]+,', 'In OpenWiz 0.1.0,', 'SKILL.md must name the release'),
                ('SKILL.md', r'OpenWiz/blob/v[0-9.]+/docs/install\.md', 'OpenWiz/blob/main/docs/install.md#openwiz-010',
                 'SKILL.md must name the release'),
            ]
            for name, pattern, replacement, error in failures:
                with self.subTest(file=name, error=error):
                    path = root / name
                    original = path.read_text()
                    changed, count = re.subn(pattern, replacement, original, count=1)
                    self.assertEqual(count, 1)
                    path.write_text(changed)
                    try:
                        with self.assertRaisesRegex(AssertionError, error):
                            check_site(root)
                    finally:
                        path.write_text(original)
            for name in ('robots.txt', 'sitemap.xml', 'llms.txt', 'llms-full.txt', 'SKILL.md', '404.html'):
                with self.subTest(missing=name):
                    path = root / name
                    original = path.read_bytes()
                    path.unlink()
                    try:
                        with self.assertRaisesRegex(AssertionError, 'missing build output'):
                            check_site(root)
                    finally:
                        path.write_bytes(original)

    def test_sitemap_index_and_sections(self):
        root = ROOT / 'dist'
        ns = {'s': 'http://www.sitemaps.org/schemas/sitemap/0.9'}
        index = ElementTree.parse(root / 'sitemap.xml').getroot()
        self.assertEqual(index.tag, f'{{{ns["s"]}}}sitemapindex')
        self.assertEqual(
            [entry.text for entry in index.findall('s:sitemap/s:loc', ns)],
            ['https://openwiz.dev/sitemaps/pages.xml', 'https://openwiz.dev/sitemaps/market.xml',
             'https://openwiz.dev/sitemaps/answers.xml'],
        )
        market = ElementTree.parse(root / 'sitemaps/market.xml').getroot()
        self.assertEqual([entry.text for entry in market.findall('s:url/s:loc', ns)], ['https://openwiz.dev/market/'])

    def test_discovery_contract_fields(self):
        path = ROOT / 'contracts/discovery.v1.md'
        self.assertTrue(path.is_file(), 'the discovery contract is missing')
        contract = path.read_text()
        for field in ('path', 'title', 'description', 'breadcrumbs', 'section', 'lastmod', 'indexable'):
            self.assertIn(f'`{field}`', contract)
        for section in ('pages', 'market', 'docs', 'answers'):
            self.assertIn(f'`{section}`', contract)
        for entity in ('organization', 'software', 'source'):
            self.assertIn(f'https://openwiz.dev/#{entity}', contract)
        self.assertIn('/faq.md', contract)

    def test_breadcrumbs_end_at_each_canonical_page(self):
        for name in ALL_PAGES:
            with self.subTest(page=name):
                html = (ROOT / 'dist' / name).read_text()
                head = html.split('</head>', 1)[0]
                count = head.count('resource="https://schema.org/BreadcrumbList"')
                if name in ('index.html', '404.html', 'app/index.html', 'counters/index.html'):
                    self.assertEqual(count, 0)
                    continue
                self.assertEqual(count, 1)
                urls = re.findall(r'property="https://schema.org/item" resource="([^"]+)"', head)
                self.assertEqual(urls[0], 'https://openwiz.dev/')
                self.assertEqual(urls[-1], Page(html).head_fields['canonical'][0])

    def test_discovery_rejects_bad_section_sitemaps_and_breadcrumbs(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            market = 'sitemaps/market.xml'
            market_url = r'(<url><loc>https://openwiz\.dev/market/</loc>.*?</url>)'
            market_sitemap = r'(<sitemap><loc>https://openwiz\.dev/sitemaps/market\.xml</loc><lastmod>[^<]+</lastmod></sitemap>)'
            breadcrumb = r'(<link about="\[_:breadcrumb\]" rel="[^"]*" resource="https://schema.org/BreadcrumbList">)'
            cases = [
                ('sitemap.xml', market_sitemap, '', 'sitemap index'),
                ('sitemap.xml', market_sitemap, r'\1\1', 'sitemap index'),
                ('sitemap.xml', r'(<loc>[^<]+/market\.xml</loc>)<lastmod>[^<]+</lastmod>',
                 r'\1<lastmod>1999-01-01</lastmod>', 'newest page'),
                (market, market_url, r'\1\1', 'sitemap must list'),
                (market, r'<lastmod>[^<]*</lastmod>', '<lastmod>2026-02-30</lastmod>', 'lastmod'),
                ('market/index.html', breadcrumb, '', 'BreadcrumbList'),
                ('market/index.html', breadcrumb, r'\1\1', 'BreadcrumbList'),
                ('market/index.html', r'property="https://schema.org/item" resource="https://openwiz\.dev/market/"',
                 'property="https://schema.org/item" resource="https://openwiz.dev/faq/"', 'BreadcrumbList'),
            ]
            for name, pattern, replacement, error in cases:
                with self.subTest(file=name, replacement=replacement):
                    path = root / name
                    original = path.read_text()
                    changed, count = re.subn(pattern, replacement, original, count=1, flags=re.S)
                    self.assertEqual(count, 1)
                    path.write_text(changed)
                    try:
                        parsed = {page: Page((root / page).read_text()) for page in ALL_PAGES}
                        with self.assertRaisesRegex(AssertionError, error):
                            check_discovery(root, parsed)
                    finally:
                        path.write_text(original)

    def test_page_registry_rejects_duplicate_and_invalid_metadata(self):
        subprocess.run(['node', '--input-type=module', '-e', """
            import assert from 'node:assert/strict';
            import { createRegistry } from './scripts/registry.mjs';
            import { sitemapFiles } from './scripts/sitemap.mjs';
            const fixture = {
              path: '/docs/example/', title: 'Example — OpenWiz', description: 'A docs example.',
              breadcrumbs: [{ name: 'Home', path: '/' }, { name: 'Example', path: '/docs/example/' }],
              section: 'docs', lastmod: '2024-02-29', indexable: true,
            };
            const another = {
              ...fixture, path: '/docs/another/', title: 'Another — OpenWiz', description: 'Another example.',
              breadcrumbs: [{ name: 'Home', path: '/' }, { name: 'Another', path: '/docs/another/' }],
            };
            for (const field of ['path', 'title', 'description']) {
              const registry = createRegistry();
              registry.register([fixture]);
              const duplicate = { ...another, [field]: fixture[field] };
              if (field === 'path') duplicate.breadcrumbs = fixture.breadcrumbs;
              assert.throws(() => registry.register([duplicate]), new RegExp('duplicate ' + field));
            }
            for (const [field, value] of [
              ['title', 'OpenWiz ' + 'x'.repeat(53)], ['title', 'Example'],
              ['description', 'x'.repeat(161)], ['lastmod', '2026-02-29'],
            ]) {
              assert.throws(() => createRegistry().register([{ ...fixture, [field]: value }]), new RegExp(field));
            }
            const registry = createRegistry();
            const alias = '/docs/example/index.html';
            assert.throws(() => registry.register([{
              ...another, path: alias, breadcrumbs: [fixture.breadcrumbs[0], { name: 'Alias', path: alias }],
            }]), /path/);
            assert.throws(() => registry.register([fixture, { ...another, title: fixture.title }]), /duplicate title/);
            registry.register([fixture, { ...another, indexable: false }]);
            const answer = {
              path: '/answer/', title: 'Answer — OpenWiz', description: 'An answer example.',
              breadcrumbs: [fixture.breadcrumbs[0], { name: 'Answer', path: '/answer/' }],
              section: 'answers', lastmod: '2026-11-28', indexable: true,
            };
            registry.register([answer]);
            const files = sitemapFiles(registry);
            assert.equal(registry.get(fixture.path).lastmod, fixture.lastmod);
            assert.deepEqual(Object.keys(files).sort(), ['sitemap.xml', 'sitemaps/answers.xml', 'sitemaps/docs.xml']);
            assert.match(files['sitemaps/docs.xml'], /<lastmod>2024-02-29/);
            assert.ok(!files['sitemaps/docs.xml'].includes(another.path));
            assert.ok(files['sitemaps/answers.xml'].includes(answer.path));
        """], cwd=ROOT, check=True)

    def test_registered_page_links_and_fragments_are_checked(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            card_source = Path(temp) / 'cards'
            for asset in ('brand/og/card.js', 'brand/og.png', 'fonts/Geist-var.woff2'):
                target = card_source / asset
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / asset, target)
            fixture = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', """
                import { pathToFileURL } from 'node:url';
                import { withMetadata } from './scripts/discovery.mjs';
                import { loadShareImages, regenerateShareImages, withShareImage } from './scripts/og-images.mjs';
                import { siteRegistry } from './scripts/registry.mjs';
                import { sitemapFiles } from './scripts/sitemap.mjs';
                const path = '/docs/example/';
                const entry = {
                  path, title: 'Example — OpenWiz', description: 'A synthetic docs example.',
                  breadcrumbs: [{ name: 'Home', path: '/' }, { name: 'Example', path }],
                  section: 'docs', lastmod: '2026-11-20', indexable: true,
                };
                const registry = siteRegistry();
                registry.register([entry]);
                const cardRegistry = new Map([[path, entry]]);
                const base = pathToFileURL(process.argv[1] + '/');
                await regenerateShareImages(cardRegistry, base);
                const { file } = (await loadShareImages(cardRegistry, base)).get(path);
                const metadata = withMetadata('docs/example/index.html', entry,
                  '<head><template data-slot="page-metadata"></template></head>' +
                  '<main><h1 id="example">Example</h1><p>This sample page gives the link checker a real destination ' +
                  'with a heading and enough visible text to pass the page delivery check. A link from another page ' +
                  'can point to the heading, and this page can link to other documents in the build.</p></main>');
                const html = withShareImage(metadata, entry.title, file);
                console.log(JSON.stringify({ entry, html, file, sitemaps: sitemapFiles(registry) }));
            """, str(card_source)], cwd=ROOT, text=True, timeout=120))
            name = 'docs/example/index.html'
            card = fixture['file']
            card_bytes = (card_source / card).read_bytes()
            card_hash = sha256(card_bytes).hexdigest()
            (root / card).parent.mkdir(parents=True)
            (root / card).write_bytes(card_bytes)
            page = root / name
            page.parent.mkdir(parents=True)
            page.write_text(fixture['html'])
            for path, content in fixture['sitemaps'].items():
                (root / path).write_text(content)
            (root / 'docs/example.md').write_text('# Example\n')
            with (root / 'llms.txt').open('a') as brief:
                brief.write('- [Example — OpenWiz](https://openwiz.dev/docs/example.md): A synthetic docs example.\n')
            with (root / 'llms-full.txt').open('a') as full:
                full.write('\n## Example — OpenWiz\n\nURL: https://openwiz.dev/docs/example/\n\n# Example\n')
            registry = {**discovery_registry(), name: fixture['entry']}
            source = root / 'faq/index.html'
            original = source.read_text()
            with (mock.patch('check.discovery_registry', return_value=registry),
                  mock.patch.dict(SHARE_IMAGES, {name: (card, card_hash)}),
                  mock.patch.dict(SHARE_IMAGE_PINS, {card: card_hash})):
                main = '<main id="main" class="faq-main">'
                source.write_text(original.replace(main, main + '<a href="/docs/example/#example">Example</a>'))
                check_site(root)
                page.write_text(fixture['html'].replace('</main>', '<a href="/docs/missing/">Missing</a></main>'))
                with self.assertRaisesRegex(AssertionError, 'missing local target'):
                    check_site(root)
                page.write_text(fixture['html'].replace('id="example"', 'id="changed"'))
                with self.assertRaisesRegex(AssertionError, 'missing fragment'):
                    check_site(root)
                page.unlink()
                with self.assertRaisesRegex(AssertionError, 'missing build output'):
                    check_site(root)

    def test_guide_says_a_local_first_fleet_runs_in_its_session_in_0_1_2(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            path = root / 'guides/run-many-coding-agents/index.html'
            always = ('On this computer, your first fleet\u2019s builders and reviewers start with your own login, '
                      'and a scheduled job you approve once wakes your fleet every 10 minutes.')
            changed, count = re.subn(r'On this computer, your first fleet\u2019s builders and reviewers[^.]*\.', always, path.read_text())
            self.assertEqual(count, 2, 'the step and its HowTo JSON-LD')
            path.write_text(changed)
            with self.assertRaisesRegex(AssertionError, 'local first fleet'):
                check_site(root)

    def test_guide_page_discovery_and_rules(self):
        guide = 'guides/run-many-coding-agents/index.html'
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            failures = [
                (guide, r'<title>.*?</title>', '', 'title'),
                (guide, r'<meta name="description"[^>]*>', '', 'description'),
                (guide, r'<link rel="canonical"[^>]*>', '', 'canonical'),
                (guide, r'"name": "Install OpenWiz"', '"name": "Setup OpenWiz"', 'HowTo JSON-LD'),
                (guide, r'<h1>How to run many coding agents at once</h1>', '<h1>Run coding agents</h1>', 'guide h1 and HowTo name'),
                (guide, rf'OpenWiz {re.escape(VERSION)} carries', 'OpenWiz 99.0.0 carries', f'names no release after OpenWiz {VERSION}'),
                (guide, rf'These steps are for OpenWiz {re.escape(VERSION)}', 'These steps are for OpenWiz 0.1.0', 'the guide names the current release'),
                ('what-is-openwiz/index.html', r'href="/guides/run-many-coding-agents/">Guide: run many coding agents</a>', 'href="/faq/">Guide</a>', 'overview links the guide'),
                ('sitemaps/pages.xml', r'<url><loc>https://openwiz\.dev/guides/run-many-coding-agents/</loc>.*?</url>', '', 'sitemap must list'),
                ('llms.txt', r'- \[How to run many coding agents at once\]\(https://openwiz\.dev/guides/run-many-coding-agents/\)[^\n]*\n', '', 'invalid llms.txt'),
            ]
            for name, pattern, replacement, error in failures:
                with self.subTest(file=name, error=error):
                    path = root / name
                    original = path.read_text()
                    changed, count = re.subn(pattern, replacement, original, count=1)
                    self.assertEqual(count, 1)
                    path.write_text(changed)
                    try:
                        with self.assertRaisesRegex(AssertionError, error):
                            check_site(root)
                    finally:
                        path.write_text(original)
            path = root / guide
            original = path.read_bytes()
            path.unlink()
            try:
                with self.assertRaisesRegex(AssertionError, 'missing build output'):
                    check_site(root)
            finally:
                path.write_bytes(original)

    def test_discovery_rejects_a_missing_markdown_copy(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            (root / 'faq.md').unlink(missing_ok=True)
            with self.assertRaisesRegex(AssertionError, 'missing Markdown copy: faq.md'):
                check_discovery(root, {name: Page((root / name).read_text()) for name in ALL_PAGES})

    def test_discovery_checks_markdown_links_and_crawler_files(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            failures = [
                ('faq/index.html', r'<link rel="alternate" type="text/markdown"[^>]*>', '', 'Markdown alternate'),
                ('llms.txt', r'^- .*\(https://openwiz\.dev/faq\.md\).*\n', '', 'llms.txt.*faq.md'),
                ('llms-full.txt', r'(?m)^6\. .*Watch it ship.*\n', '', 'llms-full.txt.*guide'),
                ('llms-full.txt', r'(?ms)^## FAQ — OpenWiz\n.*?(?=^## Drivers — OpenWiz\n)', '', 'llms-full.txt.*faq.md'),
                ('_headers', r'^/\*\.md\n  Content-Type: text/markdown; charset=utf-8\n', '', 'Markdown content type'),
            ]
            for name, pattern, replacement, error in failures:
                with self.subTest(file=name, error=error):
                    path = root / name
                    original = path.read_text()
                    changed, count = re.subn(pattern, replacement, original, count=1, flags=re.M)
                    self.assertEqual(count, 1)
                    path.write_text(changed)
                    try:
                        with self.assertRaisesRegex(AssertionError, error):
                            check_discovery(root, {page: Page((root / page).read_text()) for page in ALL_PAGES})
                    finally:
                        path.write_text(original)

    def test_markdown_conversion_preserves_main_content(self):
        html = """<head><title>Head noise</title></head>
        <body><header>Site header</header><main>
        <nav>Menu noise</nav><script>window.noise = true;</script>
        <h1>A &amp; B</h1>
        <p>Read <a title="2 > 1" href='../intro/?x=1&amp;y=2'><strong>the intro</strong></a>
        and <a href="#commands">commands</a>.</p>
        <ol start="3"><li>Start<ul><li>Nested</li></ul></li><li>Finish</li></ol>
        <pre><code class="language-sh">echo &lt;name&gt;
  printf '%s' '```'
</code></pre><footer>Footer noise</footer></main><aside>Aside noise</aside></body>"""
        result = subprocess.run(['node', '--input-type=module', '-e', """
            import { readFileSync } from 'node:fs';
            import { toMarkdown } from './scripts/mirrors.mjs';
            process.stdout.write(toMarkdown(readFileSync(0, 'utf8'), 'https://openwiz.dev/guides/sample/'));
        """], cwd=ROOT, input=html, text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout, """# A & B

Read [**the intro**](https://openwiz.dev/guides/intro/?x=1&y=2) and [commands](https://openwiz.dev/guides/sample/#commands).

3. Start
   - Nested
4. Finish

````sh
echo <name>
  printf '%s' '```'
````
""")

    def test_broken_targets_fragments_and_schemes(self):
        root = ROOT / 'dist'
        page = root / 'index.html'
        pages = {page: Page(page.read_text())}
        for ref in ('/missing.css', '/#missing-id', '/fonts/missing.woff2',
                    'javascript:alert(1)', 'https://example.com/',
                    '//github.com/openwizdev/openwiz', '/../../outside'):
            with self.subTest(ref=ref), self.assertRaises(AssertionError):
                check_ref(root, page, ref, pages)
        for ref in ('/#main', '/', 'https://github.com/openwizdev/WizSkills'):
            check_ref(root, page, ref, pages)

    def test_missing_licence_and_bad_css_resource(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            licence = root / 'fonts/OFL.txt'
            original = licence.read_bytes()
            licence.unlink()
            with self.assertRaises(AssertionError):
                check_site(root)
            licence.write_bytes(original)
            gsap_licence = root / 'vendor/GSAP-LICENSE.txt'
            gsap_licence.unlink()
            with self.assertRaisesRegex(AssertionError, 'missing build output'):
                check_site(root)
            gsap_licence.write_bytes((ROOT / 'vendor/GSAP-LICENSE.txt').read_bytes())
            edit_built(root, 'site.css', lambda t: t + '\np { background: url(/missing.png) }\n')
            with self.assertRaises(AssertionError):
                check_site(root)

    def test_privacy_in_text_paths_and_checker(self):
        for marker in ('Closed' + 'Wiz', '/' + 'Users' + '/example',
                       'private/' + 'evidence/', 'docs/' + 'grills/',
                       'thr' + '_synthetic', 'cr' + '_sub_synthetic'):
            with self.subTest(marker=marker):
                with self.assertRaises(AssertionError):
                    check_privacy('example.txt', marker.encode())
                with self.assertRaises(AssertionError):
                    check_privacy(marker + '.txt', b'safe text')
                with self.assertRaises(AssertionError):
                    check_privacy('scripts/check.py', marker.encode())
        check_privacy('index.html', b'<p>Building in public</p>')
        placeholder = b'{"state_dir": "/' + b'home/' + b'someone/.local/state/openwiz-agents"}'
        check_privacy('ask-docs/docs/github-app.md', placeholder)
        check_privacy('dist/ask-index.json', placeholder)
        with self.assertRaises(AssertionError):
            check_privacy('index.html', placeholder)
        with self.assertRaises(AssertionError):
            check_privacy('ask-docs/docs/github-app.md', b'{"state_dir": "/' + b'home/' + b'owner/.local"}')
        with self.assertRaises(AssertionError):
            check_privacy('fonts/unreviewed.woff2', b'wOF2')
        with self.assertRaises(AssertionError):
            check_privacy('fonts/Virgil.woff2', b'wOF2tampered')
        with self.assertRaises(UnicodeDecodeError):
            check_privacy('unknown.bin', b'\xff')


    def test_webp_metadata_and_inline_svg(self):
        def webp(*chunks):
            body = b'WEBP' + b''.join(k + len(v).to_bytes(4, 'little') + v + b'\0' * (len(v) & 1) for k, v in chunks)
            return b'RIFF' + len(body).to_bytes(4, 'little') + body
        check_webp(webp((b'VP8L', b'xyz')))
        for bad in (webp((b'VP8L', b'xyz'), (b'EXIF', b'name')), webp((b'XMP ', b'x')), b'GIF89a' + b'\0' * 8):
            with self.subTest(bad=bad[:16]), self.assertRaises(AssertionError):
                check_webp(bad)
        for path in ('elsewhere/x.webp', 'art/new.webp', 'art/seal.webp'):
            with self.subTest(path=path), self.assertRaises(AssertionError):
                check_privacy(path, webp((b'VP8L', ('cr' + '_sub_x').encode())))
        root = ROOT / 'dist'
        page = root / 'index.html'
        pages = {page: Page(page.read_text())}
        check_ref(root, page, "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='m2.5 5 1.7 1.7' fill='none' stroke='%2316110a' stroke-width='1.5'/%3E%3C/svg%3E", pages)
        for bad in ("%3Csvg onload='x'%3E%3C/svg%3E", "%3Csvg onload ='x'%3E%3C/svg%3E",
                    "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M0 0' fill='none' stroke='%23000000' stroke-width='1' onclick ='x'/%3E%3C/svg%3E",
                    "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cimage href='x'/%3E%3C/svg%3E"):
            with self.subTest(svg=bad), self.assertRaises(AssertionError):
                check_ref(root, page, 'data:image/svg+xml,' + bad, pages)

    def test_avif_metadata(self):
        data = (ROOT / 'art/era-2-grill-sq-480.avif').read_bytes()
        check_avif(data)
        at = data.index(b'av01', data.index(b'infe'))
        for bad in (data[:-1], data.replace(b'ftypavif', b'ftypheic', 1), data[:at] + b'Exif' + data[at + 4:], b'GIF89a' + b'\0' * 8):
            with self.subTest(bad=bad[:16]), self.assertRaises(AssertionError):
                check_avif(bad)
        with self.assertRaises(AssertionError):
            check_privacy('art/new.avif', data)
        import zlib
        chunk = lambda kind, body: len(body).to_bytes(4, 'big') + kind + body + zlib.crc32(kind + body).to_bytes(4, 'big')
        png = lambda *extra: b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', bytes(13)) + b''.join(extra) + chunk(b'IDAT', b'x') + chunk(b'IEND', b'')
        clean = png()
        check_png(clean)
        existing = next(iter(DOC_HASHES))
        check_privacy(existing, (ROOT / existing).read_bytes())
        for path in ('docs/evidence/speed/x/home.png', existing, 'docs/new.png'):
            with self.subTest(unpinned=path), self.assertRaisesRegex(AssertionError, 'unreviewed picture'):
                check_privacy(path, clean)
        with mock.patch.dict(DOC_HASHES, {'docs/evidence/speed/x/home.png': sha256(clean).hexdigest()}):
            check_privacy('docs/evidence/speed/x/home.png', clean)
        for bad in (png(chunk(b'tEXt', b'Author\0someone')), png(chunk(b'eXIf', b'x')), png(chunk(b'iCCP', b'x')), clean[:-3]):
            with self.subTest(bad=bad[-24:]), mock.patch.dict(DOC_HASHES, {'docs/evidence/speed/x/home.png': sha256(bad).hexdigest()}):
                with self.assertRaises(AssertionError):
                    check_privacy('docs/evidence/speed/x/home.png', bad)
        marked = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', bytes(13)) + chunk(b'IDAT', ('cr' + '_sub_x').encode()) + chunk(b'IEND', b'')
        with mock.patch.dict(DOC_HASHES, {'docs/evidence/speed/x/home.png': sha256(marked).hexdigest()}):
            with self.assertRaisesRegex(AssertionError, 'private marker'):
                check_privacy('docs/evidence/speed/x/home.png', marked)

    def test_right_sized_images(self):
        phone = '<link rel="preload" as="image" type="image/avif" media="(max-width: 480px)"'
        cases = (
            ('index.html', phone, '<link rel="preload" as="image" type="image/avif" media="(max-width: 480px)" data-x', None),
            ('index.html', 'class="landscape"', 'class="landscape" loading="lazy"', 'never lazy'),
            ('index.html', 'class="moment-art" src="/art/moments-sea.webp" alt="" width="1600" height="705" loading="lazy"',
             'class="moment-art" src="/art/moments-sea.webp" alt="" width="1600" height="705"', 'loading="lazy" decoding="async"'),
            ('index.html', 'srcset="/art/moments-sea-1600.avif"', 'srcset="/art/moments-sea-9.avif"', 'missing local target'),
            ('drivers/index.html', '<source type="image/avif" srcset="/art/drivers-d-sea-1536.avif">', '', 'unused art variants'),
            ('index.html', 'imagesizes="470px"', 'imagesizes="400px"', 'preload the painting'),
        )
        for page, old, new, error in cases:
            with self.subTest(page=page, new=new), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                path = root / page
                text = path.read_text()
                self.assertIn(old, text)
                if page == 'index.html' and old == phone:
                    head, rest = text.split('</head>', 1)
                    text = head.replace(old, '<!--', 1).replace('fetchpriority="high">', 'fetchpriority="high">-->', 1) + '</head>' + rest
                    path.write_text(text)
                    error = 'preload'
                else:
                    path.write_text(text.replace(old, new, 1))
                with self.assertRaisesRegex(AssertionError, error or '.'):
                    check_site(root)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            edit_built(root, 'site.css', lambda css: css.replace('.hero-fleet span { display: block;', '.hero-fleet span { background-image: url(/art/fleet-frames.webp); display: block;', 1))
            with self.assertRaisesRegex(AssertionError, 'sprite sheet'):
                check_site(root)

    def test_image_preloads_match_active_sources(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            drivers = root / 'drivers/index.html'
            old = '<link rel="preload" href="/art/drivers-d-sea-1536.avif" as="image" type="image/avif" fetchpriority="high">'
            new = '<link rel="preload" href="/art/drivers-d-sea.webp" as="image" type="image/webp">'
            text = drivers.read_text()
            self.assertIn(old, text)
            drivers.write_text(text.replace(old, new, 1))
            with self.assertRaisesRegex(AssertionError, 'does not match an active'):
                check_site(root)
        check_image_preloads(
            'plain.html',
            '<html><head><link rel="preload" href="/art/hero-cave.webp" as="image" type="image/webp"></head>'
            '<body><img src="/art/hero-cave.webp" alt=""></body></html>',
        )
        check_image_preloads(
            'picture.html',
            '<html><head><link rel="preload" as="image" type="image/avif" imagesrcset="/art/a-800.avif 800w" imagesizes="100vw"></head>'
            '<body><picture><source type="image/avif" srcset="/art/a-800.avif 800w" sizes="100vw"><img src="/art/a.webp" alt=""></picture></body></html>',
        )
        for bad, error in (
            ('<html><head><link rel="preload" href="/art/a.webp" as="image" type="image/webp"></head>'
             '<body><picture><source type="image/avif" srcset="/art/a-800.avif"><img src="/art/a.webp" alt=""></picture></body></html>',
             'does not match an active'),
            ('<html><head><link rel="preload" as="image" type="image/avif" imagesrcset="/art/a-800.avif 800w" imagesizes="50vw"></head>'
             '<body><picture><source type="image/avif" srcset="/art/a-800.avif 800w" sizes="100vw"><img src="/art/a.webp" alt=""></picture></body></html>',
             'does not match an active'),
            ('<html><head><link rel="preload" href="/art/unused.webp" as="image" type="image/webp"></head>'
             '<body><img src="/art/other.webp" alt=""></body></html>',
             'does not match an active'),
            ('<html><head></head><body><link rel="preload" href="/art/a.webp" as="image" type="image/webp"><img src="/art/a.webp" alt=""></body></html>',
             'must live in <head>'),
        ):
            with self.subTest(bad=bad[:80]), self.assertRaisesRegex(AssertionError, error):
                check_image_preloads('bad.html', bad)

    def test_css_escapes_and_unreadable_urls(self):
        for bad in ('\np { background: url(https://exa\\\nmple.com/x.png) }\n',
                    '\np { background: u\\72l(https://example.com/x.png) }\n',
                    '\np { background: url( "https://example.com/x.png ) }\n'):
            with self.subTest(css=bad), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                edit_built(root, 'site.css', lambda t: t + bad)
                with self.assertRaises(AssertionError):
                    check_site(root)

    def test_banned_word(self):
        word = 'play' + 'book'
        for text in (word, word.title() + 's', 'a ' + word.upper()):
            with self.subTest(text=text), self.assertRaises(AssertionError):
                check_privacy('index.html', f'<p>{text}</p>'.encode())
        with self.assertRaises(AssertionError):
            check_privacy('README.md', f'skills are {word}s'.encode())

    def test_encoded_landing_copy(self):
        headline = '<h1>Bring your own everything.</h1>'
        for old, new, error in (
                (headline, headline + '<p>play&#98;ook</p>', 'banned word'),
                (headline, headline + '<p>play<b>bo</b>ok</p>', 'banned word'),
                (headline, headline + '<p>Building in p&#117;blic</p>', 'cut copy'),
                (headline, headline + '<p>Building <em>in</em> public</p>', 'cut copy'),
                ('src="/art/hero-cave.webp" width="192" height="192" alt=""',
                 'src="/art/hero-cave.webp" width="192" height="192" alt="Pl&#97;ybook"', 'banned word'),
                ('src="/art/hero-cave.webp" width="192" height="192" alt=""',
                 'src="/art/hero-cave.webp" width="192" height="192" alt="Illustration, not l&#105;ve data"', 'cut copy'),
                (headline, '<h1>Bring your own anything.</h1>', 'headline changed'),
                ('<p class="sub">You make the decisions.<br>The agents run the factory.</p>',
                 '<p class="sub">You decide.<br>Agents build.</p>', 'subline changed'),
                ('<p class="sub">You make the decisions.<br>The agents run the factory.</p>', '', 'subline changed')):
            with self.subTest(new=new), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                landing = root / 'index.html'
                text = landing.read_text()
                self.assertIn(old, text)
                landing.write_text(text.replace(old, new, 1))
                with self.assertRaisesRegex(AssertionError, error):
                    check_site(root)

    def test_product_first_landing(self):
        for change, error in (
                (lambda t: t.replace('Build a to-do app', 'Build an app'), 'missing landing story copy'),
                (lambda t: t.replace('<h3>Watch your spec</h3>', '<h3>Watch it ship</h3>'), 'three moments'),
                (lambda t: t.replace('<h3>Watch it ship</h3>', '<h3>Approve the plan</h3><h3>Watch it ship</h3>'), 'three moments'),
                (lambda t: t.replace('The real spec of an OpenWiz-built to-do app', 'A sample spec'), "to-do app's real spec"),
                (lambda t: t.replace('<p class="reply">Yes, greyed out.</p>', '<p class="reply">Yes.</p>'), 'Answer a few questions moment must show'),
                (lambda t: t.replace('<h4>Problem Statement</h4>', '<!-- <h4>Problem Statement</h4> -->'), 'Watch your spec moment must show'),
                (lambda t: t.replace('todo-demo.tasks.v1', 'tasks'), 'Watch your spec moment must show'),
                (lambda t: re.sub(r'(<li class="moment-step moment-grill">.*?</li>)', r'<!-- \1 -->', t, count=1, flags=re.S), 'Answer a few questions moment must show'),
                (lambda t: re.sub(r'(<li class="moment-step moment-ship">.*?</li>)', r'<!-- \1 -->', t, count=1, flags=re.S), 'Watch it ship moment must show|described capture'),
                (lambda t: re.sub(r'<img class="app-shot"[^>]*>', '', t), 'described capture of the live app'),
                (lambda t: t.replace('class="app-shot" src="/art/todo-app.webp" alt="The', 'class="app-shot" src="/art/todo-app.webp" alt=" " data-x="'), 'described capture of the live app'),
                (lambda t: t.replace('<summary>The spec</summary>', '<summary>The spec</summary><a href="https://github.com/openwizdev/openwiz">x</a>'), 'keep visitors on the site'),
                (lambda t: t.replace('<summary>The live app</summary>', '<summary><a href="https://openwizdev.github.io/todo-demo/">The live app</a></summary>'), 'keep visitors on the site|unexpected external URL'),
                (lambda t: t.replace('<summary>The spec</summary>', "<summary>The spec</summary><a href='https://github.com/openwizdev/openwiz'>x</a>"), 'keep visitors on the site'),
                (lambda t: t.replace('<summary>The spec</summary>', '<summary>The spec</summary><a href=//github.com/openwizdev/openwiz>x</a>'), 'keep visitors on the site|unexpected external URL'),
                (lambda t: t.replace('</span></p>\n              <p class="reply">Yes, greyed out.</p>', '</span></p>\n'), 'expanded grill must show each question with its answer: Keep'),
                (lambda t: t.replace('</span></p>\n              <p class="reply">One list for now.</p>', '</span></p>\n              <p class="reply">Several lists.</p>'), 'expanded grill must show each question with its answer: Where'),
                (lambda t: t.replace('<p class="ask">Where should tasks live?</p><p class="reply">One list for now.</p>', '<p class="ask">Where should tasks live?</p>'), 'grill bubbles must show each question with its answer: Where'),
                (lambda t: t.replace('</main>', '<p>Add a dark mode toggle</p></main>'), 'old example'),
                (lambda t: t.replace('Oil painting of Wiz scholars studying a to-do list', ''), 'painting without a description')):
            with self.subTest(error=error), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                landing = root / 'index.html'
                text = landing.read_text()
                changed = change(text)
                self.assertNotEqual(changed, text)
                landing.write_text(changed)
                with self.assertRaisesRegex(AssertionError, error):
                    check_site(root)

    def test_hero_names_no_approval_step(self):
        for name, old, new in (
                ('index.html', 'Tell it your idea in plain words.', 'Tell it your idea in plain words and an approved plan.'),
                ('index.html', '<p class="demo-status">', '<p class="demo-status">Approve the plan · '),
                ('site.js', "label: 'Writing the spec'", "label: 'Approving the plan'")):
            with self.subTest(new=new), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                if name == 'site.js':
                    edit_built(root, name, lambda t: t.replace(old, new, 1) if old in t else self.fail(old))
                else:
                    page = root / name
                    text = page.read_text()
                    self.assertIn(old, text)
                    page.write_text(text.replace(old, new, 1))
                with self.assertRaisesRegex(AssertionError, 'approval step'):
                    check_site(root)

    def test_changelog_named_everywhere(self):
        check_changelog(LANDING, CHANGELOG)
        for landing, error in (
                (LANDING.replace('>Changelog</a></nav>', '>Ship log</a></nav>'), 'nav and footer'),
                (LANDING.replace('>Changelog</a></footer>', '>Ship log</a></footer>'), 'nav and footer'),
                (LANDING.replace('</footer>', '<a href="/changelog">Changelog</a></footer>'), 'nav and footer'),
                (LANDING.replace('<a href="/changelog/">Changelog</a></nav>', '</nav>'), 'nav and footer'),
                (LANDING.replace('</title>', '</title><style>.part{color:red}</style>'), 'no inline styles'),
                (LANDING.replace('</h1>', '</h1><p>See the ship&#32;log.</p>'), 'never ship log')):
            with self.subTest(landing=landing[-90:]), self.assertRaisesRegex(AssertionError, error):
                check_changelog(landing, CHANGELOG)
        for changelog, error in (
                (CHANGELOG.replace('<h1>Changelog</h1>', '<h1>Ship log</h1>'), 'never ship log'),
                (CHANGELOG.replace('<title>Changelog — OpenWiz', '<title>Ship log — OpenWiz'), 'never ship log'),
                (CHANGELOG.replace('<h1>Changelog</h1>', '<h1>Releases</h1>'), 'heading must be Changelog'),
                (CHANGELOG.replace('<title>Changelog — OpenWiz', '<title>OpenWiz'), 'title must be Changelog')):
            with self.subTest(changelog=error), self.assertRaisesRegex(AssertionError, error):
                check_changelog(LANDING, changelog)

    def test_changelog_is_its_title_one_line_and_entries(self):
        for changelog, error in (
                (CHANGELOG.replace('</main>', '<figure class="repo-map"><svg role="img" aria-label="x"></svg></figure></main>'), 'nothing else'),
                (CHANGELOG.replace('</main>', '<h2>What exists today</h2></main>'), 'nothing else'),
                (CHANGELOG.replace('</main>', '<section class="part"><h3>OpenWiz</h3></section></main>'), 'nothing else'),
                (CHANGELOG.replace('</main>', '<p class="lead">Again.</p></main>'), 'nothing else'),
                (CHANGELOG.replace('</main>', '<ul><li>More.</li></ul></main>'), 'nothing else'),
                (CHANGELOG.replace('lets you do.', 'lets you do in WizVault.'), 'private repository is named'),
                (CHANGELOG.replace('lets you do.', 'lets you do in Wiz<b>Room</b>.'), 'private repository is named|nothing else'),
                (CHANGELOG.replace('lets you do.', 'lets you do, since 0.01.'), 'version number or date'),
                (CHANGELOG.replace('lets you do.', 'lets you do, since 2026.'), 'version number or date'),
                (CHANGELOG.replace('</title>', '</title><style>.release{color:red}</style>'), 'never inline')):
            with self.subTest(error=error, at=changelog[-120:]), self.assertRaisesRegex(AssertionError, error):
                check_changelog(LANDING, changelog)

    def test_release_data(self):
        for name, data in DATA.items():
            check_release_data(name, data)
        one = DATA['0.01.json']
        for change, error in (
                ({'bullets': []}, 'missing bullets'),
                ({'bullets': ['Line.'] * 7}, '7 bullets'),
                ({'bullets': ['Line.', '']}, 'empty bullet'),
                ({'bullets': ['Line.', 'x' * 121]}, 'over 120 characters'),
                ({'bullets': ['Line.', 'Two\nlines.']}, 'one line per bullet'),
                ({'bullets': ['Line.', 'Runs on WizVault.']}, 'private repository is named'),
                ({'bullets': ['Line.', 'Runs on <WizVault>.']}, 'private repository is named'),
                ({'headline': 'Runs on <b>WizVault</b>.'}, 'private repository is named'),
                ({'notes': ''}, 'missing notes'),
                ({'notes': None}, 'missing notes'),
                ({'notes': 'https://example.com/v0.1.2'}, 'notes link'),
                ({'notes': 'https://github.com/openwizdev/OpenWiz/releases/tag/v0.1.3'}, 'notes link'),
                ({'headline': ''}, 'missing headline'),
                ({'headline': 'x' * 81}, 'one-line headline'),
                ({'name': '0.02'}, 'names the file'),
                ({'name': 'v1'}, 'names the file'),
                ({'semver': '0.0.17', 'notes': 'https://github.com/openwizdev/OpenWiz/releases/tag/v0.0.17'}, 'from 0.1.0'),
                ({'date': 'Nov 21'}, 'YYYY-MM-DD'),
                ({'bullets': 'One line.'}, 'bullets a list'),
                ({'extra': 'x'}, 'unexpected fields')):
            with self.subTest(error=error), self.assertRaisesRegex(AssertionError, error):
                check_release_data('0.01.json', {**one, **change})
        missing = dict(one)
        del missing['notes']
        with self.assertRaisesRegex(AssertionError, 'missing notes'):
            check_release_data('0.01.json', missing)
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            for name, data in DATA.items():
                (folder / name).write_text(json.dumps(data))
            self.assertEqual(read_releases(folder), DATA)
            (folder / '0.03.json').write_text(json.dumps({**one, 'name': '0.03'}))
            with self.assertRaisesRegex(AssertionError, 'each release once'):
                read_releases(folder)
            (folder / '0.03.json').write_text('{')
            with self.assertRaisesRegex(AssertionError, 'not JSON'):
                read_releases(folder)
            (folder / '0.03.json').unlink()
            (folder / 'notes.md').write_text('x')
            with self.assertRaisesRegex(AssertionError, 'only release data files'):
                read_releases(folder)
        read_releases()

    def test_generated_releases(self):
        page = CHANGELOG.replace('</main>', '<!-- releases:start -->' + LIVE + '<!-- releases:end --></main>')
        self.assertEqual(split_releases(page), (CHANGELOG, LIVE))
        check_releases(LIVE, DATA, True)
        check_releases(LIVE.replace('<h2 id="v0-02">0.02 <small>', '<h2 id="v0-02">0.02 <small class="semver">'), DATA, True)
        check_releases(SOON, DATA, False)
        check_releases(SOON, {}, True)
        for built in (CHANGELOG, page.replace('</main>', '</main><!-- releases:start --><!-- releases:end -->'),
                      page.replace('<!-- releases:end --></main>', '<!-- releases:end --><p>after</p></main>')):
            with self.subTest(built=built[-80:]), self.assertRaises(AssertionError):
                split_releases(built)
        first, second = LIVE.removeprefix('<section class="releases" aria-label="Releases">').split('</article>')[:2]
        for section, live, error in (
                (LIVE, False, 'entries shown'),
                (SOON, True, 'entries shown'),
                (SOON.replace('No public release yet.', 'OpenWiz 0.01 is coming.'), False, 'no release version'),
                (SOON.replace('No public release yet.', 'Nov 21, 2026.'), False, 'no release version'),
                (LIVE.replace(first + '</article>', ''), True, 'entries shown'),
                (LIVE.replace(second + '</article>', second + '</article>' + second + '</article>'), True, 'entries shown'),
                (LIVE.replace(first + '</article>', '').replace(second + '</article>', second + '</article>' + first + '</article>'), True, 'newest first'),
                (LIVE.replace('(0.1.10)', '(0.1.11)'), True, 'newest first'),
                (LIVE.replace('<h2 id="v0-02">0.02 <small>· <time datetime="2031-02-03">Feb 3, 2031</time> (0.1.10)</small></h2>',
                              '<h2 id="v0-02"><small class="semver">· <time datetime="2031-02-03">Feb 3, 2031</time> (0.1.10)</small> 0.02</h2>'), True, 'public name'),
                (LIVE.replace('<h2 id="v0-02">0.02 <small>', '<h2 id="v0-02">0.0<small>').replace('(0.1.10)</small></h2>', '(0.1.10)</small>2</h2>'), True, 'public name'),
                (LIVE.replace('Feb 3, 2031', 'Feb 4, 2031'), True, 'newest first'),
                (LIVE.replace('datetime="2031-02-03"', 'datetime="2031-02-04"'), True, "entry's date"),
                (LIVE.replace('Two things.', 'Two things!'), True, "entry's headline"),
                (LIVE.replace('<li>Another.</li>', ''), True, "entry's bullets"),
                (LIVE.replace('<li>Another.</li>', '<li>Another.</li><li>Extra.</li>'), True, "entry's bullets"),
                (LIVE.replace('Full notes on GitHub</a>', 'Full notes</a> <a href="/">here</a>'), True, 'one link'),
                (LIVE.replace(DATA['0.02.json']['notes'], PRE), True, 'one link'),
                (LIVE.replace('<p class="pre">Earlier pre-releases are on <a href="' + PRE + '">GitHub</a>.</p>', ''), True, 'pre-releases'),
                (LIVE.replace(f'<a href="{PRE}">', '<a href="https://github.com/openwizdev/OpenWiz">'), True, 'pre-releases'),
                (LIVE.replace('<li>Another.</li>', '<li><script>x</script></li>'), True, 'unexpected element'),
                (LIVE.replace('<li>Another.</li>', '<li><img src="/x.png"></li>'), True, 'unexpected element'),
                (LIVE.replace('<p class="headline">', '<p class="headline" onclick="x()">'), True, 'unexpected attribute'),
                (LIVE.replace('<section class="releases" aria-label="Releases">', '<section class="releases">'), True, 'one Releases section')):
            with self.subTest(error=error, live=live), self.assertRaisesRegex(AssertionError, error):
                check_releases(section, DATA, live)

    def test_landing_starts_in_still_mode(self):
        for change, error in (
                (lambda t: t.replace('</head>', '<script>document.body.dataset.x = 1</script></head>', 1),
                 'wait for both external scripts'),
                (lambda t: t.replace('class="spec-play" type="button" hidden', 'class="spec-play" type="button"', 1),
                 'motion controls must wait'),
                (lambda t: t.replace('preload="none"', 'preload="none" autoplay', 1),
                 'recording must be opt-in')):
            with self.subTest(error=error), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                landing = root / 'index.html'
                text = landing.read_text()
                changed = change(text)
                self.assertNotEqual(changed, text)
                landing.write_text(changed)
                with self.assertRaisesRegex(AssertionError, error):
                    check_site(root)

    def test_spec_video_poster_captions_and_link(self):
        def spec(change):
            mark = '<li class="spec-moment">'
            return lambda t: t.split(mark)[0] + mark + change(t.split(mark, 1)[1])
        for change, error in (
                (spec(lambda t: re.sub(r' poster="[^"]*"', '', t, count=1)), 'spec video needs a pinned poster'),
                (spec(lambda t: re.sub(r'<track [^>]*>', '', t, count=1)), 'spec video needs default captions'),
                (lambda t: t.replace('class="spec-link"', 'class="spec-link" hidden', 1), 'plain link to the spec video'),
                (spec(lambda t: t.replace(' muted', '', 1)), 'spec video must start muted inline'),
                (spec(lambda t: t.replace('preload="none"', 'preload="auto"', 1)), 'recording must be opt-in'),
                (spec(lambda t: t.replace(' controls', ' loop controls', 1)), 'recording must be opt-in')):
            with self.subTest(error=error), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                landing = root / 'index.html'
                text = landing.read_text()
                changed = change(text)
                self.assertNotEqual(changed, text)
                landing.write_text(changed)
                with self.assertRaisesRegex(AssertionError, error):
                    check_site(root)

    def test_launch_video_under_the_hero(self):
        post = 'https://x.com/openwiz/status/2124709517665657224'
        figure = re.compile(r'    <figure class="launch">[\s\S]*?</figure>\n')
        for page, old, new, error in (
                ('index.html', 'preload="none" playsinline controls', 'preload="none" playsinline controls autoplay', 'launch recording must be opt-in'),
                ('index.html', 'preload="none" playsinline controls', 'preload="auto" preload="none" playsinline controls', 'duplicate HTML attribute on <video>: preload'),
                ('index.html', '<track kind="captions" src="/art/launch-video.vtt" srclang="en"', '<track kind="captions" src="/art/launch-video.vtt" srclang="fr"', 'its own English captions'),
                ('index.html', 'preload="none" playsinline controls', 'preload="metadata" playsinline controls', 'launch recording must be opt-in'),
                ('index.html', 'preload="none" playsinline controls', 'preload="none" playsinline controls muted', 'plays inline with sound'),
                ('index.html', 'preload="none" playsinline controls', 'preload="none" controls', 'plays inline with sound'),
                ('index.html', 'preload="none" playsinline controls', 'preload="none" playsinline', 'keeps native controls'),
                ('index.html', 'poster="/art/launch-poster.webp"', 'poster="/favicon.ico"', 'pinned poster'),
                ('index.html', '<track kind="captions" src="/art/launch-video.vtt" srclang="en" label="English">', '', 'needs its own English captions'),
                ('index.html', ' aria-describedby="launch-about"', '', 'two-sentence text alternative'),
                ('index.html', 'It then shows how', 'Then it shows. It shows how', 'two-sentence text alternative'),
                ('index.html', 'class="launch-play" type="button" hidden>', 'class="launch-play" type="button">', 'motion controls must wait|hidden until the scripts run'),
                ('index.html', 'Watch OpenWiz in two minutes</button>', 'Watch the launch video</button>', 'one play button'),
                ('index.html', '>See the launch post</a>', '>The launch post</a>', 'See the launch post'),
                ('index.html', post, post.replace('2124709517665657224', '1'), 'unexpected external URL|launch post'),
                ('team/index.html', '</main>', f'<a href="{post}">See the launch post</a></main>', 'the launch post link, the landing launch video'),
                ('index.html', '<figure class="launch">', '<figure class="launch" hidden>', 'the launch video sits in the hero'),
        ):
            with self.subTest(error=error, new=new), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                path = root / page
                text = path.read_text()
                self.assertIn(old, text)
                path.write_text(text.replace(old, new, 1))
                with self.assertRaisesRegex(AssertionError, error):
                    check_site(root)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            landing = root / 'index.html'
            text = landing.read_text()
            moved = figure.search(text)[0]
            text = text.replace(moved, '', 1).replace('  <section class="agent-row', moved.replace('    <figure', '  <figure', 1) + '  <section class="agent-row', 1)
            landing.write_text(text)
            with self.assertRaisesRegex(AssertionError, 'the launch video sits in the hero'):
                check_site(root)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            landing = root / 'index.html'
            text = landing.read_text()
            track = re.search(r'\s*<track kind="captions" src="/art/launch-video.vtt"[^>]*>', text)[0]
            spec_track = re.search(r'<track kind="captions" src="/art/todo-spec.vtt"[^>]*>', text)[0]
            landing.write_text(text.replace(track, '', 1).replace(spec_track, spec_track + track, 1))
            with self.assertRaisesRegex(AssertionError, 'the launch video needs its own English captions'):
                check_site(root)
        with tempfile.TemporaryDirectory() as temp, mock.patch('check.LAUNCH_BUDGET', 1_000_000):
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            with self.assertRaisesRegex(AssertionError, 'over their 1000000 budget'):
                check_site(root)

    def test_transition_duration_respects_reduced_motion(self):
        with self.assertRaisesRegex(AssertionError, 'motion outside'):
            check_motion('.x { transition-duration: .35s } .x:hover { opacity: .5 }')
        check_motion('.x { transition-duration: 0s, 0ms }')

    def test_motion_in_combined_phone_query(self):
        check_motion('@media (max-width: 700px) and (prefers-reduced-motion: no-preference)'
                     '{.x{transition:opacity .35s}}')
        with self.assertRaisesRegex(AssertionError, 'motion outside'):
            check_motion('@media (max-width: 700px), (prefers-reduced-motion: no-preference)'
                         '{.x{transition:opacity .35s}}')

    def test_motion_only_without_reduced_motion(self):
        check_motion('@media (prefers-reduced-motion: no-preference){.a{animation:x 1s}html{scroll-behavior:smooth}'
                     '.b:hover{transition:opacity .2s}}@keyframes x{to{opacity:0}}.c{animation:none !important}')
        for bad in ('.a{animation:x 1s}', 'html{scroll-behavior:smooth}', '.b{transition:transform .2s}',
                    '@media (prefers-reduced-motion:reduce){.a{animation:x 1s}}', '@media (min-width:1px){.a{animation-name:x}}',
                    '@media (prefers-reduced-motion:no-preference){.a{color:red}}.b{animation:y 2s infinite}'):
            with self.subTest(css=bad), self.assertRaises(AssertionError):
                check_motion(bad)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            edit_built(root, 'site.css', lambda t: t + '\n.l-rocket{animation:shake .4s infinite}\n')
            with self.assertRaises(AssertionError):
                check_site(root)

    def test_fingerprints(self):
        css = FINGERPRINTS['site.css']
        for change in ('stale-name', 'tampered', 'unhashed-ref'):
            with self.subTest(change=change), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                if change == 'stale-name':
                    (root / css).rename(root / 'site.0000000000.css')
                elif change == 'tampered':
                    with (root / css).open('a') as f:
                        f.write('\n/* changed */\n')
                else:
                    page = root / 'index.html'
                    page.write_text(page.read_text().replace(f'"/{css}"', '"/site.css"'))
                    (root / 'site.css').write_bytes((root / css).read_bytes())
                with self.assertRaises(AssertionError):
                    check_site(root)

    def test_stylesheet_must_apply(self):
        css = FINGERPRINTS['site.css']
        for old, new in ((f'<link rel="stylesheet" href="/{css}">', f'<link rel="preload" as="style" href="/{css}">'),
                         (f'<link rel="stylesheet" href="/{css}">', f'<a href="/{css}">styles</a>'),
                         (f'<link rel="stylesheet" href="/{css}">', f'<link rel="stylesheet" href="/{css}" disabled>'),
                         (f'<link rel="stylesheet" href="/{css}">', f'<link rel="stylesheet" href="/{css}" media="print">'),
                         (f'<script src="/{FINGERPRINTS["site.js"]}" ', f'<script type="text/plain" src="/{FINGERPRINTS["site.js"]}" '),
                         (f'<script src="/{FINGERPRINTS["site.js"]}" ', f'<script nomodule src="/{FINGERPRINTS["site.js"]}" ')):
            with self.subTest(new=new), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                page = root / 'index.html'
                text = page.read_text()
                self.assertIn(old, text)
                page.write_text(text.replace(old, new))
                with self.assertRaises(AssertionError):
                    check_site(root)

    def test_gsap_loads_after_the_page(self):
        site, gsap = FINGERPRINTS['site.js'], FINGERPRINTS['vendor/gsap-3.15.1.min.js']
        tag = f'<script src="/{site}" data-gsap="/{gsap}" defer></script>'
        for page_name, new in (('index.html', f'<script src="/{gsap}" defer></script>{tag}'),
                               ('team/index.html', f'<script src="/{site}" defer></script>'),
                               ('drivers/index.html', f'<link rel="preload" href="/{gsap}" as="script">{tag}'),
                               ('market/index.html', f'<script src="/{site}" data-gsap="/vendor/gsap-3.15.1.min.js" defer></script>')):
            with self.subTest(page=page_name, new=new), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                page = root / page_name
                text = page.read_text()
                self.assertIn(tag, text)
                page.write_text(text.replace(tag, new))
                with self.assertRaises(AssertionError):
                    check_site(root)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            edit_built(root, 'site.js', lambda js: js.replace("addEventListener('load', loadMotion, { once: true });", 'loadMotion();'))
            with self.assertRaises(AssertionError):
                check_site(root)

    def test_headers_revalidate(self):
        cases = {
            'broken file': lambda text: '/*.css\n  Cache-Control: public, max-age=14400\n',
            'missing immutable detach': lambda text: text.replace('/*.:hash.css\n  ! Cache-Control\n', '/*.:hash.css\n'),
            'missing font detach': lambda text: text.replace('/fonts/*.woff2\n  ! Cache-Control\n', '/fonts/*.woff2\n'),
            'missing mp4 detach': lambda text: text.replace('/*.mp4\n  ! Cache-Control\n', '/*.mp4\n'),
            'overbroad unhashed js': lambda text: text.replace('/*.:hash.js', '/*.js'),
            'overbroad unhashed css': lambda text: text.replace('/*.:hash.css', '/*.css'),
            'html stale-while-revalidate': lambda text: text.replace(
                '  Cache-Control: public, max-age=0, must-revalidate\n',
                '  Cache-Control: public, max-age=0, must-revalidate, stale-while-revalidate=60\n'),
            'double splat pattern': lambda text: text.replace('/*.:hash.css', '/*.*.css'),
        }
        for name, spoil in cases.items():
            with self.subTest(name), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                headers = root / '_headers'
                headers.write_text(spoil(headers.read_text()))
                with self.assertRaises(AssertionError):
                    check_site(root)

    def test_security_headers_and_well_known(self):
        cases = {
            'missing HSTS': lambda root: (root / '_headers').write_text(
                (root / '_headers').read_text().replace('  Strict-Transport-Security: max-age=31536000\n', '')),
            'missing /app/* CSP detach': lambda root: (root / '_headers').write_text(
                (root / '_headers').read_text().replace('  ! Content-Security-Policy\n', '')),
            'missing /app/* Referrer-Policy detach': lambda root: (root / '_headers').write_text(
                (root / '_headers').read_text().replace('  ! Referrer-Policy\n', '')),
            'Turnstile allowed site-wide': lambda root: (root / '_headers').write_text(
                (root / '_headers').read_text().replace("script-src 'self' https://static.cloudflareinsights.com;", "script-src 'self' https://static.cloudflareinsights.com https://challenges.cloudflare.com;", 1)),
            'Turnstile allowed under /app/': lambda root: (root / '_headers').write_text(
                (root / '_headers').read_text().replace("default-src 'none'; script-src 'self';", "default-src 'none'; script-src 'self' https://challenges.cloudflare.com;")),
            'missing /faq/* Turnstile rule': lambda root: (root / '_headers').write_text(
                re.sub(r'^/faq/\*\n(  .*\n)*', '', (root / '_headers').read_text(), flags=re.M)),
            'Turnstile frame-src wider than its origin': lambda root: (root / '_headers').write_text(
                (root / '_headers').read_text().replace('frame-src https://challenges.cloudflare.com;', 'frame-src https:;')),
            'Ask a Wiz CSP without analytics': lambda root: (root / '_headers').write_text(
                (root / '_headers').read_text().replace(" https://cloudflareinsights.com; frame-src https://challenges.cloudflare.com", "; frame-src https://challenges.cloudflare.com")),
            'missing security.txt Expires': lambda root: (root / '.well-known/security.txt').write_text(
                re.sub(r'^Expires:.*\n', '', (root / '.well-known/security.txt').read_text(), flags=re.M)),
            'missing robots.txt Disallow': lambda root: (root / 'robots.txt').write_text('User-agent: *\nAllow: /\n'),
            'inline style on market': lambda root: (root / 'market/index.html').write_text(
                (root / 'market/index.html').read_text().replace('</head>', '<style>.x{color:red}</style></head>')),
        }
        for name, spoil in cases.items():
            with self.subTest(name), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                spoil(root)
                with self.assertRaises(AssertionError):
                    check_site(root)

    def test_font_subset_and_fingerprinting(self):
        def rewrite_tokens(root, transform):
            old = FINGERPRINTS['tokens.css']
            text = transform((root / old).read_text())
            data = text.encode('utf-8')
            new = fingerprint('tokens.css', data)
            (root / old).unlink()
            (root / new).write_bytes(data)
            for page in root.rglob('*.html'):
                page.write_text(page.read_text().replace(f'/{old}', f'/{new}'))

        cases = {
            'char outside subset in page': (
                lambda root: (root / 'faq/index.html').write_text(
                    (root / 'faq/index.html').read_text().replace('</main>', '<p>\u03a9</p></main>')),
                'character outside font subset',
            ),
            'font-display switched to swap': (
                lambda root: rewrite_tokens(root, lambda t: t.replace('font-display: optional;', 'font-display: swap;', 1)),
                'font-display: optional',
            ),
            'missing unicode-range': (
                lambda root: rewrite_tokens(root, lambda t: re.sub(r'\s*unicode-range:[^;]+;', '', t, count=1)),
                'unicode-range',
            ),
            'missing font cache header': (
                lambda root: (root / '_headers').write_text(
                    (root / '_headers').read_text().replace('/fonts/*.woff2\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n', '')),
                'Cache-Control mismatch for /fonts/',
            ),
            'unfingerprinted font preload': (
                lambda root: (root / 'index.html').write_text(
                    (root / 'index.html').read_text().replace(f'/{FINGERPRINTS["fonts/Geist-var.woff2"]}', '/fonts/Geist-var.woff2', 1)),
                'unfingerprinted',
            ),
        }
        for name, (spoil, pattern) in cases.items():
            with self.subTest(name), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                spoil(root)
                with self.assertRaisesRegex(AssertionError, pattern):
                    check_site(root)

    def test_security_txt_expiry(self):
        base = (
            'Contact: https://github.com/openwizdev/OpenWiz/security/advisories/new\n'
            'Preferred-Languages: en\n'
            'Canonical: https://openwiz.dev/.well-known/security.txt\n'
            'Policy: https://github.com/openwizdev/OpenWiz/security/policy\n'
        )
        today = datetime(2027, 1, 1, 0, 0, 0, tzinfo=timezone.utc)
        check_security_txt(base + 'Expires: 2028-01-01T00:00:00Z\n', now=today)
        check_security_txt(base + 'Expires: 2027-03-02T00:00:00Z\n', now=today)
        check_security_txt(base + 'Expires: 2028-01-01T05:00:00+05:00\n', now=today)
        bad_cases = (
            ('59 days out', base + 'Expires: 2027-03-01T00:00:00Z\n', 'within 60 days; move it about a year out'),
            ('past', base + 'Expires: 2026-12-31T23:59:59Z\n', 'in the past; move it about a year out'),
            ('missing', base, 'missing Expires'),
            ('duplicate', base + 'Expires: 2028-01-01T00:00:00Z\nExpires: 2029-01-01T00:00:00Z\n', 'duplicate Expires'),
            ('garbage', base + 'Expires: not-a-date\n', 'unparsable RFC 3339 Expires'),
            ('invalid calendar date', base + 'Expires: 2028-02-30T00:00:00Z\n', 'unparsable RFC 3339 Expires'),
            ('naive timestamp', base + 'Expires: 2028-01-01T00:00:00\n', 'unparsable RFC 3339 Expires'),
        )
        for name, text, error in bad_cases:
            with self.subTest(name), self.assertRaisesRegex(AssertionError, error):
                check_security_txt(text, now=today)
        with self.assertRaisesRegex(AssertionError, 'in the past'):
            check_site(ROOT / 'dist', now=datetime(2099, 1, 1, 0, 0, 0, tzinfo=timezone.utc))

    def test_install_wording_only_in_the_install_box(self):
        for extra in ('<a href="/">Copy · coming soon</a>', '<p>Install now</p>', '<p>Inst&#97;ll today</p>',
                      '<p>in<b>stall</b> now</p>', '<p>Ins<span>t</span>all</p>', '<img alt="Install now" src="/favicon.svg">'):
            with self.subTest(extra=extra), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                page = root / 'index.html'
                page.write_text(page.read_text().replace('</main>', extra + '</main>', 1))
                with self.assertRaises(AssertionError):
                    check_site(root)

    def test_install_line_and_its_switch(self):
        line = '<code class="install-line">Install OpenWiz</code>'
        hint = '<p class="install-hint">Paste this into your AI helper</p>'
        text = (ROOT / 'dist/index.html').read_text()
        shipped = re.findall(r'data-install="([^"]*)"', text)
        labels = {'coming-soon': 'Copy · coming soon', 'live': 'Copy'}
        button = f'<button class="btn install" type="button" disabled data-count="install-copy">{labels[shipped[0]]}</button>'
        self.assertEqual(len(shipped), 1, 'one install switch')
        self.assertIn(shipped[0], INSTALL_SWITCH)
        for part in (line, hint, button):
            self.assertEqual(text.count(part), 1, part)
        for state in INSTALL_SWITCH:
            switch = f'data-install="{state}"'
            variant = text.replace(f'data-install="{shipped[0]}"', switch).replace(button, button.replace(f'>{labels[shipped[0]]}<', f'>{labels[state]}<'))
            button_here = button.replace(f'>{labels[shipped[0]]}<', f'>{labels[state]}<')
            changelog = with_switch(state)
            with self.subTest(state=state), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                (root / 'index.html').write_text(variant)
                (root / 'changelog/index.html').write_text(changelog)
                check_site(root)
            breaks = [
                (line, line.replace('Install OpenWiz', 'Install OpenWiz from github.com/openwizdev/OpenWiz')),
                (line, line.replace('OpenWiz</code>', 'openwiz</code>')),
                (line, line.replace('</code>', '.</code>')),
                (line, line.replace('Install OpenWiz', 'Install  OpenWiz')),
                (line, line.replace('OpenWiz', 'Open<b>Wiz</b>')),
                (line, ''),
                (line, line + line),
                (hint, ''),
                (hint, hint.replace('your AI helper', 'your terminal')),
                (switch, ''),
                (switch, 'data-install="on"'),
                (button_here, button_here.replace(' disabled', '')),
                (button_here, button_here.replace(' disabled', ' aria-disabled="true"')),
                (button_here, button_here.replace(' disabled', ' title=" disabled "')),
                (button_here, button_here.replace(' disabled', ' disabled onclick="copy()"')),
                (button_here, button_here.replace(' disabled', ' disabled onclick ="copy()"')),
                (button_here, button_here.replace(f'>{labels[state]}<', f'>{labels["live" if state == "coming-soon" else "coming-soon"]}<')),
                (button_here, button_here + button_here),
            ]
            for good, bad in breaks:
                with self.subTest(state=state, bad=bad), tempfile.TemporaryDirectory() as temp:
                    root = Path(temp) / 'dist'
                    shutil.copytree(ROOT / 'dist', root)
                    (root / 'index.html').write_text(variant.replace(good, bad, 1))
                    (root / 'changelog/index.html').write_text(changelog)
                    with self.assertRaises(AssertionError):
                        check_site(root)

    def test_install_note_under_the_box(self):
        note = INSTALL_NOTE_HTML
        link = '<a href="https://cloudroom.dev" rel="noreferrer">CloudRoom</a>'
        text = (ROOT / 'dist/index.html').read_text()
        self.assertEqual(text.count(note), 1, note)
        check_site(ROOT / 'dist')
        breaks = [
            ('index.html', note, ''),
            ('index.html', note, note + note),
            ('index.html', note, note.replace('x86_64 or ARM64 (aarch64)', 'x86_64')),
            ('index.html', note, note.replace('macOS on Apple silicon or Intel', 'macOS')),
            ('index.html', note, note.replace('No CloudRoom needed: ', '')),
            ('index.html', note, note.replace(f'/blob/v{VERSION}/', '/blob/v0.1.0/')),
            ('index.html', note, note.replace(link, 'CloudRoom')),
            ('index.html', note, note.replace('https://cloudroom.dev', 'https://cloudroom.dev/x')),
            ('index.html', note, note.replace(' rel="noreferrer"', '')),
            ('index.html', note, ''),
            ('index.html', '</main>', f'<p>{link}</p></main>'),
            ('drivers/index.html', '</main>', f'<p>{link}</p></main>'),
            ('index.html', INSTALL_PREREQS_HTML, ''),
            ('index.html', INSTALL_PREREQS_HTML, INSTALL_PREREQS_HTML.replace('Python 3.9 or later', 'Python')),
        ]
        for i, (page, good, bad) in enumerate(breaks):
            with self.subTest(page=page, bad=bad), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                changed = (root / page).read_text().replace(good, bad, 1)
                if i == 7:
                    changed = changed.replace('</main>', note + '</main>', 1)
                (root / page).write_text(changed)
                with self.assertRaises(AssertionError):
                    check_site(root)

    def test_install_version_label_is_the_only_version_on_the_landing(self):
        label = f'<p class="install-version">OpenWiz <small>{VERSION}</small></p>'
        text = (ROOT / 'dist/index.html').read_text()
        self.assertEqual(text.count(label), 1, label)
        shipped = re.findall(r'data-install="[^"]*"', text)
        self.assertEqual(len(shipped), 1, 'one install switch')
        hint = '<p class="install-hint">'
        breaks = [
            (label, label.replace(VERSION, '0.1.2')),
            (label, label.replace('OpenWiz', 'OpenWiz 0.02')),
            (label, label.replace('OpenWiz', 'OpenWiz 0.01')),
            (label, ''),
            (label, label + label),
            (hint, f'<p>{VERSION}</p>' + hint),
            ('</main>', f'<p>Now {VERSION}</p></main>'),
            ('</main>', f'<p>OpenWiz <small>{VERSION}</small></p></main>'),
        ]
        moved = lambda variant, trace: variant.replace(label, trace, 1).replace('</main>', label + '</main>', 1)
        relocations = [f'<!-- OpenWiz <small>{VERSION}</small>. -->', f'<!-- {label} -->', '']
        for state in INSTALL_SWITCH:
            variant = re.sub(r'(data-count="install-copy">)[^<]*<', lambda m: m[1] + ('Copy' if state == 'live' else 'Copy · coming soon') + '<', text.replace(shipped[0], f'data-install="{state}"'), count=1)
            changelog = with_switch(state)
            with self.subTest(state=state), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                (root / 'index.html').write_text(variant)
                (root / 'changelog/index.html').write_text(changelog)
                check_site(root)
            for good, bad in breaks:
                with self.subTest(state=state, bad=bad), tempfile.TemporaryDirectory() as temp:
                    root = Path(temp) / 'dist'
                    shutil.copytree(ROOT / 'dist', root)
                    (root / 'index.html').write_text(variant.replace(good, bad, 1))
                    (root / 'changelog/index.html').write_text(changelog)
                    with self.assertRaises(AssertionError):
                        check_site(root)
            for trace in relocations:
                with self.subTest(state=state, moved=trace), tempfile.TemporaryDirectory() as temp:
                    root = Path(temp) / 'dist'
                    shutil.copytree(ROOT / 'dist', root)
                    (root / 'index.html').write_text(moved(variant, trace))
                    (root / 'changelog/index.html').write_text(changelog)
                    with self.assertRaises(AssertionError):
                        check_site(root)

    def test_app_page_policy_and_calm(self):
        cases = {
            'no CSP for /app/*': lambda root: (root / '_headers').write_text(
                (root / '_headers').read_text().replace("connect-src 'self' https://api.github.com", "connect-src *")),
            'an inline script': lambda root: (root / 'app/index.html').write_text(
                (root / 'app/index.html').read_text().replace('</body>', '<script>1</script></body>')),
            'a missing script': lambda root: (root / 'app/index.html').write_text(
                re.sub(r'<script src="/app/ui\.[0-9a-f]+\.js" defer></script>', '', (root / 'app/index.html').read_text())),
            'a transition': lambda root: edit_built(root, 'app/ember.css', lambda t: t + '\na { transition: color 1s }\n'),
        }
        for name, spoil in cases.items():
            with self.subTest(name), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                check_site(root)
                spoil(root)
                with self.assertRaises(AssertionError):
                    check_site(root)

    def broken(self, name, old, new, error, css=None):
        with self.subTest(name=name, old=old[:60], error=error), tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            if css:
                edit_built(root, 'site.css', lambda t: t + css)
            else:
                page = root / name
                text = page.read_text()
                self.assertIn(old, text)
                page.write_text(text.replace(old, new, 1))
            with self.assertRaisesRegex(AssertionError, error):
                check_site(root)

    def test_team_page_and_buy_button(self):
        def planted(page, change):
            temp = tempfile.TemporaryDirectory()
            root = Path(temp.name) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            path = root / page
            path.write_text(change(path.read_text()))
            return temp, root
        book = re.compile(r'data-book href="[^"]*"')
        T = 'team/index.html'
        refused = {
            'buy button': ('changelog/index.html', lambda t: t.replace(CTA, '', 1)),
            'buy button to /team/': ('team/index.html', lambda t: t.replace('<a class="nav-team" href="/team/">', '<a class="nav-team" href="/">', 1)),
            'two booking links': ('team/index.html', lambda t: t.replace('</main>', '<a data-book href="https://cal.com/x">Book</a></main>', 1)),
            'one booking value': ('team/index.html', lambda t: book.sub('data-book href="https://cal.com/x"', t, count=1)),
            'outside the team page': ('index.html', lambda t: t.replace('</main>', '<a data-book href="https://cal.com/x">Book</a></main>', 1)),
            'must be https': ('team/index.html', lambda t: book.sub('data-book href="http://cal.com/x"', t)),
            'must be https ': ('team/index.html', lambda t: book.sub('data-book href="mailto:someone"', t)),
            'outside the team page: the app': ('app/index.html', lambda t: t.replace('</body>', '<a data-book href="https://cal.com/x">Book</a></body>', 1)),
            'unexpected external URL': ('team/index.html', lambda t: t.replace('</main>', '<img src="https://cal.com/openwiz-jake/setup" alt=""></main>', 1)),
            'two booking links ': ('team/index.html', lambda t: t.replace('</main>', '<a data-book href="https://cal.com/openwiz-jake/setup">Again</a></main>', 1)),
            'two booking links  ': ('team/index.html', lambda t: re.sub(r'<a class="team-book" data-book[^>]*>Book a call</a>\n</section>', '</section>', t)),
            'two booking links   ': ('team/index.html', lambda t: re.sub(r'<a class="team-book" id="book" data-book[^>]*>Book a call</a>', '<span id="book"></span>', t)),
            'shows no price': (T, lambda t: t.replace('30 minutes.', '30 minutes, $99 per month.', 1)),
            'shows no price ': (T, lambda t: t.replace('30 minutes.', '30 minutes. See pricing.', 1)),
            'team page copy': (T, lambda t: t.replace('>Book a call</a>', '>Talk</a>')),
            'team page copy ': (T, lambda t: t.replace('>Book a call</a>', '>Talk</a>', 1)),
            'missing fragment: /team/#book': (T, lambda t: t.replace('<a class="team-book" id="book" data-book', '<a class="team-book" data-book', 1)),
            'the team page description': (T, lambda t: t.replace('run a fleet on your own repository.', 'see the app.', 3)),
            'the team page headline': (T, lambda t: t.replace('Leave the call with a reviewed pull request.', 'Leave the call with a shipped pull request.', 1)),
            'the hero, in order': (T, lambda t: t.replace('For teams who use Claude Code or Codex', 'For solo builders and small teams', 1)),
            'the hero, in order ': (T, lambda t: t.replace('Merging stays your call.', 'Your first fleet merges it.', 1)),
            'the hero, in order  ': (T, lambda t: re.sub(r'(<a class="team-book" id="book"[^>]*>Book a call</a>)\s*(<p class="team-needs">[^<]*</p>)', r'\2\1', t)),
            'the hero, in order   ': (T, lambda t: t.replace('with working CI and', 'and', 1)),
            'no embed, form or script': (T, lambda t: t.replace('</main>', '<iframe src="/drivers/" title="x"></iframe></main>', 1)),
            'no embed, form or script ': (T, lambda t: t.replace('</main>', '<form></form></main>', 1)),
            'folds nothing away': (T, lambda t: t.replace('<ul class="team-facts">', '<details><summary>Facts</summary><ul class="team-facts">', 1).replace('</ul>', '</ul></details>', 1)),
            'one video': (T, lambda t: t.replace('</main>', '<video src="/art/todo-spec.mp4" preload="none"></video></main>', 1)),
            'the launch film sits in the hero': (T, lambda t: re.sub(r'(<div class="team-copy">[\s\S]*?</div>\n)(  <figure class="launch team-film">[\s\S]*?</figure>\n)', r'\2\1', t, count=1)),
            'over its pinned poster': (T, lambda t: t.replace('poster="/art/launch-poster.webp"', 'poster="/favicon.ico"', 1)),
            'never autoplays': (T, lambda t: t.replace('preload="none" playsinline', 'preload="none" autoplay playsinline', 1)),
            'never autoplays ': (T, lambda t: t.replace('preload="none" playsinline', 'preload="auto" playsinline', 1)),
            'never autoplays  ': (T, lambda t: t.replace('preload="none" playsinline', 'preload="none" muted playsinline', 1)),
            'never autoplays   ': (T, lambda t: t.replace('playsinline controls', 'playsinline', 1)),
            'its accessible name': (T, lambda t: t.replace(' aria-label="OpenWiz in two minutes"', '', 1)),
            'text alternative': (T, lambda t: t.replace(' aria-describedby="launch-about"', '', 1)),
            'its English captions': (T, lambda t: t.replace('<track kind="captions" src="/art/launch-video.vtt" srclang="en" label="English">', '', 1)),
            'its one play button|hides none of its copy': (T, lambda t: t.replace('class="launch-play" type="button" hidden>', 'class="launch-play" type="button">', 1)),
            'its one play button ': (T, lambda t: t.replace('Watch OpenWiz in two minutes</button>', 'Play</button>', 1)),
            'the team page sections  ': (T, lambda t: t.replace('>On the call</h2>', '>The call</h2>', 1)),
            'its three steps': (T, lambda t: re.sub(r'    <li><h3>Ship</h3>[^\n]*</li>\n', '', t, count=1)),
            'its three steps ': (T, lambda t: t.replace('<h3>Decide</h3>', '<h3>Choose</h3>', 1)),
            'its three steps  ': (T, lambda t: t.replace('a second agent reviews it, and the pull request opens on your repository', 'and it merges', 1)),
            'its three steps   ': (T, lambda t: re.sub(r'(    <li><h3>Connect</h3>[^\n]*\n)(    <li><h3>Decide</h3>[^\n]*\n)', r'\2\1', t, count=1)),
            'its four true lines': (T, lambda t: t.replace('<li>One person built it, with fleets of agents.</li>', '', 1)),
            'its four true lines ': (T, lambda t: t.replace('open source, Apache-2.0.', 'open source, Apache-2.0, for everyone.', 1)),
            'restates no count': (T, lambda t: t.replace('<a href="/drivers/" data-count="drivers">the Drivers page</a>', '<a href="/changelog/">the Drivers page</a>', 1)),
            'closes on its second Book a call': (T, lambda t: t.replace('<h2 id="team-call">', '<p>Soon.</p><h2 id="team-call">', 1).replace('Book a call</a>\n</section>', 'Book a call</a>\n<p>x</p></section>', 1)),
            'nothing else': (T, lambda t: t.replace('<section class="team-part team-close', '<p><a href="/faq/">FAQ</a></p>\n<section class="team-part team-close', 1)),
            'never uses: guarantee': (T, lambda t: t.replace('Merging stays your call.</p>', 'Merging stays your call.</p><p>We guarantee it.</p>', 1)),
            'never uses: customers': (T, lambda t: t.replace('<h2 id="team-call">One small change. One call.', '<h2 id="team-call">Our customers ship.', 1)),
            'never uses: Cloudroom': (T, lambda t: t.replace('runs no server of ours.', 'runs no server of ours, and Cloudroom is optional.', 1)),
            'never uses: Three drivers': (T, lambda t: t.replace('Which drivers passed', 'Three drivers passed', 1)),
            'never uses: 5 of 5': (T, lambda t: t.replace('their live check:', 'their live check, 5 of 5:', 1)),
            'the team page sections': (T, lambda t: t.replace('One small change. One call.</h2>', 'Questions</h2>', 1)),
            'the team page sections ': (T, lambda t: t.replace('<section class="team-part team-close', '<section class="team-part wrap"><h2>Proof</h2></section>\n<section class="team-part team-close', 1)),
            'hides none of its copy': (T, lambda t: t.replace('<ul class="team-facts">', '<ul class="team-facts" hidden>', 1)),
            'curly apostrophes': (T, lambda t: t.replace('Merging stays your call.', "Merging's your call.", 1)),
            'curly apostrophes ': (T, lambda t: t.replace('aria-label="OpenWiz in two minutes"', 'aria-label="OpenWiz\'s two minutes"', 1)),
            'one X link per page': (T, lambda t: t.replace('</main>', '<p><a href="https://x.com/openwiz">X</a></p></main>', 1)),
            'the one site footer|one X link per page': ('drivers/index.html', lambda t: t.replace(FOOTER, '', 1)),
            'the one site footer|one X link per page ': ('changelog/index.html', lambda t: t.replace('</main>', '</main>' + FOOTER, 1)),
            'the one site footer  ': ('index.html', lambda t: t.replace('X @openwiz', 'X', 1)),
        }
        for message, (page, change) in refused.items():
            temp, root = planted(page, change)
            with temp, self.subTest(message=message), self.assertRaisesRegex(AssertionError, message.strip()):
                check_site(root)
        temp, root = planted('team/index.html', lambda t: book.sub('data-book href="https://cal.com/someone/intro"', t))
        with temp:
            check_site(root)

    def test_footer_source(self):
        import check
        for message, change in {
            'the footer links': lambda f: f.replace('<li><a href="/app/">The app</a></li>', '', 1),
            'the footer links ': lambda f: f.replace('href="https://x.com/openwiz"', 'href="https://x.com/someone"', 1),
            'link groups': lambda f: f.replace('<h2>Company</h2>', '<h2>More</h2>', 1),
            'Owned by no one': lambda f: f.replace('Owned by no one.', '', 1),
            'one visit and click notice': lambda f: f.replace(check.COUNT_NOTICE, '', 1),
            'wordmark': lambda f: f.replace('<p class="footer-wordmark">OpenWiz</p>', '', 1),
            'twelve Wizes': lambda f: f.replace('<span class="family-wiz">', '<span>', 1),
        }.items():
            broken = change(FOOTER)
            html = '<html><body><template data-slot="footer"></template>\n</body></html>'.replace('<template data-slot="footer"></template>\n', broken)
            with self.subTest(message=message), mock.patch.object(check, 'FOOTER', broken), self.assertRaisesRegex(AssertionError, message.strip()):
                check.check_footer({'index.html': html})
        for url in ('https://x.com/someone', 'https://x.com/openwiz'):
            with self.subTest(url=url), self.assertRaisesRegex(AssertionError, 'unexpected external URL'):
                check_ref(ROOT, ROOT / 'site.css', url, {})
        for message, (page, old, new) in {
            'unexpected external URL': ('team/index.html', '</main>', '<img src="https://x.com/openwiz" alt=""></main>'),
            'unexpected external URL ': ('index.html', '</head>', '<link rel="preload" href="https://x.com/openwiz" as="image"></head>'),
            'one X link per page': ('changelog/index.html', '</main>', '<a href="https://x.com/openwiz">X</a></main>'),
            'one X link per page, the footer\'s: team': ('team/index.html', '</main>', '<a href="https://x.com/openwiz">X</a></main>'),
            'one X link per page ': ('drivers/index.html', '<a href="https://x.com/openwiz" data-count="x">X @openwiz</a>', '<a href="/">X @openwiz</a>'),
            'one X link per page, the footer\'s: the app': ('app/index.html', '</body>', '<a href="https://x.com/openwiz">X</a></body>'),
        }.items():
            with tempfile.TemporaryDirectory() as temp, self.subTest(message=message):
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                path = root / page
                text = path.read_text()
                assert old in text, old
                path.write_text(text.replace(old, new, 1))
                with self.assertRaisesRegex(AssertionError, message.strip()):
                    check_site(root)

    def test_market_index_must_match_the_snapshot_even_after_a_partial_copy(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            served = root / 'market/registry.json'
            served.write_bytes((ROOT / 'market/registry.json').read_bytes()[:-1])
            with self.assertRaisesRegex(AssertionError, 'export differs: market/registry.json'):
                check_site(root)
            served.unlink()
            with self.assertRaisesRegex(AssertionError, 'missing market/registry.json'):
                check_site(root)

    def test_market_links_only_the_registry_and_wizmarket(self):
        registry = ROOT / 'tests/market-fixtures/check-index.json'
        site = tempfile.TemporaryDirectory()
        self.addCleanup(site.cleanup)
        checkout = Path(site.name) / 'site'
        shutil.copytree(ROOT, checkout, ignore=shutil.ignore_patterns('.git', 'dist', 'node_modules'))
        (checkout / 'node_modules').symlink_to(ROOT / 'node_modules')
        shutil.copyfile(registry, checkout / 'market/registry.json')
        subprocess.run(['node', 'build.mjs'], cwd=checkout, check=True, capture_output=True)
        shutil.copyfile(ROOT / 'dist/deploy-commit.txt', checkout / 'dist/deploy-commit.txt')
        listed = json.loads(registry.read_text())['listings'][0]['links'][0]['url']
        prose = json.loads(registry.read_text())['listings'][0]['summary']
        cloudroom = 'https://cloudroom.dev'
        for place, html, error in (
                ('generated', f'<a href="{escape(listed)}">x</a>', None),
                ('generated', f'<a href="{cloudroom}">x</a>', None),
                ('generated', f'<a href="{cloudroom}?ref=other">x</a>', 'unexpected external URL'),
                ('generated', '<a href="https://github.com/openwizdev/WizMarket/tree/main/listings">x</a>', None),
                ('fixed', '<a href="https://github.com/openwizdev/WizMarket/blob/main/contracts/listing.v1.md">x</a>', None),
                ('generated', f'<img src="{escape(listed)}" alt="x">', 'unexpected external URL'),
                ('generated', f'<link rel="prefetch" href="{escape(listed)}">', 'unexpected external URL'),
                ('generated', f'<img srcset="{escape(listed)} 1x" alt="x">', 'unexpected external URL'),
                ('generated', f'<picture><source srcset="{escape(listed)}"></picture>', 'unexpected external URL'),
                ('generated', f'<link rel="preload" as="image" imagesrcset="{escape(listed)} 1x">', 'unexpected external URL'),
                ('generated', f'<p style="background:url({escape(listed)})">x</p>', 'unexpected markup in the generated Market section'),
                ('generated', f'<a href="{escape(listed)}" ping="{escape(listed)}">x</a>', 'unexpected markup in the generated Market section'),
                ('generated', f'<svg><image xlink:href="{escape(listed)}"></image></svg>', 'unexpected markup in the generated Market section'),
                ('generated', f'<a href="{escape(listed)}" rel="noreferrer prefetch">x</a>', 'unexpected markup in the generated Market section'),
                ('fixed', '<img srcset="/favicon.svg 1x" alt="x" width="32" height="32" loading="lazy">', None),
                ('generated', f'<a href="{prose}">x</a>', 'unexpected external URL'),
                ('generated', '<a href="https://x.com/openwiz">x</a>', 'unexpected external URL'),
                ('generated', '<a href="https://tracker.example.com/example-owner/example-tool/-/issues/1">x</a>', 'unexpected external URL'),
                ('generated', '<a href="https://github.com/openwizdev/WizMarket/pulls?q=is%3Aopen">x</a>', 'unexpected external URL parts'),
                ('generated', '<a href="https://github.com/openwizdev/WizMarketing">x</a>', 'unexpected repository link'),
                ('generated', '<a href="https://github.com/openwizdev/WizMarket/../WizSite">x</a>', 'unexpected repository link'),
                ('generated', '<a href="https://github.com/openwizdev/WizMarket/%2e%2e/WizSite">x</a>', 'unexpected repository link'),
                ('generated', '<a href="https://github.com/openwizdev/WizMarket/.&#9;./WizSite">x</a>', 'unexpected repository link'),
                ('fixed', f'<a href="{escape(listed)}">x</a>', 'unexpected external URL'),
                ('fixed', f'<a href="{cloudroom}">x</a>', "CloudRoom link, the landing install box's only"),
                ('drivers', f'<a href="{escape(listed)}">x</a>', 'unexpected external URL'),
                ('drivers', '<a href="https://github.com/openwizdev/WizMarket">x</a>', 'unexpected repository link')):
            with self.subTest(place=place, html=html), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(checkout / 'dist', root)
                path = root / ('drivers/index.html' if place == 'drivers' else 'market/index.html')
                mark = '<!-- market:end -->' if place == 'generated' else '</main>'
                path.write_text(path.read_text().replace(mark, html + mark, 1))
                if error is None:
                    check_site(root, registry)
                else:
                    with self.assertRaisesRegex(AssertionError, re.escape(error)):
                        check_site(root, registry)

    def test_report_a_problem_link(self):
        form = '<a href="https://github.com/openwizdev/openwiz/issues/new?template=feedback.yml" rel="noreferrer" data-count="github">Report a problem</a>'
        for page, count in {'index.html': 1, 'drivers/index.html': 1, 'team/index.html': 1, 'faq/index.html': 1, 'changelog/index.html': 1, 'app/index.html': 0}.items():
            with self.subTest(page=page):
                self.assertEqual((ROOT / 'dist' / page).read_text().count(form), count)
        href = 'https://github.com/openwizdev/openwiz/issues/new?template=feedback.yml'
        for message, (page, old, new) in {
            'Report a problem link': ('changelog/index.html', form, 'Report a problem'),
            'Report a problem link ': ('team/index.html', form, '<a href="/">Report a problem</a>'),
            'Report a problem link  ': ('drivers/index.html', '</main>', form + '</main>'),
            'Report a problem link, the footer\'s: the app': ('app/index.html', '</body>', form + '</body>'),
            'Report a problem link needs rel="noreferrer"': ('index.html', ' rel="noreferrer" data-count="github">Report', '>Report'),
            'Report a problem link needs rel="noreferrer" ': ('changelog/index.html', ' rel="noreferrer" data-count="github">Report', ' rel="noopener">Report'),
            'Report a problem link needs rel="noreferrer"  ': ('team/index.html', ' rel="noreferrer" data-count="github">Report', ' rel="noreferrer" referrerpolicy="unsafe-url">Report'),
            'unexpected external URL parts': ('index.html', href, href + '&amp;body=x'),
            'unexpected external URL parts ': ('changelog/index.html', href, href.replace('feedback.yml', 'bug.yml')),
            'unexpected repository link|unexpected external URL parts': ('index.html', href, href.replace('/openwiz/', '/WizSkills/')),
            'unexpected external URL parts  ': ('team/index.html', href, href.replace('/openwiz/', '/OpenWiz/')),
            'unexpected external URL parts   ': ('drivers/index.html', href, href.replace('?template=', '?labels=x&amp;template=')),
        }.items():
            with tempfile.TemporaryDirectory() as temp, self.subTest(message=message):
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                path = root / page
                text = path.read_text()
                self.assertIn(old, text)
                path.write_text(text.replace(old, new, 1))
                with self.assertRaisesRegex(AssertionError, message.strip()):
                    check_site(root)

    def test_faq(self):
        import check
        def planted(page, change):
            temp = tempfile.TemporaryDirectory()
            root = Path(temp.name) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            path = root / page
            path.write_text(change(path.read_text()))
            return temp, root
        for message, (page, change) in {
            'the index.html page needs the one Questions': ('index.html', lambda t: t.replace(FAQ, '', 1)),
            'the faq/index.html page needs the one Questions': ('faq/index.html', lambda t: t.replace('>What is a kernel?<', '>What is a core?<', 1)),
            'the team/index.html page shows no Questions|never uses: (?:CloudRoom|install)|the team page shows no price': ('team/index.html', lambda t: t.replace('</main>', FAQ + '</main>', 1)),
            'needs faq.js': ('faq/index.html', lambda t: re.sub(r'<script src="/faq\.[0-9a-f]+\.js" defer></script>', '', t)),
        }.items():
            temp, root = planted(page, change)
            with temp, self.subTest(message=message), self.assertRaisesRegex(AssertionError, message):
                check_site(root)
        names = {'faq.js': 'faq.0123456789.js'}
        for message, change in {
            'the Questions rows': lambda f: f.replace('What is a kernel?', 'What is a core?', 1),
            'the Questions rows ': lambda f: re.sub(r'\s*<div class="faq-row">[\s\S]*?</div></div>\n    </div>', '', f, count=1),
            'a button that names its answer': lambda f: f.replace('type="button" ', '', 1),
            'open and disabled until faq.js runs': lambda f: f.replace(' disabled id=', ' id=', 1),
            'open and disabled until faq.js runs ': lambda f: f.replace('aria-expanded="true"', 'aria-expanded="false"', 1),
            'a button that names its answer ': lambda f: f.replace('aria-controls="faq-a2"', 'aria-controls="faq-a1"', 1),
            'links off the site': lambda f: f.replace('href="/team/#book"', 'href="https://example.com/"', 1),
            'answer to What do I need before installing': lambda f: f.replace('Python 3.9 or later', 'Python', 1),
            'answer to Where do my agents run': lambda f: f.replace(FAQ_WHERE, 'Wherever you choose: your own computer or a VPS, Cloudroom, or boat.dev. Each has a driver that passed the same five-check test.', 1),
            'answer to Where do my agents run ': lambda f: f.replace(' In OpenWiz 0.1.0, you started builders by hand on this computer or boat.dev, and the automatic fleet ran in CloudRoom.', '', 1),
            'answer to Where do my agents run  ': lambda f: f.replace(FAQ_WHERE, 'Anywhere.', 1).replace('OpenWiz is free and open source', FAQ_WHERE + ' OpenWiz is free and open source', 1),
            'answer to Where do my agents run   ': lambda f: f.replace(FAQ_WHERE, "Builders run where you choose: this computer, with the Claude Code or Codex "
                "you're signed in to, boat.dev, or CloudRoom. Each is a driver that passed the same five-check test. Since OpenWiz 0.1.1, your first fleet's "
                'builders and reviewers on this computer start with your own login, and a scheduled job you approve once wakes your fleet every 10 minutes. '
                'In OpenWiz 0.1.0, you started builders by hand on this computer or boat.dev, and the automatic fleet ran in CloudRoom.', 1),
            'team answer': lambda f: f.replace('Your first fleet ships on it.', 'Your first fleet runs in a day.', 1),
            'the same visit and click notice': lambda f: f.replace(check.COUNT_NOTICE, 'Visits are counted.', 1),
            'heading and its line': lambda f: f.replace('The short ones are here.', 'More.', 1),
            'no form or input': lambda f: f.replace('<p>The open source', '<input><p>The open source', 1),
        }.items():
            broken = change(FAQ)
            top = re.sub(r'<(/?)h3\b', r'<\1h2', re.sub(r'<(/?)h2\b', r'<\1h1', broken))
            htmls = {'index.html': '</section>\n' + broken + check.ABOUT_LINK + '</main>', check.FAQ_PAGE: top + check.ABOUT_LINK + '</main>'}
            pages = {name: mock.Mock(scripts=['/faq.0123456789.js']) for name in htmls}
            with self.subTest(message=message), mock.patch.multiple(check, FAQ=broken, FAQ_TOP=top,
                    FAQ_ON={'index.html': broken, check.FAQ_PAGE: top}), \
                    self.assertRaisesRegex(AssertionError, message.strip()):
                check.check_faq(htmls, pages, names)
        htmls = {'index.html': '</section>\n' + FAQ + check.ABOUT_LINK + '</main>', check.FAQ_PAGE: check.FAQ_TOP + check.ABOUT_LINK + '</main>', check.TEAM_PAGE: '<main></main>',
                 'drivers/index.html': '<main>' + FAQ + '</main>'}
        pages = {name: mock.Mock(scripts=[] if name == check.TEAM_PAGE else ['/faq.0123456789.js']) for name in htmls}
        with self.assertRaisesRegex(AssertionError, 'the drivers/index.html page shows no Questions'):
            check.check_faq(htmls, pages, names)
        del htmls['drivers/index.html']
        check.check_faq(htmls, pages, names)

    def test_drivers_data(self):
        import copy
        import check
        data = check.read_drivers()
        check.check_drivers_data(data)
        by_id = lambda d, key: next(e for e in d['entries'] if e['id'] == key)

        def promote_live(d):
            e = by_id(d, 'hermes')
            e.update(state='live', kit={'date': '2026-11-24', 'url': e.pop('evidence')})

        def ship(d):
            e = by_id(d, 'amp')
            e.update(state='shipped', note='Built into the local driver, on your computer or a VPS.')

        def duplicate(d):
            d['entries'].append(copy.deepcopy(by_id(d, 'pi')))

        for change, error in (
                (promote_live, 'no live-check receipt'),
                (ship, 'not in a release'),
                (lambda d: by_id(d, 'amp').update(evidence='https://github.com/openwizdev/OpenWiz/issues/2550'), 'links its pull request'),
                (lambda d: by_id(d, 'opencode').update(evidence='https://github.com/openwizdev/OpenWiz/pull/2462'), 'links its ticket'),
                (lambda d: by_id(d, 'tembo').update(docs='https://github.com/openwizdev/OpenWiz/tree/main/adapters/tembo'), 'no merged folder'),
                (lambda d: by_id(d, 'hermes').update(docs='https://github.com/openwizdev/WizMarket/blob/main/listings/hermes.json'), 'folder on OpenWiz main'),
                (lambda d: by_id(d, 'vps').update(kit={'date': '2026-11-21', 'url': by_id(d, 'vps')['kit']['url']}), 'its kit run is'),
                (lambda d: by_id(d, 'cloudroom').update(login='stays on your machine'), 'its login line reads'),
                (lambda d: by_id(d, 'codex').update(kit={'date': '2026-11-20', 'url': 'https://github.com/openwizdev/OpenWiz/pull/1455'}), 'no kit run of its own'),
                (lambda d: by_id(d, 'openclaw').update(state='merged', evidence='https://github.com/openwizdev/OpenWiz/pull/2018'), 'a kit run makes it|live entries are exactly'),
                (lambda d: d['entries'].remove(by_id(d, 'openclaw')), 'live entries are exactly'),
                (lambda d: by_id(d, 'copilot').update(logo='cursor.svg'), "owner's terms"),
                (lambda d: by_id(d, 'pi').update(logo='kiro.svg'), 'its one official logo'),
                (lambda d: by_id(d, 'claude-code').update(mark=by_id(d, 'claude-code')['mark'].replace('#D97757', '#2b2bff')), "landing's own mark"),
                (lambda d: by_id(d, 'grok-bot').update(reason='It works now'), 'gives its reason'),
                (lambda d: by_id(d, 'devin').update(note='Ready to use.'), 'only a shipped entry'),
                (lambda d: by_id(d, 'kiro').update(reason='Waiting'), 'only a held or parked entry'),
                (lambda d: by_id(d, 'amp').update(login='held by Amp'), 'keeps its login on your machine'),
                (lambda d: by_id(d, 'ona').update(released=True), 'unexpected or missing'),
                (lambda d: by_id(d, 'ona').update(state='shipping'), 'a state from the ladder'),
                (lambda d: d['read'].update(openwiz='main'), 'names the day'),
                (lambda d: d.update(release='0.01'), 'latest release'),
                (duplicate, 'one Drivers entry per id')):
            with self.subTest(error=error):
                broken = copy.deepcopy(data)
                change(broken)
                with self.assertRaisesRegex(AssertionError, error):
                    check.check_drivers_data(broken)
        with mock.patch.dict('check.DRIVER_REASONS', {'cline': 'Cline has no headless wake by session'}):
            broken = copy.deepcopy(data)
            by_id(broken, 'cline')['reason'] = 'Cline has no headless wake by session'
            with self.assertRaisesRegex(AssertionError, 'five words'):
                check.check_drivers_data(broken)

    def test_drivers_page(self):
        for name, old, new, error in (
                ('drivers/index.html', 'href="https://github.com/openwizdev/OpenWiz/tree/main/adapters/template"', 'href="https://github.com/openwizdev/WizSkills"', 'only to the public OpenWiz'),
                ('drivers/index.html', '>Changelog</a>', '>Changes</a>', 'identical to the landing'),
                ('drivers/index.html', ' aria-current="page" data-count="drivers">Drivers', '>Drivers', 'aria-current'),
                ('drivers/index.html', '</main>', '<p>Used by 300 teams.</p></main>', 'invented number'),
                ('drivers/index.html', '</main>', '<p hidden>Later.</p></main>', 'without a script|waits for a script'),
                ('drivers/index.html', '</head>', '<script>1</script></head>', 'never its own'),
                ('drivers/index.html', '</head>', '<script src="/drivers/logos/monitor.svg"></script></head>', 'never its own'),
                ('drivers/index.html', f'In OpenWiz {VERSION}, your first fleet runs on your own computer', 'In OpenWiz 0.1.0 you start builders by hand on your own computer', f'where {VERSION} runs agents'),
                ('drivers/index.html', 'on boat.dev, a scheduled job installed on your yes starts or wakes the orchestrator, which starts builders.', 'on boat.dev you start builders by hand.', f'where {VERSION} runs agents'),
                ('drivers/index.html', '<code class="install-line">Install OpenWiz</code>', '<code class="install-line">Install OpenWiz now</code>', 'one install line'),
                ('drivers/index.html', '<p class="voyage-jump"><a href="#all">', '<p class="voyage-jump"><a href="#hosts">', 'jumps to every host'),
                ('index.html', '<a class="nav-drivers" href="/drivers/" data-count="drivers">Drivers</a>', '', 'identical to the landing|landing top bar needs one Drivers'),
                ('changelog/index.html', '<a class="nav-drivers" href="/drivers/" data-count="drivers">Drivers</a>', '', 'Changelog top bar needs one Drivers')):
            self.broken(name, old, new, error)
        start_note = re.search(r'<p class="start-note">([\s\S]*?)</p>', (ROOT / 'dist/drivers/index.html').read_text())[1]
        self.assertNotIn('start builders by hand', start_note)
        for token in ('boat.dev', 'scheduled job', 'on your yes', 'orchestrator', 'builders'):
            self.assertIn(token, start_note)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            (root / 'drivers/index.html').unlink()
            with self.assertRaisesRegex(AssertionError, 'missing build output'):
                check_site(root)
        with mock.patch('check.DRIVER_ART_BUDGET', 1000), self.assertRaisesRegex(AssertionError, 'the drivers art'):
            check_site(ROOT / 'dist')

    def test_drivers_directory(self):
        import check
        page = 'drivers/index.html'
        main = re.search(r'<main\b[\s\S]*?</main>', (ROOT / 'dist' / page).read_text())[0]
        check.check_driver_directory(main, check.read_drivers())
        devin = '<h4 class="row-name">Devin</h4><p class="badge" data-state="merged">Merged</p></div><p class="row-login">Login: held by Devin</p>'
        grok = '<h4 class="row-name">Grok Bot</h4>'
        vibe = '<h4 class="row-name">Mistral Vibe</h4>'
        for old, new, error in (
                (devin, devin.replace('>Merged<', '>Live-checked<'), 'its badge reads exactly'),
                (devin, devin.replace('>Merged<', '>Shipped in 0.1.1<'), 'its badge reads exactly'),
                ('id="devin" data-kind="host" data-state="merged"', 'id="devin" data-kind="host" data-state="live"', 'carries its kind and state'),
                ('id="amp" data-kind="harness"', 'id="amp" data-kind="host"', 'carries its kind and state'),
                (devin, devin + '<p>Available now.</p>', 'shows exactly'),
                ('<h4 class="row-name">Tembo</h4><p class="badge" data-state="review">In review</p>', '<h4 class="row-name">Tembo</h4><p class="badge" data-state="review">In review, ready soon</p>', 'its badge reads exactly'),
                ('<p class="row-reason">Its key header is unsupported</p>', '<p class="row-reason">Its key header is not supported yet</p>', 'its reason'),
                ('<p class="row-reason">The host has no programmatic wake or stop</p>', '<p class="row-reason">Coming soon</p>', 'its reason'),
                ('/pull/2767" data-count="github">Pull request</a>', '/pull/2767" data-count="github">Pull request, released</a>', 'its links'),
                ('/pull/2774" data-count="github">Pull request</a>', '/pull/2773" data-count="github">Pull request</a>', 'its links'),
                ('Kit run, <time datetime="2026-11-20">2026-11-20</time>', 'Kit run, <time datetime="2026-11-21">2026-11-21</time>', 'its links|dates its kit run|invented number'),
                ('<a href="https://github.com/openwizdev/OpenWiz/pull/1455#issuecomment-7034588211" data-count="github">Kit run', '<a href="https://github.com/openwizdev/OpenWiz/pull/1458#issuecomment-7034556153" data-count="github">Kit run', 'its links|linked to its public evidence'),
                ('<li class="row" id="sculptor"', '<li class="row" id="sculptor-x"', 'lists every entry once'),
                ('Hosts <span class="dir-count">19</span>', 'Hosts <span class="dir-count">20</span>', 'true count'),
                ('In review <span>14</span>', 'In review <span>15</span>', 'true count'),
                ('Harnesses <span>21</span>', 'Harnesses <span>22</span>', 'true counts'),
                ('<dd>An open pull request.</dd>', '<dd>Ready soon.</dd>', 'what each state in use means'),
                ('States as of <time datetime="2026-11-27">2026-11-27</time>', 'States as of <time datetime="2026-11-28">2026-11-28</time>', 'the day its states were read'),
                ('placeholder="Search by name" autocomplete="off" spellcheck="false" disabled>', 'placeholder="Search by name" autocomplete="off" spellcheck="false">', 'one search box'),
                ('<li class="row" id="devin" data-kind="host" data-state="merged" data-name="devin">', '<li class="row" id="devin" data-kind="host" data-state="merged" data-name="devin" hidden>', 'hides nothing|waits for a script'),
                ('<p class="row-login">Login: held by Devin</p>', '<p class="row-login" style="display:none">Login: held by Devin</p>', 'hides nothing'),
                ('not a partnership, and not what runs today: each row says its state.', 'and show what OpenWiz can run on.', 'not a partnership'),
                (grok, grok + '<img src="/drivers/logos/cursor.svg" alt="Cursor logo">', 'no Grok logo|name only'),
                (vibe, vibe + '<img src="/drivers/logos/cursor.svg" alt="Cursor logo">', 'name only'),
                ('<img src="/drivers/logos/pi.svg" alt="Pi logo"', '<img src="/drivers/logos/kiro.svg" alt="Pi logo"', 'its one logo|alt text naming'),
                ('<p class="dir-lead">A host is where', '<p class="dir-lead">Every agent is supported. A host is where', 'the directory lead')):
            self.broken(page, old, new, error)
        for bad, error in (
                ('\n.drivers-page .row-links { display: none; }\n', 'hidden by a style'),
                ('\n.drivers-page .badge { visibility: hidden; }\n', 'hidden by a style'),
                ('\n.drivers-page .dir-states { display: none; }\n', 'hidden by a style'),
                ('\n.drivers-page .row-mark img { border-radius: 4px; }\n', 'official marks show whole'),
                ('\n.drivers-page .row-lockup { object-fit: cover; }\n', 'official marks show whole')):
            self.broken(page, '', '', error, css=bad)

    def test_drivers_login_lines(self):
        page = 'drivers/index.html'
        for old, new, error in (
                ('<p class="row-login">Login: held by Cloudroom</p>', '', 'its login line'),
                ('<p class="row-login">Login: held by Cloudroom</p>', '<p class="row-login">Login: stays on your machine</p>', 'its login line'),
                ('<p class="driver-login">Login: held by boat.dev</p>', '<p class="driver-login">Login: held by Cloudroom</p>', 'boat.dev: its login line'),
                ('<p class="row-reason">Its key header is unsupported</p>', '<p class="row-reason">Its key header is unsupported</p><p class="row-login">Login: held by OpenComputer</p>', 'its login line|a login line only'),
                ('</ul>\n  </section>', '</ul>\n<p class="driver-login">Login: stays on your machine</p>  </section>', 'a login line only')):
            self.broken(page, old, new, error)

    def test_drivers_spotlight(self):
        page = 'drivers/index.html'
        for old, new, error in (
                ('<section class="spotlight wrap" id="kit"', '<section class="boat-other wrap" id="kit"', 'one five-check test part|before the five-check test'),
                ('<h2 id="kit-title">What a pass proves</h2>', '<h2 id="kit-title">Everything passes</h2>', 'headed What a pass proves'),
                ('class="proof-check" data-check="wake" data-state="passed"', 'class="proof-check" data-check="wake" data-state="in progress"', 'each passed'),
                ('class="proof-check" data-check="start"', 'class="proof-check" data-check="begin"', 'five checks in order|each passed'),
                ('<span class="proof-state">passed</span>', '<span class="proof-state"></span>', 'says passed in words'),
                ('that note was edited, never a second one.', 'it works.', 'explains what it proved'),
                ('<img class="proof-art" src="/art/drivers-c-boat.webp"', '<img class="proof-art-x" src="/art/drivers-c-boat.webp"', 'painting of the crew'),
                ('</main>', '<img src="/art/drivers-d-ship.webp" alt="The ship again"></main>', 'shown twice'),
                ('<p class="driver-date">', '<p class="driver-meta">', 'own date line'),
                ('<p class="driver-line">Passed all five checks</p>', '<p class="driver-line">Passed all five checks on a real account, 2026-11-19</p>', 'own date line'),
                ('On a real account, <time', 'Real account, <time', 'own date line'),
                ('<a href="https://github.com/openwizdev/OpenWiz/pull/1444" data-count="github">On a real', '<a href="https://github.com/openwizdev/OpenWiz" data-count="github">On a real', 'spotlight date links to its public evidence'),
                ('</ol>\n        <p class="proof-also">', '</ol>\n        <p class="proof-other">', 'boat.dev is one of three'),
                ('passed the same five checks on <time', 'may pass the same five checks on <time', 'boat.dev is one of three'),
                ('No credential appeared in its output', 'No credential showed in its output', 'explains what it proved|token check inspected'),
                ('appeared in its output, command lines or environment, and it refused a token field</dd>', 'appeared in its output</dd>', 'token check inspected'),
                ('</main>', '<p>The token check proves no credential leaks.</p></main>', 'broader token claim')):
            self.broken(page, old, new, error)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            path = root / page
            text = path.read_text()
            section = re.search(r'\s*<section class="spotlight[\s\S]*?</section>', text)[0]
            path.write_text(text.replace(section, '').replace('<section class="directory', section.strip() + '<section class="directory', 1))
            with self.assertRaisesRegex(AssertionError, 'right after the hero, before the five-check test'):
                check_site(root)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            path = root / page
            text = path.read_text()
            scene = re.search(r'\s*<div class="proof-scene">[\s\S]*?</div>', text)[0]
            path.write_text(text.replace(scene, '').replace('<div class="proof-copy">', scene.strip() + '<div class="proof-copy">', 1))
            with self.assertRaisesRegex(AssertionError, 'come before its painting'):
                check_site(root)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            (root / 'art/drivers-x-unused.webp').write_bytes((root / 'art/drivers-d-sea.webp').read_bytes())
            with mock.patch.dict('check.ART_HASHES', {'art/drivers-x-unused.webp': 'f2699bd8fe4763993a492dfac2bdbfc3eae46ec33bae0ab74127ad6ebc6a6285'}), \
                    mock.patch('check.ART', set(__import__('check').ART) | {'art/drivers-x-unused.webp'}), \
                    mock.patch('check.STATIC', set(__import__('check').STATIC) | {'art/drivers-x-unused.webp'}), \
                    self.assertRaisesRegex(AssertionError, 'unused drivers art'):
                check_site(root)
        for bad, error in (
                ('\n.drivers-page .badge { font: 600 11px/1.3 monospace; }\n', 'under 12px'),
                ('\n.drivers-page .x { font-size: 10px; }\n', 'under 12px'),
                ('\n.drivers-page .x-label { font: 600 12px/1 monospace; letter-spacing: .02em; text-transform: uppercase; }\n', 'tracking'),
                ('\n.drivers-page .x-label { font: 600 12px/1 monospace; text-transform: uppercase; }\n', 'tracking'),
                ('\n@media (max-width: 760px) { .drivers-page .proof-scene { aspect-ratio: 1 / 1; } }\n', 'shorter supporting image'),
                ('\n@media (max-width: 760px) { .drivers-page .proof-scene { order: -1; } }\n', 'keeps its reading order')):
            self.broken(page, '', '', error, css=bad)

    def test_drivers_hero_and_words(self):
        page = 'drivers/index.html'
        explainer = '<div class="drivers-explainer">'
        grok = '<h4 class="row-name">Grok Bot</h4>'
        pill = '<li data-host="boat-dev" data-state="passed">'
        vps, cloud, boat = (f'<li data-host="{k}" data-state="' for k in ('vps', 'cloudroom', 'boat-dev'))
        for old, new, error in (
                (explainer, '<div class="drivers-intro">', 'one explainer of what a driver is'),
                ('five-check test on its real host.</p>', 'five-check test. It is free. It is fast.</p>', 'two sentences at most'),
                ('every driver answers the same four commands', 'every driver answers the same commands', 'explainer must name'),
                ('answers four commands, plus its schema. Pass', 'answers four commands. Pass', 'says a driver'),
                ('build software from tickets', 'build software', 'explainer must name'),
                ('five-check test on its real host.</p>', 'five-check test on its real host, token included.</p>', 'stays out of the hero'),
                ('must pass the same five-check test', 'passes the same five-check test', 'a requirement, never'),
                ('<span class="host-state">passed 5 of 5</span>', '', 'works today in words'),
                ('<span class="host-state">passed 5 of 5</span>', '<span class="host-state">works</span>', 'passed 5 of 5'),
                ('<li data-host="vps" data-state="passed">', '<li data-host="computer" data-state="passed">', 'host pills, in order'),
                ('<span class="host-mark"><img class="host-lockup"', '<span class="host-mark"></span><img class="host-lockup"', 'fixed-height slot'),
                (pill, pill + '<span class="host-mark"><img src="/drivers/logos/boat-dev.svg" alt="boat.dev"></span>', 'fixed-height slot'),
                ('<span class="host-name">Cloudroom</span>', '<span class="host-name">Cloud</span>', 'names its host'),
                (vps + 'passed">', vps + 'being fixed">', "pill's state is 'passed'|shown as anything but passed"),
                (cloud + 'passed">', cloud + 'works today">', "pill's state is 'passed'|shown as anything but passed"),
                (boat + 'passed">', boat + 'coming soon">', "pill's state is 'passed'|shown as anything but passed"),
                ('<li data-host="boat-dev"', '<li data-host="openclaw" data-state="passed"><span class="host-name">OpenClaw</span> <span class="host-state">passed 5 of 5</span></li>\n        <li data-host="boat-dev"', 'host pills, in order|host pill only'),
                ('<div class="own-token"><dt><code>token</code></dt>', '<div class="own-token"><dt><code>tokens</code></dt>', 'fifth check, token'),
                ('alt="Cloudroom logo" width="256"', 'alt="" width="256"', 'alt text naming Cloudroom|names its host'),
                (grok, grok + '<svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="4"/></svg>', 'no Grok logo|name only'),
                ('</main>', '<img src="/favicon.svg" alt="Grok"></main>', 'no Grok logo'),
                ('</main>', '<p>4 words, 5 checks in the kit</p></main>', 'jargon count'),
                ('</main>', '<p>1 passed, 3 of 5</p></main>', 'jargon count'),
                ('</main>', '<p>boat.dev passed all five checks, five of five.</p></main>', 'at most 2 times'),
                ('</main>', '<p>Cloudroom is being fixed.</p></main>', 'stale driver state word'),
                ('</main>', '<p>Kit: in progress</p></main>', 'stale driver state word'),
                ('</main>', '<p>Its kit run is next; not run yet.</p></main>', 'stale driver state word'),
                ('</main>', '<p>Only boat.dev has passed.</p></main>', 'never the only one'),
                ('<li><a href="/market/" data-count="market">', '<li><a href="/team/">For teams</a></li><li><a href="/market/" data-count="market">', 'only to the public OpenWiz repository and the Market')):
            self.broken(page, old, new, error)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            path = root / page
            text = path.read_text()
            block = re.search(r'<div class="drivers-explainer">[\s\S]*?</div>', text)[0]
            path.write_text(text.replace(block, '').replace('  <p class="logo-note', block + '\n  <p class="logo-note', 1))
            with self.assertRaisesRegex(AssertionError, 'sits in the hero|above the directory'):
                check_site(root)
        for logo in ('drivers/logos/boat-dev.svg', 'drivers/logos/cloudroom.png', 'drivers/logos/monitor.svg', 'drivers/logos/devin.svg', 'drivers/logos/crush.png'):
            with self.subTest(logo=logo), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                (root / logo).write_bytes((root / logo).read_bytes() + b'\n')
                with self.assertRaisesRegex(AssertionError, 'logo changed bytes'):
                    check_site(root)
                with self.assertRaisesRegex(AssertionError, 'logo changed bytes|unreviewed picture'):
                    check_privacy(logo, (ROOT / logo).read_bytes().replace(b'</svg>', b'<!-- x --></svg>') if logo.endswith('.svg') else b'\x89PNG tampered')
        from check import check_driver_logos
        main = re.search(r'<main\b[^>]*>[\s\S]*?</main>', (ROOT / 'dist' / page).read_text())[0]
        check_driver_logos(main)
        for extra, error in (('drivers/logos/extra.svg', 'unused drivers logos'), ('drivers/logos/grok.svg', 'unused drivers logos|no Grok logo')):
            with self.subTest(extra=extra), mock.patch.dict('check.DRIVER_LOGOS', {extra: ('0' * 64, 'Extra')}), \
                    self.assertRaisesRegex(AssertionError, error):
                check_driver_logos(main)
        for bad, error in (
                ('\n.drivers-page .host-marks .host-lockup { height: 26px; }\n', 'sized apart from its slot'),
                ('\n.drivers-page .host-mark .host-tile { width: 30px; }\n', 'sized apart from its slot'),
                ('\n.drivers-page .host-mark .host-tile { border-radius: 4px; }\n', 'official marks show whole'),
                ('\n.drivers-page .spot-logo { object-fit: cover; }\n', 'official marks show whole')):
            self.broken(page, '', '', error, css=bad)

    def test_drivers_nav_and_description(self):
        for name in ('index.html', 'changelog/index.html', 'drivers/index.html'):
            with self.subTest(page=name), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                page = root / name
                text = page.read_text()
                self.assertIn('<a class="nav-drivers" href="/drivers/"', text)
                page.write_text(text.replace('<a class="nav-drivers" href="/drivers/"', '<a class="nav-log" href="/drivers/"', 1))
                with mock.patch('check.check_drivers'), self.assertRaisesRegex(AssertionError, 'hidden on phones'):
                    check_site(root)
        self.broken('', '', '', 'hidden on phones', css='\n@media (max-width: 480px) { .landing-nav .nav-drivers { display: none; } }\n')
        for old, new, error in (
                ('boat.dev, CloudRoom and your own computer or VPS', 'boat.dev', 'the drivers description must say'),
                ('See results for the shipped drivers', 'Every driver passed', 'must not say every driver passes'),
                ('use four commands', 'use 4 words', 'jargon count'),
                ('See results for the shipped drivers:', 'Grok Bot passed:', 'Grok Bot has not passed')):
            with self.subTest(error=error), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                page = root / 'drivers/index.html'
                text = page.read_text()
                head = text[:text.index('</head>')]
                self.assertIn(old, head)
                page.write_text(text.replace(old, new, 3))
                with self.assertRaisesRegex(AssertionError, error):
                    check_site(root)

    def test_share_images(self):
        for key, attr, wrong in (
            ('og:image', 'property', Page((ROOT / 'dist/faq/index.html').read_text()).head_fields['og:image'][0]),
            ('twitter:image', 'name', 'https://openwiz.dev/brand/og.png?v=2'),
            ('og:image:alt', 'property', 'Wrong title'),
        ):
            with self.subTest(key=key), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                landing = root / 'index.html'
                html, count = re.subn(fr'<meta {attr}="{re.escape(key)}" content="[^"]+">',
                                      f'<meta {attr}="{key}" content="{wrong}">', landing.read_text(), count=1)
                self.assertEqual(count, 1)
                landing.write_text(html)
                with self.assertRaisesRegex(AssertionError, f'missing or invalid {re.escape(key)}'):
                    check_site(root)

    def test_logo_pack(self):
        logo = (ROOT / 'brand/openwiz-lockup.svg').read_bytes()
        for name in ('favicon.svg', 'brand/openwiz-lockup.svg'):
            check_vector((ROOT / name).read_bytes())
        with self.assertRaisesRegex(AssertionError, 'new mark'):
            check_vector(logo.replace(b'#cfc6b8', b'#2b2bff'))
        for bad in (logo.replace(b'</svg>', b'<text x="0" y="0">OpenWiz</text></svg>'),
                    logo.replace(b'<path ', b'<path font-family="URW Gothic" ', 1),
                    logo.replace(b'</svg>', b'<style>@font-face{src:url(x.otf)}</style></svg>'),
                    logo.replace(b'<path ', b'<path onload ="x" ', 1)):
            with self.subTest(bad=bad[-60:]), self.assertRaises(AssertionError):
                check_vector(bad)
        for path in ('favicon.ico', 'brand/new.png', 'docs/new.png'):
            with self.subTest(path=path), self.assertRaises(AssertionError):
                check_privacy(path, b'\x89PNG tampered')
        for new in ('https://example.com/brand/og.png', 'https://openwiz.dev/brand/missing.png'):
            with self.subTest(new=new), tempfile.TemporaryDirectory() as temp:
                root = Path(temp) / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                landing = root / 'index.html'
                html, count = re.subn(r'<meta property="og:image" content="[^"]+">',
                                      f'<meta property="og:image" content="{new}">', landing.read_text(), count=1)
                self.assertEqual(count, 1)
                landing.write_text(html)
                with self.assertRaises(AssertionError):
                    check_site(root)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            (root / 'brand/openwiz-lockup.svg').write_bytes(logo.replace(b'</svg>', b'<text>OpenWiz</text></svg>'))
            with self.assertRaises(AssertionError):
                check_site(root)

if __name__ == '__main__':
    unittest.main()
