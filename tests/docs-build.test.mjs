import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildDocs, readManifest, saveCheckout } from '../scripts/docs-build.mjs';

const fixture = new URL('./docs-source-fixtures/', import.meta.url);
const corpus = fileURLToPath(new URL('source/', fixture));
const readJson = async path => JSON.parse(await readFile(new URL(path, fixture), 'utf8'));
const cases = await readJson('cases.json');
const expected = await readJson('expected.json');
const source = { repository: cases.repository, revision: cases.revision, pages: cases.pages };
const hrefs = html => [...html.matchAll(/<a href="([^"]*)"/g)].map(([, href]) => href.replaceAll('&amp;', '&'));

test('the synthetic sources build into pages whose links match the golden destinations', async () => {
  const pages = await buildDocs([source], () => corpus);
  assert.deepEqual([...pages.keys()], cases.pages.map(({ route }) => route));
  const found = cases.pages.flatMap(page => hrefs(pages.get(page.route).article)
    .map(destination => ({ source: page.source, destination })));
  assert.deepEqual(found, expected.links.map(({ source, destination }) => ({ source, destination })));
  assert.equal(pages.get('/docs/example/').title, 'Example manual');
  assert.match(pages.get('/docs/example/options/').article, /<h2 id="display-mode">Display mode<\/h2>/);
});

test('every link is inside the site or on GitHub at the pinned commit', async () => {
  const pages = await buildDocs([source], () => corpus);
  const pinned = `https://github.com/${cases.repository}/blob/${cases.revision}/`;
  for (const { article } of pages.values()) {
    for (const href of hrefs(article)) {
      assert.ok(href.startsWith('#') || href.startsWith('/docs/') || href.startsWith(pinned), href);
    }
  }
});

test('a shell fence is copied as text: nothing in it runs and nothing in it becomes a link', async () => {
  const pages = await buildDocs([source], () => corpus);
  const readme = pages.get('/docs/example/').article;
  const fences = [...readme.matchAll(/<pre><code class="language-sh">([\s\S]*?)<\/code><\/pre>/g)].map(([, body]) => body);
  const escaped = expected.shellFence.command.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  assert.deepEqual(fences, [`${escaped}\n`]);
  assert.ok(!/<script/i.test(readme));
});

test('a source file missing at its pin fails the build with one reason', async () => {
  const pages = [...cases.pages, { source: cases.missingSource, route: '/docs/example/absent/' }];
  await assert.rejects(buildDocs([{ ...source, pages }], () => corpus), {
    message: `docs-build: ${cases.repository}@${cases.revision}: ${cases.missingSource} is missing at its pin`,
  });
});

test('raw HTML, scripts and unsafe link schemes in a source stay inert text', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'docs-build-inert-'));
  try {
    await writeFile(join(dir, 'README.md'), [
      '# Inert <em>title</em>',
      '',
      '<script>alert(1)</script>',
      '<img src="x" onerror="alert(1)">',
      '',
      'A [bad link](javascript:alert(1)) and [data](data:text/html,x) and <b onclick="x()">bold</b>.',
      'An image ![alt text](art/picture.png) and a [site link](https://example.com/a?b=1&c=2).',
      '',
      '| Name | Value |',
      '| --- | --- |',
      '| `a|b` | [up](../outside.md) |',
    ].join('\n'));
    const pages = await buildDocs([{ ...source, pages: [{ source: 'README.md', route: '/docs/inert/' }] }], () => dir);
    const { article, title } = pages.get('/docs/inert/');
    assert.equal(title, 'Inert title');
    assert.ok(!/<script|<img|onerror|onclick|<b\b|javascript:|data:text/i.test(article), article);
    assert.deepEqual(hrefs(article), ['https://example.com/a?b=1&c=2']);
    assert.match(article, /alt text/);
    assert.match(article, /<table>/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the manifest pins every source to a full commit and gives each page one docs route', async () => {
  const manifest = await readManifest(new URL('../scripts/docs-sources.json', import.meta.url));
  const routes = manifest.flatMap(({ pages }) => pages.map(({ route }) => route));
  assert.equal(new Set(routes).size, routes.length);
  assert.ok(routes.includes('/docs/'));
  for (const { repository, revision } of manifest) {
    assert.match(repository, /^openwizdev\/[A-Za-z]+$/);
    assert.match(revision, /^[0-9a-f]{40}$/);
  }
  await assert.rejects(readManifest(new URL('docs-sources-bad.json', `file://${tmpdir()}/`)), /docs-build: cannot read/);
});

test('saving a checkout refuses a revision the source does not have and keeps an existing saved checkout', async () => {
  const work = await mkdtemp(join(tmpdir(), 'docs-build-save-'));
  try {
    const origin = join(work, 'origin');
    await mkdir(origin);
    const git = (...args) => execFileSync('git', ['-C', origin, '-c', 'user.name=Synthetic', '-c', 'user.email=synthetic@example.invalid', ...args], { encoding: 'utf8' });
    git('init', '-q', '-b', 'main');
    await writeFile(join(origin, 'README.md'), '# Saved\n');
    git('add', 'README.md');
    git('commit', '-q', '-m', 'one');
    const revision = git('rev-parse', 'HEAD').trim();
    const cache = join(work, 'cache');
    const good = { repository: 'synthetic/saved', revision, pages: [{ source: 'README.md', route: '/docs/saved/' }] };
    const dir = await saveCheckout(good, cache, origin);
    assert.equal(await readFile(join(dir, 'README.md'), 'utf8'), '# Saved\n');
    await writeFile(join(origin, 'README.md'), '# Changed\n');
    git('commit', '-q', '-am', 'two');
    assert.equal(await saveCheckout(good, cache, origin), dir);
    assert.equal(await readFile(join(dir, 'README.md'), 'utf8'), '# Saved\n');
    const absent = { ...good, revision: 'f'.repeat(40) };
    await assert.rejects(saveCheckout(absent, cache, origin), { message: `docs-build: synthetic/saved@${'f'.repeat(40)}: could not fetch the pinned commit` });
    assert.deepEqual((await readdir(join(cache, 'synthetic', 'saved'))).sort(), [revision]);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});
