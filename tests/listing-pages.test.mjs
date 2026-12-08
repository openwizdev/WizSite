import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readRegistry } from '../scripts/market.mjs';
import { launch, open, SITE } from './v2/browser.mjs';

const ROOT = new URL('../', import.meta.url);
const V3_FIXTURE = new URL('market-fixtures/v3/index.json', import.meta.url);

async function loadGenerator() {
  try {
    return await import('../scripts/listing-pages.mjs');
  } catch (error) {
    assert.fail(`missing scripts/listing-pages.mjs: ${error.message}`);
  }
}

async function loadTemplate() {
  try {
    return await readFile(new URL('market/listing.template.html', ROOT), 'utf8');
  } catch (error) {
    assert.fail(`missing market/listing.template.html: ${error.message}`);
  }
}

test('every listing in the v3 synthetic index gets a page with status, counts, links and referral label', async () => {
  const { listingPath, renderListingPage } = await loadGenerator();
  const template = await loadTemplate();
  const index = await readRegistry(V3_FIXTURE);
  const pages = new Map(index.listings.map(listing => [listingPath(listing.id), renderListingPage(template, listing, index.commit)]));

  assert.equal(pages.size, index.listings.length);
  for (const listing of index.listings) {
    const html = pages.get(`market/${listing.id}/index.html`);
    assert.ok(html, `missing page for ${listing.id}`);
    assert.match(html, new RegExp(`<h1[^>]*>${listing.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</h1>`));
    assert.ok(html.includes(listing.summary), `${listing.id} missing summary`);
  }

  const unverified = pages.get('market/unverified-driver/index.html');
  assert.ok(unverified.includes('Unverified'));
  assert.ok(unverified.includes('no current receipt'));
  assert.ok(unverified.includes('2026-11-02'));
  assert.ok(unverified.includes('Receipt unavailable'));
  assert.ok(unverified.includes('10000 installs'));
  assert.ok(unverified.includes('100% success rate'));

  const experimental = pages.get('market/experimental-skill/index.html');
  assert.ok(experimental.includes('Experimental'));
  assert.ok(experimental.includes('Result: regression failed'));
  assert.ok(experimental.includes('Success rate unavailable'));

  const listed = pages.get('market/listed-driver/index.html');
  assert.ok(listed.includes('Referral'));
  assert.ok(listed.includes('https://example.com/refer'));
  assert.ok(listed.includes('50% success rate'));
  assert.ok(listed.includes('5 installs'));
});

test('a driver page links its repository, release and receipt at WizMarket index commit', async () => {
  const { renderListingPage } = await loadGenerator();
  const template = await loadTemplate();
  const index = await readRegistry(V3_FIXTURE);
  const driver = index.listings.find(item => item.id === 'verified-pinned');
  const html = renderListingPage(template, driver, index.commit);

  assert.ok(html.includes('href="https://github.com/example-owner/verified-pinned"'));
  assert.ok(html.includes('href="https://github.com/example-owner/verified-pinned/releases/tag/v1.0.0"'));
  assert.ok(html.includes(`href="https://github.com/openwizdev/WizMarket/blob/${index.commit}/receipts/verified-pinned/2026-11-01-aaaaaaaaaaaa.txt"`));
  assert.ok(html.includes('2026-11-01'));
  assert.ok(html.includes('90% success rate'));
  assert.ok(html.includes('3 installs'));
});

test('installable listing pages wire market/copy.js and link-only listings show sign-up without copy button', async () => {
  const { isInstallable, renderListingPage } = await loadGenerator();
  const template = await loadTemplate();
  const index = await readRegistry(V3_FIXTURE);

  const installable = index.listings.find(item => item.id === 'verified-pinned');
  const linkOnly = index.listings.find(item => item.id === 'example-agent-cloud');
  assert.equal(isInstallable(installable), true);
  assert.equal(isInstallable(linkOnly), false);

  const installHtml = renderListingPage(template, installable, index.commit);
  assert.ok(installHtml.includes('Wiz, install verified-pinned from WizMarket'));
  assert.ok(installHtml.includes('data-wiz-copy="install-line-verified-pinned"'));
  assert.ok(installHtml.includes('aria-describedby="install-status-verified-pinned"'));
  assert.ok(installHtml.includes('/market/copy.js'));

  const linkOnlyHtml = renderListingPage(template, linkOnly, index.commit);
  assert.ok(!linkOnlyHtml.includes('data-wiz-copy='));
  assert.ok(linkOnlyHtml.includes('href="https://example.com/agent-cloud"'));
  assert.ok(linkOnlyHtml.includes('Sign up'));
});

test('incomplete or duplicate input refuses before writing and preserves existing unrelated files across retry', async () => {
  const { writeListingPages } = await loadGenerator();
  const template = await loadTemplate();
  const index = await readRegistry(V3_FIXTURE);
  const work = await mkdtemp(join(tmpdir(), 'wizsite-listing-'));
  try {
    const keep = join(work, 'keep.txt');
    await writeFile(keep, 'unrelated-existing-data\n', 'utf8');

    const duplicated = { ...index, listings: [index.listings[0], index.listings[0]] };
    await assert.rejects(() => writeListingPages(work, duplicated, template), /duplicate listing id/i);
    assert.equal(await readFile(keep, 'utf8'), 'unrelated-existing-data\n');

    const incomplete = { commit: 'not-a-commit', listings: index.listings };
    await assert.rejects(() => writeListingPages(work, incomplete, template), /commit/i);
    assert.equal(await readFile(keep, 'utf8'), 'unrelated-existing-data\n');

    const written = await writeListingPages(work, index, template);
    assert.equal(written.length, index.listings.length);
    assert.equal(await readFile(keep, 'utf8'), 'unrelated-existing-data\n');
    const saved = await readFile(join(work, 'market/verified-pinned/index.html'), 'utf8');
    assert.ok(saved.includes('Verified pinned driver'));
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('rendered listing page copies the exact install line via market/copy.js and has no sideways scroll at 390px or 1440px', async () => {
  const { renderListingPage } = await loadGenerator();
  const template = await loadTemplate();
  const index = await readRegistry(V3_FIXTURE);
  const driver = index.listings.find(item => item.id === 'verified-pinned');
  const html = renderListingPage(template, driver, index.commit);
  const tokensCss = await readFile(new URL('tokens.css', ROOT));
  const siteCss = await readFile(new URL('site.css', ROOT));
  const marketCss = await readFile(new URL('market/market.css', ROOT));
  const copyJs = await readFile(new URL('market/copy.js', ROOT));

  const browser = await launch();
  try {
    const page = await open(browser, {
      violations: [],
      async answer({ url }) {
        if (url === `${SITE}/market/verified-pinned/`) return { status: 200, raw: Buffer.from(html, 'utf8'), type: 'html' };
        if (url === `${SITE}/tokens.css`) return { status: 200, raw: tokensCss, type: 'css' };
        if (url === `${SITE}/site.css`) return { status: 200, raw: siteCss, type: 'css' };
        if (url === `${SITE}/market/market.css`) return { status: 200, raw: marketCss, type: 'css' };
        if (url === `${SITE}/market/copy.js`) return { status: 200, raw: copyJs, type: 'js' };
        return { status: 200, raw: Buffer.from('', 'utf8'), type: 'js' };
      },
    });
    try {
      await page.size(390, 844, true);
      await page.go(`${SITE}/market/verified-pinned/`);
      await page.until("document.readyState === 'complete' && !!document.querySelector('button[data-wiz-copy]')", 'listing page');

      const phone = await page.run(`(async () => {
        const writes = [];
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: async text => { writes.push(text); } },
        });
        const button = document.querySelector('button[data-wiz-copy]');
        button.click();
        await Promise.resolve();
        const status = document.getElementById(button.getAttribute('aria-describedby')).textContent;
        return {
          writes,
          status,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        };
      })()`);

      assert.deepEqual(phone.writes, ['Wiz, install verified-pinned from WizMarket']);
      assert.equal(phone.status, 'Paste this into your Wiz chat.');
      assert.equal(phone.innerWidth, 390, 'the 390px viewport must not widen to fit the page');
      assert.ok(phone.scrollWidth <= 390, `390px sideways scroll: ${phone.scrollWidth} > 390`);

      await page.size(1440, 900, false);
      const desktop = await page.run('({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })');
      assert.ok(desktop.scrollWidth <= desktop.innerWidth, `1440px sideways scroll: ${desktop.scrollWidth} > ${desktop.innerWidth}`);
    } finally {
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test('check_listing_pages rejects a missing listing page, a wrong-commit receipt link, or a missing Install in Wiz button', async () => {
  const { writeListingPages } = await loadGenerator();
  const template = await loadTemplate();
  const index = await readRegistry(V3_FIXTURE);
  const work = await mkdtemp(join(tmpdir(), 'wizsite-listing-check-'));
  try {
    const hashed = {
      'tokens.css': 'tokens.1111111111.css',
      'site.css': 'site.2222222222.css',
      'market/market.css': 'market/market.3333333333.css',
      'market/copy.js': 'market/copy.4444444444.js',
      'site.js': 'site.5555555555.js',
      'vendor/gsap-3.15.1.min.js': 'vendor/gsap-3.15.1.min.6666666666.js',
      'fonts/Geist-var.woff2': 'fonts/Geist-var.7777777777.woff2',
      'fonts/GeistMono-var.woff2': 'fonts/GeistMono-var.8888888888.woff2',
    };
    let hashedTemplate = template;
    for (const [plain, fp] of Object.entries(hashed)) hashedTemplate = hashedTemplate.replaceAll(`"/${plain}"`, `"/${fp}"`);
    await writeListingPages(work, index, hashedTemplate);
    for (const listing of index.listings) {
      const p = join(work, `market/${listing.id}/index.html`);
      const text = (await readFile(p, 'utf8')).replace('"/market/copy.js"', `/${hashed['market/copy.js']}`.replace(/^/, '"').concat('"'));
      await writeFile(p, text, 'utf8');
    }
    const probe = expected => {
      const result = execFileSync('python3', ['-B', '-c', `
import json, pathlib, sys
sys.path.insert(0, 'scripts')
import check
root = pathlib.Path(sys.argv[1])
reg = pathlib.Path(sys.argv[2])
names = dict(check.FINGERPRINTS)
names.update(json.loads(sys.argv[3]))
for v in names.values():
    p = root / v
    p.parent.mkdir(parents=True, exist_ok=True)
    if not p.exists():
        p.write_text('')
for name in ('favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'market/index.html', 'index.html'):
    p = root / name
    p.parent.mkdir(parents=True, exist_ok=True)
    if not p.exists():
        p.write_text('<html></html>')
targets = {root / 'market/index.html': check.Page('<html><h3 id="tag-driver"></h3><h3 id="tag-example"></h3><h3 id="tag-examples"></h3><h3 id="tag-example-host"></h3><h3 id="tag-plugin"></h3></html>')}
for l in json.loads(reg.read_text())['listings']:
    rel = f"market/{l['id']}/index.html"
    p = root / rel
    if p.exists():
        targets[p] = check.Page(p.read_text())
try:
    check.check_listing_pages(root, reg, names, targets)
except AssertionError as exc:
    print(str(exc))
    sys.exit(0)
print('UNEXPECTED PASS')
sys.exit(1)
`, work, new URL('market-fixtures/v3/index.json', import.meta.url).pathname, JSON.stringify(hashed)], { cwd: ROOT, encoding: 'utf8' });
      assert.match(result, expected);
    };

    const verifiedFile = join(work, 'market/verified-pinned/index.html');
    const original = await readFile(verifiedFile, 'utf8');

    await writeFile(verifiedFile, original.replace(index.commit, 'e'.repeat(40)), 'utf8');
    probe(/receipt link must point at WizMarket index commit/);

    await writeFile(verifiedFile, original.replace('data-wiz-copy="install-line-verified-pinned"', 'data-other="x"'), 'utf8');
    probe(/installable listing page needs one Install in Wiz button/);

    await rm(verifiedFile);
    probe(/missing listing page: market\/verified-pinned\/index\.html/);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('every listing page, and one with long unbroken text, fits the configured 390px viewport', async () => {
  const { renderListingPage } = await loadGenerator();
  const template = await loadTemplate();
  const index = await readRegistry(V3_FIXTURE);
  const long = 'Unbrokensyntheticdrivernamewithoutanyspacesatall';
  const driver = index.listings.find(item => item.id === 'verified-pinned');
  const stretched = {
    ...driver,
    id: 'a'.repeat(40),
    name: long,
    summary: `${long}${long}`,
    publisher: long,
    plugs_into: long,
    proof: {
      ...driver.proof,
      skill: {
        check: 'python3 -I skills/example/test/test_synthetic_snapshot_commands.py',
        source: `example-owner/skills@${'c'.repeat(40)}`,
        url: `https://github.com/example-owner/skills/tree/${'c'.repeat(40)}`,
      },
    },
  };
  const pages = new Map(index.listings.map(listing => [listing.id, renderListingPage(template, listing, index.commit)]));
  pages.set(stretched.id, renderListingPage(template, stretched, index.commit));
  const styles = {
    '/tokens.css': await readFile(new URL('tokens.css', ROOT)),
    '/site.css': await readFile(new URL('site.css', ROOT)),
    '/market/market.css': await readFile(new URL('market/market.css', ROOT)),
  };

  const browser = await launch();
  try {
    const page = await open(browser, {
      violations: [],
      async answer({ url }) {
        const path = url.slice(SITE.length);
        const id = path.match(/^\/market\/([a-z0-9-]+)\/$/)?.[1];
        if (id && pages.has(id)) return { status: 200, raw: Buffer.from(pages.get(id), 'utf8'), type: 'html' };
        if (styles[path]) return { status: 200, raw: styles[path], type: 'css' };
        return { status: 200, raw: Buffer.from('', 'utf8'), type: 'js' };
      },
    });
    try {
      await page.size(390, 844, true);
      const widths = {};
      for (const id of pages.keys()) {
        await page.go(`${SITE}/market/${id}/`);
        await page.until("document.readyState === 'complete' && !!document.querySelector('main h1')", `listing page ${id}`);
        widths[id] = await page.run('({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })');
      }
      assert.equal(Object.keys(widths).length, index.listings.length + 1);
      const wide = Object.entries(widths)
        .filter(([, { scrollWidth, innerWidth }]) => innerWidth !== 390 || scrollWidth > 390)
        .map(([id, { scrollWidth, innerWidth }]) => `${id}: scrollWidth ${scrollWidth}, innerWidth ${innerWidth}`);
      assert.deepEqual(wide, []);
    } finally {
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test('a link-only listing with a referral points Sign up at its own URL and shows the referral once, labelled', async () => {
  const { renderListingPage } = await loadGenerator();
  const template = await loadTemplate();
  const index = await readRegistry(V3_FIXTURE);
  const cloud = index.listings.find(item => item.id === 'example-agent-cloud');
  const referral = { label: 'referral', vendor: 'Example Cloud', url: 'https://example.com/agent-cloud-referral' };
  const html = renderListingPage(template, { ...cloud, referral }, index.commit);

  const anchors = [...html.matchAll(/<a href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map(([, href, text]) => ({ href, text }));
  assert.deepEqual(anchors.filter(a => a.text === 'Sign up'), [{ href: cloud.url, text: 'Sign up' }]);
  assert.deepEqual(anchors.filter(a => a.href === referral.url), [{ href: referral.url, text: 'Example Cloud' }]);
  const badged = html.match(/<p class="market-status"><span class="market-badge">Referral<\/span> <a href="([^"]*)"/);
  assert.equal(badged?.[1], referral.url);
});
