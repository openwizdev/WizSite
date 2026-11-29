import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdtemp, readdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { loadShareImages } from '../scripts/og-images.mjs';
import { pageFile, site, siteRegistry } from '../scripts/registry.mjs';

const dist = new URL('../dist/', import.meta.url);
const run = promisify(execFile);
const escape = text => text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

test('every indexable page exports a distinct 1200 × 630 share image with its own title', async () => {
  const urls = new Set();
  const pixels = new Set();
  for (const page of siteRegistry().values()) {
    if (!page.indexable) continue;
    const head = (await readFile(new URL(pageFile(page.path), dist), 'utf8')).split('</head>')[0];
    const url = head.match(/<meta property="og:image" content="([^"]+)">/)?.[1];
    assert.ok(url?.startsWith(site + 'brand/og/'), `${page.path} has no dedicated share image`);
    assert.ok(!urls.has(url), `${page.path} reuses a share image URL`);
    urls.add(url);
    assert.ok(head.includes(`<meta property="og:image:alt" content="${escape(page.title)}">`));
    assert.ok(head.includes(`<meta name="twitter:image" content="${url}">`));
    const png = await readFile(new URL(new URL(url).pathname.slice(1), dist));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 630);
    const digest = createHash('sha256').update(png).digest('hex');
    assert.ok(!pixels.has(digest), `${page.path} reuses share image pixels`);
    pixels.add(digest);
  }
  assert.ok(urls.size > 1);
});

test('a title or section edit on an existing route requires a new card', async () => {
  const registry = siteRegistry();
  const home = registry.get('/');
  for (const edit of [{ title: 'A new home title | OpenWiz' }, { section: 'answers' }]) {
    const edited = new Map([['/', { ...home, ...edit }],
      ...[...registry.values()].filter(page => page.path !== '/').map(page => [page.path, page])]);
    await assert.rejects(loadShareImages(edited), /index\.html: stale share images/);
  }
});

test('a missing card leaves the existing export intact and the build can be retried', async t => {
  const root = new URL('../', import.meta.url);
  const folder = await mkdtemp(join(tmpdir(), 'share-image-build-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const fixture = pathToFileURL(folder + '/');
  const copy = new Set(['brand', 'build.mjs', 'scripts']);
  for (const name of await readdir(root)) {
    if (name === '.git' || name === 'dist') continue;
    const source = new URL(name, root);
    const target = new URL(name, fixture);
    if (copy.has(name)) await cp(source, target, { recursive: true });
    else await symlink(fileURLToPath(source), target);
  }

  const runBuild = () => run(process.execPath, ['build.mjs'], { cwd: folder });
  await runBuild();
  const index = new URL('dist/index.html', fixture);
  const before = await readFile(index, 'utf8');
  const url = before.match(/<meta property="og:image" content="([^"]+)">/)[1];
  const file = new URL(url).pathname.slice(1);
  const source = new URL(file, fixture);
  const exported = new URL('dist/' + file, fixture);
  const pixels = await readFile(exported);
  const backup = new URL('card.saved', fixture);
  const unrelated = new URL('brand/og/keep.txt', fixture);
  await writeFile(unrelated, 'keep this file');
  await rename(source, backup);

  await assert.rejects(runBuild(), { stderr: /ENOENT.*brand\/og\/cards/ });
  assert.equal(await readFile(index, 'utf8'), before);
  assert.deepEqual(await readFile(exported), pixels);
  assert.equal(await readFile(unrelated, 'utf8'), 'keep this file');

  await rename(backup, source);
  await runBuild();
  assert.equal(await readFile(index, 'utf8'), before);
  assert.deepEqual(await readFile(exported), pixels);
  assert.equal(await readFile(unrelated, 'utf8'), 'keep this file');
});
