import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withMetadata } from '../scripts/discovery.mjs';
import { siteRegistry } from '../scripts/registry.mjs';
import { sitemapFiles } from '../scripts/sitemap.mjs';

const home = { name: 'Home', path: '/' };
const page = (path, name, lastmod = '2026-11-20') => ({
  path,
  title: `${name} — OpenWiz`,
  description: `Synthetic documentation for ${name}.`,
  breadcrumbs: [home, { name, path }],
  section: 'docs',
  lastmod,
  indexable: true,
});

test('registered docs receive metadata, breadcrumbs and a section sitemap with the newest date', () => {
  const registry = siteRegistry();
  const docs = page('/docs/', 'Docs', '2026-11-22');
  const guide = page('/docs/example/', 'Example');
  guide.breadcrumbs.splice(1, 0, docs.breadcrumbs.at(-1));
  registry.register([docs, guide]);
  const html = withMetadata('docs/example/index.html', registry.get(guide.path),
    '<head><template data-slot="page-metadata"></template></head>');
  assert.match(html, /<title>Example — OpenWiz<\/title>/);
  assert.match(html, /rel="canonical" href="https:\/\/openwiz\.dev\/docs\/example\/"/);
  assert.deepEqual([...html.matchAll(/property="https:\/\/schema\.org\/item" resource="([^"]+)"/g)].map(match => match[1]),
    ['https://openwiz.dev/', 'https://openwiz.dev/docs/', 'https://openwiz.dev/docs/example/']);
  const files = sitemapFiles(registry);
  assert.match(files['sitemap.xml'], /<loc>https:\/\/openwiz\.dev\/sitemaps\/docs\.xml<\/loc><lastmod>2026-11-22<\/lastmod>/);
  assert.deepEqual([...files['sitemaps/docs.xml'].matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]),
    ['https://openwiz.dev/docs/', 'https://openwiz.dev/docs/example/']);
});

test('sitemap generation rejects a breadcrumb to an unregistered page', () => {
  const registry = siteRegistry();
  const guide = page('/docs/example/', 'Example');
  guide.breadcrumbs.splice(1, 0, { name: 'Docs', path: '/docs/' });
  registry.register([guide]);
  assert.throws(() => sitemapFiles(registry), /breadcrumb page \/docs\/ is not registered/);
});

test('only a noindex page can register a standalone HTML file', () => {
  const registry = siteRegistry();
  const entry = page('/docs/example.html', 'Example');
  assert.throws(() => registry.register([entry]), /indexable paths must end in/);
  registry.register([{ ...entry, indexable: false }]);
  assert.equal(sitemapFiles(registry)['sitemaps/docs.xml'], undefined);
});
