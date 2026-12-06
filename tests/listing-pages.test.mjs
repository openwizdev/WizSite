import assert from 'node:assert/strict';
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
      await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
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
      assert.ok(phone.scrollWidth <= phone.innerWidth, `390px sideways scroll: ${phone.scrollWidth} > ${phone.innerWidth}`);

      await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      const desktop = await page.run('({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })');
      assert.ok(desktop.scrollWidth <= desktop.innerWidth, `1440px sideways scroll: ${desktop.scrollWidth} > ${desktop.innerWidth}`);
    } finally {
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
