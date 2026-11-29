import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { pageFile, site, siteRegistry } from '../scripts/registry.mjs';

const dist = new URL('../dist/', import.meta.url);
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
