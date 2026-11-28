import { sections, site } from './registry.mjs';

const namespace = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const xml = (tag, entries) => [
  '<?xml version="1.0" encoding="UTF-8"?>', `<${tag} xmlns="${namespace}">`,
  ...entries, `</${tag}>`, '',
].join('\n');

export function sitemapFiles(registry) {
  const bySection = new Map(sections.map(section => [section, []]));
  for (const entry of registry.values()) {
    for (const { path } of entry.breadcrumbs) {
      if (path !== '/' && !registry.get(path)) throw new Error(`${entry.path}: breadcrumb page ${path} is not registered`);
    }
    if (entry.indexable) bySection.get(entry.section).push(entry);
  }
  const files = {};
  const index = [];
  for (const [section, entries] of bySection) {
    if (entries.length === 0) continue;
    const file = `sitemaps/${section}.xml`;
    if (entries.length > 50_000) throw new Error(`The ${section} sitemap has more than 50,000 URLs`);
    files[file] = xml('urlset', entries.map(({ path, lastmod }) =>
      `  <url><loc>${new URL(path, site).href}</loc><lastmod>${lastmod}</lastmod></url>`));
    const newest = entries.map(entry => entry.lastmod).sort().at(-1);
    index.push(`  <sitemap><loc>${site}${file}</loc><lastmod>${newest}</lastmod></sitemap>`);
  }
  files['sitemap.xml'] = xml('sitemapindex', index);
  return files;
}
