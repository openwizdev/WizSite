import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildDocs, checkManifest, pageFile, readManifest, renderPage, saveCheckout } from '../scripts/docs-build.mjs';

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
  const fences = [...readme.matchAll(/<pre tabindex="0"><code class="language-sh">([\s\S]*?)<\/code><\/pre>/g)].map(([, body]) => body);
  const escaped = expected.shellFence.command.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  assert.deepEqual(fences, [`${escaped}\n`]);
  assert.ok(!/<script/i.test(readme));
});

test('an absolute link into the source\'s own repository follows the pin like a relative one', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'docs-build-own-'));
  try {
    await mkdir(join(dir, 'guides'));
    await writeFile(join(dir, 'README.md'), `# Own\n\n[start](https://github.com/${cases.repository}/blob/v9.9.9/guides/start.md#step) [file](https://GitHub.com/${cases.repository}/tree/main/tools/) [other](https://github.com/synthetic-docs-fixture/other/blob/main/README.md)\n`);
    await writeFile(join(dir, 'guides', 'start.md'), '# Start\n');
    const pages = await buildDocs([{ ...source, pages: [{ source: 'README.md', route: '/docs/own/' }, { source: 'guides/start.md', route: '/docs/own/start/' }] }], () => dir);
    assert.deepEqual(hrefs(pages.get('/docs/own/').article), [
      '/docs/own/start/#step',
      `https://github.com/${cases.repository}/tree/${cases.revision}/tools`,
      'https://github.com/synthetic-docs-fixture/other/blob/main/README.md',
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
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

const articleOf = async (prefix, lines) => {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  try {
    await writeFile(join(dir, 'README.md'), lines.join('\n'));
    const pages = await buildDocs([{ ...source, pages: [{ source: 'README.md', route: '/docs/labels/' }] }], () => dir);
    return pages.get('/docs/labels/').article;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

test('inline code inside a link label renders as code in a paragraph, heading, list item and table cell', async () => {
  const article = await articleOf('docs-build-labels-', [
    '# Labels',
    '',
    'Run [`grill`](skills/grill/SKILL.md) and [the `plan` step](guides/start.md#plan), with `plain code` beside it.',
    '',
    '## See [`start`](guides/start.md)',
    '',
    '- [`item`](guides/item.md)',
    '',
    '| Id | Use |',
    '| --- | --- |',
    '| [`loop-1`](loops/one.md) | a loop |',
  ]);
  assert.deepEqual([...article.matchAll(/<a href="[^"]*">(.*?)<\/a>/g)].map(([, label]) => label), [
    '<code>grill</code>',
    'the <code>plan</code> step',
    '<code>start</code>',
    '<code>item</code>',
    '<code>loop-1</code>',
  ]);
  assert.equal([...article.matchAll(/<code>/g)].length, 6);
  assert.ok(!article.includes('undefined'), article);
});

test('inline code inside an image\'s alt text renders as code', async () => {
  const article = await articleOf('docs-build-alt-', ['# Alt', '', 'A picture ![`shot` of it](art/picture.png) here.']);
  assert.equal(article.split('\n')[1], '<p>A picture <code>shot</code> of it here.</p>');
});

test('a stray marker character in a source is dropped and never stands for a code span or a link', async () => {
  const article = await articleOf('docs-build-marker-', ['# Marker', '', 'Stray \u00000\u0000 and \u00010\u0001 marks beside `kept` and [`more`](guides/start.md).']);
  const pinned = `https://github.com/${cases.repository}/blob/${cases.revision}/guides/start.md`;
  assert.equal(article.split('\n')[1], `<p>Stray 0 and 0 marks beside <code>kept</code> and <a href="${pinned}"><code>more</code></a>.</p>`);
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

test('the manifest routes OpenWiz\'s docs/run-card.md to /docs/run-card/, and that entry builds the page from its own pin', async () => {
  const route = '/docs/run-card/';
  const manifest = await readManifest(new URL('../scripts/docs-sources.json', import.meta.url));
  const owners = manifest.filter(({ pages }) => pages.some(page => page.route === route));
  assert.equal(owners.length, 1, `${owners.length} manifest sources route ${route}`);
  const [entry] = owners;
  const routed = entry.pages.filter(page => page.route === route);
  assert.equal(entry.repository, 'openwizdev/OpenWiz');
  assert.deepEqual(routed.map(page => page.source), ['docs/run-card.md']);
  const dir = await mkdtemp(join(tmpdir(), 'docs-build-run-card-'));
  try {
    await mkdir(join(dir, 'docs'));
    await writeFile(join(dir, 'docs', 'run-card.md'), '# Synthetic card\n\nBack to the [manual](../README.md).\n');
    const asked = [];
    const pages = await buildDocs([{ ...entry, pages: routed }], source => { asked.push(source.revision); return dir; });
    assert.deepEqual(asked, [entry.revision]);
    assert.deepEqual([...pages.keys()], [route]);
    const page = pages.get(route);
    assert.equal(page.title, 'Synthetic card');
    assert.deepEqual(hrefs(page.article), [`https://github.com/openwizdev/OpenWiz/blob/${entry.revision}/README.md`]);
    assert.equal(pageFile(route), 'docs/run-card/index.html');
    assert.equal(renderPage('<template data-slot="docs-source"></template>', page),
      `<p class="docs-source">From <a href="https://github.com/openwizdev/OpenWiz/blob/${entry.revision}/docs/run-card.md">openwizdev/OpenWiz/docs/run-card.md</a> at <code>${entry.revision.slice(0, 12)}</code></p>`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('saving a checkout refuses a missing revision or one without the docs-commands check, and keeps an existing saved checkout', async () => {
  const work = await mkdtemp(join(tmpdir(), 'docs-build-save-'));
  try {
    const origin = join(work, 'origin');
    await mkdir(origin);
    const git = (...args) => execFileSync('git', ['-C', origin, '-c', 'user.name=Synthetic', '-c', 'user.email=synthetic@example.invalid', ...args], { encoding: 'utf8' });
    git('init', '-q', '-b', 'main');
    await writeFile(join(origin, 'README.md'), '# Saved\n');
    git('add', 'README.md');
    git('commit', '-q', '-m', 'unchecked');
    const unchecked = git('rev-parse', 'HEAD').trim();
    await mkdir(join(origin, '.github', 'workflows'), { recursive: true });
    await writeFile(join(origin, '.github', 'workflows', 'docs-commands.yml'), 'name: Docs commands\n');
    await writeFile(join(origin, 'guide.md'), '# Guide\n');
    git('add', '.github', 'guide.md');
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
    const wider = { ...good, pages: [...good.pages, { source: 'guide.md', route: '/docs/saved/guide/' }] };
    const pages = await buildDocs([wider], source => saveCheckout(source, cache, origin));
    assert.equal(pages.get('/docs/saved/guide/').title, 'Guide');
    const absent = { ...good, revision: 'f'.repeat(40) };
    await assert.rejects(saveCheckout(absent, cache, origin), { message: `docs-build: synthetic/saved@${'f'.repeat(40)}: could not fetch the pinned commit` });
    await assert.rejects(saveCheckout({ ...good, revision: unchecked }, cache, origin), {
      message: `docs-build: synthetic/saved@${unchecked}: the pinned commit does not run the docs-commands check (.github/workflows/docs-commands.yml)`,
    });
    assert.equal(await saveCheckout(good, cache, origin), dir);
    assert.equal(await readFile(join(dir, 'README.md'), 'utf8'), '# Saved\n');
    const saved = await readdir(join(cache, 'synthetic', 'saved'));
    assert.equal(saved.length, 2);
    assert.ok(saved.every(name => name.startsWith(`${revision}-`)), saved.join(' '));
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('a page edit replaces its exact text once before rendering, and the source line says the page was edited', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'docs-build-edit-'));
  try {
    await writeFile(join(dir, 'README.md'), `# Edit\n\nRelease 9.9.8 is current. Use the [9.9.8 guide](https://github.com/${cases.repository}/blob/v9.9.8/guide.md#old-step).\n\nKeep 9.9.8 history here.\n`);
    const edits = [
      { find: 'Release 9.9.8 is current.', replace: 'Release 9.9.9 is current.' },
      { find: `[9.9.8 guide](https://github.com/${cases.repository}/blob/v9.9.8/guide.md#old-step)`, replace: '[9.9.9 guide](guide.md#new-step)' },
    ];
    const pages = await buildDocs([{ ...source, pages: [{ source: 'README.md', route: '/docs/edit/', edits }] }], () => dir);
    const page = pages.get('/docs/edit/');
    assert.equal(page.article.split('\n')[1],
      `<p>Release 9.9.9 is current. Use the <a href="https://github.com/${cases.repository}/blob/${cases.revision}/guide.md#new-step">9.9.9 guide</a>.</p>`);
    assert.equal(page.article.split('\n')[2], '<p>Keep 9.9.8 history here.</p>');
    assert.equal(page.edits, 2);
    const html = renderPage('<template data-slot="docs-source"></template>', page);
    assert.equal(html, `<p class="docs-source">From <a href="https://github.com/${cases.repository}/blob/${cases.revision}/README.md">${cases.repository}/README.md</a> at <code>${cases.revision.slice(0, 12)}</code>, with 2 edits by openwiz.dev listed in scripts/docs-sources.json</p>`);
    const plain = (await buildDocs([source], () => corpus)).get('/docs/example/');
    assert.equal(plain.edits, 0);
    assert.doesNotMatch(renderPage('<template data-slot="docs-source"></template>', plain), /edit/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a page edit whose text is missing or repeated at the pin fails the build, and the build writes nothing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'docs-build-edit-bad-'));
  try {
    await writeFile(join(dir, 'README.md'), '# Edit\n\nTwice. Twice.\n');
    const before = await readdir(dir);
    for (const [find, count] of [['Absent text.', 0], ['Twice.', 2]]) {
      const pages = [{ source: 'README.md', route: '/docs/edit/', edits: [{ find, replace: 'New.' }] }];
      await assert.rejects(buildDocs([{ ...source, pages }], () => dir), {
        message: `docs-build: ${cases.repository}@${cases.revision}: README.md: an edit's text is found ${count} times at its pin, not once: ${find}`,
      });
    }
    assert.deepEqual(await readdir(dir), before);
    assert.equal(await readFile(join(dir, 'README.md'), 'utf8'), '# Edit\n\nTwice. Twice.\n');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the manifest refuses a page edit that is not a list of distinct exact find and replace texts', () => {
  const page = edits => [{ ...source, pages: [{ source: 'README.md', route: '/docs/edit/', edits }] }];
  const why = `docs-build: ${cases.repository}: invalid edits for README.md`;
  for (const edits of [
    null, 'find', [], {}, [null], [['a', 'b']], [{ find: 'a' }], [{ replace: 'b' }],
    [{ find: '', replace: 'b' }], [{ find: 'a', replace: 1 }], [{ find: 1, replace: 'b' }],
    [{ find: 'a', replace: 'b', extra: 'c' }], [{ find: 'a', replace: 'b' }, { find: 'a', replace: 'c' }],
  ]) assert.throws(() => checkManifest(page(edits)), { message: why }, JSON.stringify(edits));
  assert.doesNotThrow(() => checkManifest(page([{ find: 'a', replace: '' }, { find: 'b', replace: 'c' }])));
  assert.doesNotThrow(() => checkManifest(source.pages ? [source] : []));
});

test('every fenced code block renders between email_off markers with its text unchanged, and nothing outside code blocks changes', async () => {
  const article = await articleOf('docs-build-email-off-', [
    '# Run card',
    '',
    'Prose skill@0.3.0 and `inline@0.3.0` stay outside markers.',
    '',
    '```',
    'skill@0.3.0',
    'build-ticket@0.3.0',
    '```',
    '',
    '```sh',
    'echo review-pr@0.3.0',
    '```',
    '',
    '```',
    '```',
    '',
    '```',
    '<!--/email_off-->',
    '```',
    '',
    '> ```',
    '> quoted@0.3.0',
    '> ```',
    '',
    '- Keep list@0.3.0 plain.',
  ]);
  const expectedArticle = [
    '<h1 id="run-card">Run card</h1>',
    '<p>Prose skill@0.3.0 and <code>inline@0.3.0</code> stay outside markers.</p>',
    '<!--email_off--><pre tabindex="0"><code>skill@0.3.0\nbuild-ticket@0.3.0\n</code></pre><!--/email_off-->',
    '<!--email_off--><pre tabindex="0"><code class="language-sh">echo review-pr@0.3.0\n</code></pre><!--/email_off-->',
    '<!--email_off--><pre tabindex="0"><code></code></pre><!--/email_off-->',
    '<!--email_off--><pre tabindex="0"><code>&lt;!--/email_off--&gt;\n</code></pre><!--/email_off-->',
    '<blockquote><!--email_off--><pre tabindex="0"><code>quoted@0.3.0\n</code></pre><!--/email_off--></blockquote>',
    '<ul><li>Keep list@0.3.0 plain.</li></ul>',
  ].join('\n');
  assert.equal(article, expectedArticle);
  assert.equal([...article.matchAll(/<!--email_off-->/g)].length, 5);
  assert.equal([...article.matchAll(/<!--\/email_off-->/g)].length, 5);
  const rendered = renderPage('<template data-slot="docs-source"></template>\n<template data-slot="docs-article"></template>', {
    title: 'Run card',
    article,
    repository: cases.repository,
    revision: cases.revision,
    source: 'docs/run-card.md',
    edits: 0,
  });
  assert.equal([...rendered.matchAll(/<!--email_off-->/g)].length, 5);
  assert.equal([...rendered.matchAll(/<!--\/email_off-->/g)].length, 5);
  assert.match(rendered, /<p class="docs-source">From <a href="[^"]+">[^<]+<\/a> at <code>[0-9a-f]{12}<\/code><\/p>/);
});
