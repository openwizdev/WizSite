import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { installSwitch, readReleases, render, summary, withReleases } from './scripts/changelog.mjs';
import { FEED_PATH, renderFeed } from './scripts/changelog-feed.mjs';
import { readRegistry, render as renderMarket, summary as marketSummary, withMarket } from './scripts/market.mjs';
import { listingPath, renderListingPage } from './scripts/listing-pages.mjs';
import { readReach, render as renderReach, summary as reachSummary, withReach } from './scripts/reach.mjs';
import { fill } from './scripts/release.mjs';
import { readDrivers, withDrivers } from './scripts/drivers.mjs';
import { aboutPage, crawlerFiles, faqPage, guidePage, withMetadata } from './scripts/discovery.mjs';
import { mirrorPath, toMarkdown } from './scripts/mirrors.mjs';
import { withCheckout } from './scripts/pricing.mjs';
import { PAGE as countersPage, readDaily, render as renderCounters, summary as countersSummary, withCounters } from './scripts/counters.mjs';
import { pageFile, site, siteRegistry } from './scripts/registry.mjs';
import { sitemapFiles } from './scripts/sitemap.mjs';
import { loadShareImages, withShareImage } from './scripts/og-images.mjs';
import { buildDocs, pageFile as docsPageFile, readManifest as readDocsSources, renderPage as renderDocsPage, saveCheckout } from './scripts/docs-build.mjs';

import { answerPath, readAnswers, relatedQuestions, renderAnswer } from './scripts/answers.mjs';

const root = new URL('./', import.meta.url);
const output = new URL('dist/', root);
const answers = readAnswers();
const pageRegistry = siteRegistry(answers);
const answerTemplate = await readFile(new URL('answers/answer.template.html', root), 'utf8');
const answerPages = new Map(answers.map(answer => [answerPath(answer), renderAnswer(answerTemplate, answer, site)]));
const answerEntries = [...answerPages.keys()].map(path => pageRegistry.get(path));
const vendor = ['vendor/gsap-3.15.1.min.js', 'vendor/GSAP-LICENSE.txt', 'vendor/LOBE-ICONS-LICENSE.txt', 'vendor/LUCIDE-LICENSE.txt'];
const art = (await readdir(new URL('art/', root))).filter(name => /\.(webp|avif)$/.test(name)).sort().map(name => `art/${name}`);
const driverLogos = ['drivers/logos/boat-dev.svg', 'drivers/logos/cloudroom.png', 'drivers/logos/monitor.svg', 'drivers/logos/amp.svg', 'drivers/logos/antigravity.svg', 'drivers/logos/augment.svg', 'drivers/logos/capy.svg', 'drivers/logos/cline.svg', 'drivers/logos/conductor.svg', 'drivers/logos/crush.png', 'drivers/logos/cursor.svg', 'drivers/logos/devin.svg', 'drivers/logos/factory.svg', 'drivers/logos/gemini-cli.svg', 'drivers/logos/goose.png', 'drivers/logos/hermes.png', 'drivers/logos/kilo-code.svg', 'drivers/logos/kimi-code.svg', 'drivers/logos/kiro.svg', 'drivers/logos/ona.svg', 'drivers/logos/openclaw.svg', 'drivers/logos/opencode.svg', 'drivers/logos/openhands.svg', 'drivers/logos/pane.svg', 'drivers/logos/pi.svg', 'drivers/logos/qwen-code.svg', 'drivers/logos/sculptor.svg', 'drivers/logos/tembo.svg', 'drivers/logos/warp.svg'];
async function readLandingState() {
  let release;
  try {
    release = JSON.parse(await readFile(new URL('release.json', root), 'utf8'));
  } catch {
    throw new Error('release.json: could not read the landing switch');
  }
  if (!release || typeof release !== 'object' || Array.isArray(release)) {
    throw new Error('release.json: expected an object');
  }
  if (!Object.hasOwn(release, 'landing')) return 'off';
  if (release.landing === 'on' || release.landing === 'off') return release.landing;
  throw new Error('release.json: landing must be on or off');
}
const landingSource = fill(await readFile(new URL('index.html', root), 'utf8'));
const landingState = await readLandingState();
const heroVersions = /^(    <div class="hero-copy">[\s\S]*?)    <template data-landing="0\.2\.0">\n([\s\S]*?)    <\/template>\n/gm;
if ([...landingSource.matchAll(heroVersions)].length !== 1) throw new Error('index.html: expected one landing switch template');
const installState = installSwitch(landingSource);
const landing = landingSource.replace(heroVersions, (_, current, shipped) => landingState === 'on'
  ? shipped.replace('<div class="install-box">', () => `<div class="install-box" data-install="${installState}">`)
  : current);
const topBar = landing.match(/<header class="landing-nav [^"]*">[\s\S]*?<\/header>/)[0];
const live = installSwitch(landing) === 'live';
const install = live ? 'Paste this line into your coding agent.' : 'Public installation is coming soon. This is the line to paste into your coding agent when it is available.';
const cta = await readFile(new URL('header-cta.html', root), 'utf8');
const withCta = html => {
  const bar = '  </nav>\n</header>';
  if (html.split(bar).length !== 2) throw new Error('a site page needs exactly one top bar');
  return html.replace(bar, cta + bar);
};
const footer = await readFile(new URL('footer.html', root), 'utf8');
const withFooter = html => {
  const slot = '<template data-slot="footer"></template>\n';
  if (html.split(slot).length !== 2) throw new Error('a site page needs exactly one footer slot');
  return html.replace(slot, footer);
};
const faq = fill(await readFile(new URL('faq.html', root), 'utf8'));
const faqTop = faq.replace(/<(\/?)h2\b/g, '<$1h1').replace(/<(\/?)h3\b/g, '<$1h2');
const withFaq = html => html.replace('<template data-slot="faq"></template>\n', faq).replace('<template data-slot="faq-h1"></template>\n', faqTop);
const appFolder = async folder => (await readdir(new URL(`${folder}/`, root)).catch(() => [])).filter(name => /\.(js|css)$/.test(name)).sort().map(name => `${folder}/${name}`);
const app = ['app/ember.css', 'app/data.js', 'app/records.js', 'app/ui.js', ...await appFolder('app/pages'), ...await appFolder('app/cards'), 'app/palette.js', 'app/shell.js'];
const npmHashed = { 'vendor/gsap-3.15.1.min.js': 'node_modules/gsap/dist/gsap.min.js' };
const npmVendor = { 'app/vendor/dagre-3.1.3.min.js': 'node_modules/@dagrejs/dagre/dist/dagre.min.js', 'app/vendor/dagre-LICENSE.txt': 'node_modules/@dagrejs/dagre/LICENSE' };
const fonts = ['fonts/Geist-var.woff2', 'fonts/GeistMono-var.woff2'];
const loader = ['wiz-loader/wiz-loader.css', 'wiz-loader/wiz-loader.js'];
const hashed = ['tokens.css', 'site.css', 'changelog/changelog.css', 'market/market.css', 'market/market.js', 'book/book.css', 'book/book.js', 'docs-site/docs.css', 'market/copy.js', ...loader, 'site.js', 'faq.js', vendor[0], ...app];
const brand = ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'brand/openwiz-lockup.svg', 'brand/og.png'];
const appBrand = ['app/mark.svg', 'app/icon.svg', 'app/icon.ico', 'app/icon-180.png', 'app/icon-light.svg', 'app/icon-light-180.png', 'app/icon-light-192.png', 'app/icon-light-512.png', 'app/wiz-reviewer.svg'];
const clips = (await readdir(new URL('clips/', root)).catch(() => [])).filter(name => /\.mp4$/.test(name)).sort().map(name => `clips/${name}`);
const sprites = (await readdir(new URL('art/wiz/', root))).map(name => `art/wiz/${name}`);
if (sprites.length !== 6 || sprites.some(path => !/^art\/wiz\/wiz-(blue|cream|crimson|emerald|purple|terracotta)-cut\.webp$/.test(path))) {
  throw new Error('Expected the six market sprites in art/wiz/');
}
const files = [...sprites, 'market/featured.json', 'market/registry.json', '_headers', '.well-known/security.txt', 'c76a1a01e62d088edd3789d30d6a4d29.txt', 'app/manifest.webmanifest', ...appBrand, ...art, ...driverLogos, 'art/todo-spec.mp4', 'art/todo-spec.vtt', 'art/launch-video.mp4', 'art/launch-video.vtt', ...vendor.slice(1), ...brand, 'fonts/OFL.txt', ...clips];
const skill = fill(await readFile(new URL('SKILL.md', root), 'utf8'));
const releases = await readReleases();
const feed = renderFeed(releases, live);
console.log(`Changelog releases: ${summary(releases, live)}`);
const registry = await readRegistry();
const featured = await readFile(new URL('market/featured.json', root), 'utf8');
let picks;
try { picks = JSON.parse(featured); } catch { throw new Error('Invalid market/featured.json'); }
const marketSection = renderMarket(registry, picks);
const drivers = await readDrivers();
console.log(`Market: ${marketSummary(registry)}`);
const reach = await readReach();
console.log(`Reach: ${reachSummary(reach)}`);
const counters = await readDaily();
console.log(countersSummary(counters));
const shareImages = await loadShareImages(pageRegistry);
const COMMIT_SHA = /^[0-9a-f]{40}$/;
const readDeployCommit = () => {
  const envSha = (process.env.CF_PAGES_COMMIT_SHA ?? '').trim().toLowerCase();
  if (envSha) {
    if (!COMMIT_SHA.test(envSha)) throw new Error('CF_PAGES_COMMIT_SHA: expected a 40-character hex commit SHA');
    return envSha;
  }
  try {
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().toLowerCase();
    if (COMMIT_SHA.test(head)) return head;
  } catch {}
  const ghSha = (process.env.GITHUB_SHA ?? '').trim().toLowerCase();
  if (COMMIT_SHA.test(ghSha)) return ghSha;
  return '0'.repeat(40);
};
const deployCommit = readDeployCommit();
await rm(output, { recursive: true, force: true });
let publicFiles = files.length;
const put = async (name, data) => {
  const target = new URL(name, output);
  await mkdir(new URL('./', target), { recursive: true });
  await writeFile(target, data);
  publicFiles += 1;
};
const names = {};
for (const file of fonts) {
  const data = await readFile(new URL(file, root));
  const hash = createHash('sha256').update(data).digest('hex').slice(0, 10);
  names[file] = file.replace(/\.woff2$/, `.${hash}.woff2`);
  await put(names[file], data);
}
const videoPlayback = await readFile(new URL('video-playback.js', root));
for (const file of hashed) {
  let data = await readFile(new URL(npmHashed[file] ?? file, root));
  if (file === 'site.js' || file === 'app/cards/spec.js') data = Buffer.concat([data, videoPlayback]);
  if (file.endsWith('.css')) {
    let text = data.toString('utf8');
    for (const font of fonts) text = text.replaceAll(`'/${font}'`, `'/${names[font]}'`).replaceAll(`"/${font}"`, `"/${names[font]}"`);
    data = Buffer.from(text, 'utf8');
  }
  const hash = createHash('sha256').update(data).digest('hex').slice(0, 10);
  names[file] = file.replace(/\.(css|js)$/, `.${hash}.$1`);
  await put(names[file], data);
}
let about, guide;
const pages = [...pageRegistry.values()];
const mirrors = new Map();
for (const entry of pages) {
  const page = pageFile(entry.path);
  let html = page === 'index.html' ? landing : answerPages.get(entry.path);
  html ??= fill(await readFile(new URL(page, root), 'utf8'));
  if (page === guidePage || page === faqPage) {
    html = html.replace('<template data-slot="related-questions"></template>', () => relatedQuestions(answerEntries, page === faqPage));
  }
  if (entry.section === 'answers' || page === aboutPage || page === guidePage || page === '404.html' || page === countersPage || page === 'book/index.html') {
    html = html.replace('<template data-slot="top-bar"></template>', () => topBar);
  }
  if (page === guidePage) guide = html;
  if (page === aboutPage) {
    html = html.replace('<template data-slot="install-instructions"></template>', `<p>${install}</p>`);
    about = html;
  }
  html = withMetadata(page, entry, html, faq);
  const shareImage = shareImages.get(entry.path);
  if (shareImage) html = withShareImage(html, entry.title, shareImage.file);
  for (const [file, name] of Object.entries(names)) html = html.replaceAll(`"/${file}"`, `"/${name}"`);
  if (page !== 'app/index.html') html = withFaq(withFooter(withCta(html)));
  if (page === 'index.html') html = withReach(html, renderReach(reach, registry));
  if (page === 'changelog/index.html') html = withReleases(html, render(releases, live));
  if (page === 'market/index.html') html = withMarket(html, marketSection);
  if (page === 'drivers/index.html') html = withDrivers(html, drivers);
  if (page === 'pricing/index.html') html = withCheckout(html);
  if (page === countersPage) html = withCounters(html, renderCounters(counters));
  await put(page, html);
  if (entry.indexable) {
    const markdown = toMarkdown(html, new URL(entry.path, site).href);
    mirrors.set(page, markdown);
    await put(mirrorPath(page), markdown);
  }
}
for (const { file, bytes } of shareImages.values()) await put(file, bytes);
const listingTemplate = await readFile(new URL('market/listing.template.html', root), 'utf8');
for (const listing of registry.listings) {
  let html = renderListingPage(listingTemplate, listing, registry.commit, site)
    .replace('<template data-slot="top-bar"></template>', () => topBar);
  for (const [file, name] of Object.entries(names)) html = html.replaceAll(`"/${file}"`, `"/${name}"`);
  html = withFooter(withCta(html));
  await put(listingPath(listing.id), html);
}
const discovery = { ...crawlerFiles(about, guide, mirrors, pageRegistry), ...sitemapFiles(pageRegistry), [FEED_PATH]: feed };
for (const [file, data] of Object.entries(discovery)) await put(file, data);
await put('ask-index.json', await (await import('./scripts/ask-index.mjs')).snapshotIndex(output, new URL('ask-docs/', root)));
const docsSources = await readDocsSources(new URL('scripts/docs-sources.json', root));
const docsPages = await buildDocs(docsSources, source => saveCheckout(source));
const docsTemplate = await readFile(new URL('docs-site/page.html', root), 'utf8');
for (const [route, page] of docsPages) {
  let html = renderDocsPage(docsTemplate, page).replace('<template data-slot="top-bar"></template>', () => topBar);
  for (const [file, name] of Object.entries(names)) html = html.replaceAll(`"/${file}"`, `"/${name}"`);
  await put(docsPageFile(route), withFooter(withCta(html)));
}
console.log(`Docs: ${docsPages.size} pages from ${docsSources.length} pinned sources`);
await put('SKILL.md', skill);
await put('deploy-commit.txt', `${deployCommit}\n`);
for (const [file, source] of Object.entries(npmVendor)) await put(file, await readFile(new URL(source, root)));
for (const file of files) {
  await mkdir(new URL('./', new URL(file, output)), { recursive: true });
  await copyFile(new URL(file, root), new URL(file, output));
}
await (await import('./showcase/build.mjs')).buildShowcase(put);
execFileSync('python3', ['-B', 'scripts/check.py', '--discovery-only'], { cwd: root, stdio: 'inherit' });
console.log(`Static site: ${publicFiles} public files in dist/ (${Object.values(names).join(', ')})`);
