import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { test } from 'node:test';
import { launch, open, SITE } from './v2/browser.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const V3_FIXTURE = join(ROOT, 'tests/market-fixtures/v3/index.json');
const TYPES = { '.html': 'html', '.css': 'css', '.js': 'js', '.svg': 'svg', '.png': 'png', '.ico': 'ico', '.woff2': 'woff2', '.json': 'json' };

function makeSiteCopy() {
  const dir = mkdtempSync(join(tmpdir(), 'wizsite-market-page-'));
  cpSync(ROOT, dir, {
    recursive: true,
    filter: src => !src.startsWith(join(ROOT, '.git')) && !src.startsWith(join(ROOT, 'dist')) && !src.startsWith(join(ROOT, 'node_modules')),
  });
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  return dir;
}

function runBuild(dir, registryText) {
  if (registryText !== undefined) writeFileSync(join(dir, 'market/registry.json'), registryText, 'utf8');
  return spawnSync(process.execPath, ['build.mjs'], { cwd: dir, encoding: 'utf8', timeout: 60_000 });
}

function runCheckSite(dir) {
  return spawnSync('python3', [
    '-B', '-c',
    'import sys; sys.path.insert(0, "scripts"); from pathlib import Path; from check import check_site; check_site(Path("dist").resolve(), Path("market/registry.json"))',
  ], { cwd: dir, encoding: 'utf8', timeout: 60_000 });
}

function syntheticPacketIndex() {
  const base = JSON.parse(readFileSync(V3_FIXTURE, 'utf8'));
  const commit = base.commit;
  const extra = [
    {
      id: 'lantern-workspace',
      contract: 'listing.v3',
      name: 'Lantern Workspace Synchronization and Receipt Archive',
      summary: 'A synthetic verified driver with zero installs and two factories.',
      tags: ['driver', 'workspace'],
      url: 'https://example.com/lantern-workspace',
      plugs_into: 'The OpenWiz driver interface',
      publisher: 'example-publisher',
      stage: 'available',
      status: 'verified',
      category: 'driver',
      rank: 4,
      counts: { installs: 0, checks_passed: 0, checks_failed: 0, factories: 2, updated: '2026-11-24' },
      proof: {
        receipt: {
          date: '2026-11-24',
          path: 'receipts/lantern-workspace/2026-11-24-aaaaaaaaaaaa.txt',
          url: `https://github.com/openwizdev/WizMarket/blob/${commit}/receipts/lantern-workspace/2026-11-24-aaaaaaaaaaaa.txt`,
        },
      },
    },
    {
      id: 'paper-relay',
      contract: 'listing.v3',
      name: 'Paper Relay',
      summary: 'A synthetic unverified driver whose receipt has expired.',
      tags: ['driver'],
      url: 'https://example.com/paper-relay',
      plugs_into: 'The OpenWiz driver interface',
      publisher: 'example-publisher',
      stage: 'available',
      status: 'unverified',
      reason: 'Receipt has expired.',
      since: '2026-11-20',
      category: 'driver',
      rank: 5,
    },
    {
      id: 'quiet-queue',
      contract: 'listing.v3',
      name: 'Quiet Queue',
      summary: 'A synthetic link-only service with a labelled referral.',
      tags: ['examples'],
      url: 'https://example.com/quiet-queue',
      plugs_into: 'OpenWiz',
      publisher: 'example-publisher',
      stage: 'available',
      status: 'listed',
      category: 'agent-cloud',
      rank: 2,
      referral: { label: 'referral', url: 'https://example.com/refer/quiet-queue', vendor: 'Quiet Queue' },
    },
  ];
  base.listings = [...base.listings, ...extra].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return base;
}

function distWorld(distDir) {
  return {
    violations: [],
    async answer({ url }) {
      if (!url.startsWith(SITE + '/')) return null;
      let rel = new URL(url).pathname.slice(1);
      if (!rel || rel.endsWith('/')) rel += 'index.html';
      const target = join(distDir, rel);
      if (!existsSync(target)) return null;
      const type = TYPES[extname(target)] ?? 'txt';
      return { status: 200, raw: readFileSync(target), type };
    },
  };
}

test('browser renders v3 cards in WizMarket rank order with honest statuses, metrics, referrals, Install in Wiz copy, and 390/1440 px fit', async t => {
  const dir = makeSiteCopy();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const packet = syntheticPacketIndex();
  const built = runBuild(dir, JSON.stringify(packet, null, 2) + '\n');
  assert.equal(built.status, 0, built.stderr);
  const checked = runCheckSite(dir);
  assert.equal(checked.status, 0, checked.stderr);

  const browser = await launch();
  try {
    const world = distWorld(join(dir, 'dist'));
    const page = await open(browser, world);
    try {
      await page.size(1440, 900, false);
      await page.go(`${SITE}/market/`);
      await page.until('document.readyState === "complete" && !!document.querySelector(".market-card")', 'market page');
      await page.run('document.fonts.ready.then(() => true)');

      const inspection = await page.run(`(() => {
    const cards = [...document.querySelectorAll('.market-cards > .market-card')];
    const byId = Object.fromEntries(cards.map(c => [c.dataset.listing, c]));
    const driverIds = new Set(['verified-pinned', 'listed-driver', 'unverified-driver', 'lantern-workspace', 'paper-relay']);
    const skillIds = new Set(['verified-skill', 'experimental-skill']);
    const cloudIds = new Set(['example-agent-cloud', 'quiet-queue']);
    const driverOrder = cards.map(c => c.dataset.listing).filter(id => driverIds.has(id));
    const skillOrder = cards.map(c => c.dataset.listing).filter(id => skillIds.has(id));
    const agentCloudOrder = cards.map(c => c.dataset.listing).filter(id => cloudIds.has(id));
    const categoriesPresent = ['verified-pinned', 'experimental-skill', 'quiet-queue'].map(id => byId[id]?.dataset.category ?? null);
    const cardData = id => {
      const el = byId[id];
      el.scrollIntoView({ block: 'center' });
      const copyBtn = el.querySelector('button[data-wiz-copy]');
      const line = copyBtn ? document.getElementById(copyBtn.dataset.wizCopy)?.textContent : null;
      const primaryLink = el.querySelector('.market-links a');
      const referral = el.querySelector('.market-referral');
      return {
        text: el.innerText.replace(/\\s+/g, ' ').trim(),
        kicker: el.querySelector('.market-kicker')?.textContent?.trim(),
        status: el.querySelector('.market-status')?.dataset.status,
        hasCopy: Boolean(copyBtn),
        copyLine: line,
        primaryLinkText: primaryLink?.textContent?.trim(),
        primaryLinkHref: primaryLink?.getAttribute('href'),
        referralText: referral?.textContent?.replace(/\\s+/g, ' ').trim() ?? null,
        referralHref: referral?.querySelector('a')?.getAttribute('href') ?? null,
      };
    };
    return {
      cookies: document.cookie,
      innerWidth1440: window.innerWidth,
      scrollWidth1440: document.documentElement.scrollWidth,
      driverOrder,
      skillOrder,
      agentCloudOrder,
      categoriesPresent,
      verifiedPinned: cardData('verified-pinned'),
      listedDriver: cardData('listed-driver'),
      unverifiedDriver: cardData('unverified-driver'),
      lantern: cardData('lantern-workspace'),
      paperRelay: cardData('paper-relay'),
      experimentalSkill: cardData('experimental-skill'),
      quietQueue: cardData('quiet-queue'),
      exampleCi: cardData('example-ci'),
      exampleCompute: cardData('example-compute'),
      exampleModelProvider: cardData('example-model-provider'),
      examplePlugin: cardData('example-plugin'),
    };
  })()`);

      assert.equal(inspection.cookies, '', 'market page must set no cookies');
      assert.equal(inspection.innerWidth1440, 1440);
      assert.ok(inspection.scrollWidth1440 <= 1440, `1440px sideways overflow: ${inspection.scrollWidth1440}`);
      assert.deepEqual(
        inspection.driverOrder,
        ['verified-pinned', 'listed-driver', 'unverified-driver', 'lantern-workspace', 'paper-relay'],
        'v3 drivers must stay in WizMarket rank order in the browser (not re-sorted by name)',
      );
      assert.deepEqual(inspection.skillOrder, ['verified-skill', 'experimental-skill']);
      assert.deepEqual(inspection.agentCloudOrder, ['example-agent-cloud', 'quiet-queue']);
      assert.deepEqual(inspection.categoriesPresent, ['driver', 'skill', 'agent-cloud']);

      assert.equal(inspection.verifiedPinned.status, 'verified');
      assert.match(inspection.verifiedPinned.text, /Verified/);
      assert.match(inspection.verifiedPinned.text, /2026-11-01/);
      assert.match(inspection.verifiedPinned.text, /3 installs/);
      assert.match(inspection.verifiedPinned.text, /90% success rate/);
      assert.match(inspection.verifiedPinned.text, /Works on 4 factories/);
      assert.equal(inspection.verifiedPinned.hasCopy, true);
      assert.equal(inspection.verifiedPinned.copyLine, 'Wiz, install verified-pinned from WizMarket');

      assert.equal(inspection.unverifiedDriver.status, 'unverified');
      assert.match(inspection.unverifiedDriver.text, /Unverified/);
      assert.match(inspection.unverifiedDriver.text, /no current receipt/);
      assert.match(inspection.unverifiedDriver.text, /Since 2026-11-02/);

      assert.equal(inspection.paperRelay.status, 'unverified');
      assert.match(inspection.paperRelay.text, /Receipt has expired\./);
      assert.match(inspection.paperRelay.text, /Since 2026-11-20/);
      assert.match(inspection.paperRelay.text, /Receipt unavailable/);

      assert.equal(inspection.lantern.status, 'verified');
      assert.match(inspection.lantern.text, /2026-11-24/);
      assert.match(inspection.lantern.text, /0 installs/);
      assert.match(inspection.lantern.text, /Success rate unavailable/);
      assert.match(inspection.lantern.text, /Works on 2 factories/);

      assert.equal(inspection.experimentalSkill.status, 'experimental');
      assert.match(inspection.experimentalSkill.text, /Experimental/);
      assert.match(inspection.experimentalSkill.text, /Result: regression failed/);
      assert.equal(inspection.experimentalSkill.hasCopy, true);
      assert.equal(inspection.experimentalSkill.copyLine, 'Wiz, install experimental-skill from WizMarket');

      assert.equal(inspection.listedDriver.referralHref, 'https://example.com/refer');
      assert.match(inspection.listedDriver.referralText ?? '', /Referral/);
      assert.match(inspection.listedDriver.text, /5 installs/);
      assert.match(inspection.listedDriver.text, /50% success rate/);
      assert.match(inspection.listedDriver.text, /Works on 2 factories/);

      for (const [label, item] of [
        ['quiet-queue', inspection.quietQueue],
        ['example-ci', inspection.exampleCi],
        ['example-compute', inspection.exampleCompute],
        ['example-model-provider', inspection.exampleModelProvider],
      ]) {
        assert.equal(item.hasCopy, false, `${label}: link-only category must not show Install in Wiz`);
        assert.equal(item.primaryLinkText, 'Sign up', `${label}: link-only category must show Sign up`);
      }
      assert.equal(inspection.quietQueue.primaryLinkHref, 'https://example.com/quiet-queue', 'Sign up opens listing.url, never unlabelled referral');
      assert.equal(inspection.quietQueue.referralHref, 'https://example.com/refer/quiet-queue');
      assert.match(inspection.quietQueue.referralText ?? '', /Referral/);
      assert.equal(inspection.examplePlugin.hasCopy, true);
      assert.equal(inspection.examplePlugin.copyLine, 'Wiz, install example-plugin from WizMarket');

      const copyResult = await page.run(`(async () => {
    const writes = [];
    const clipboard = { writeText: async text => { writes.push(text); } };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
    const btn = document.querySelector('#listing-verified-pinned button[data-wiz-copy]');
    const status = document.getElementById(btn.getAttribute('aria-describedby'));
    btn.focus();
    btn.click();
    await Promise.resolve();
    const okText = status.textContent;
    clipboard.writeText = async () => { throw new DOMException('Denied', 'NotAllowedError'); };
    btn.click();
    await Promise.resolve();
    const fallbackText = status.textContent;
    const keptFocus = document.activeElement === btn;
    return { writes, okText, fallbackText, keptFocus };
  })()`);
      assert.deepEqual(copyResult.writes, ['Wiz, install verified-pinned from WizMarket']);
      assert.equal(copyResult.okText, 'Paste this into your Wiz chat.');
      assert.equal(copyResult.fallbackText, 'Select and copy the install line, then paste it into your Wiz chat.');
      assert.equal(copyResult.keptFocus, true);

      for (const width of [390, 320]) {
        await page.size(width, 844, true);
        const mobile = await page.run(`({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      buttonHeight: document.querySelector('#listing-verified-pinned button[data-wiz-copy]').offsetHeight,
    })`);
        assert.equal(mobile.innerWidth, width, `viewport must stay ${width}px`);
        assert.ok(mobile.scrollWidth <= width, `no sideways scroll at ${width}px (got ${mobile.scrollWidth})`);
        assert.ok(mobile.buttonHeight >= 44, `Install in Wiz touch target must be >= 44px at ${width}px`);
      }
      assert.deepEqual(world.violations, [], 'no CSP violations on market page');
    } finally {
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test('swapping WizMarket ranks updates browser card order and failed duplicate-rank build preserves unrelated files for retry', async t => {
  const dir = makeSiteCopy();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const keep = join(dir, 'keep.txt');
  writeFileSync(keep, 'unrelated saved file\n', 'utf8');

  const duplicateRank = JSON.parse(readFileSync(V3_FIXTURE, 'utf8'));
  duplicateRank.listings.find(l => l.id === 'listed-driver').rank = 1;
  const failed = runBuild(dir, JSON.stringify(duplicateRank, null, 2) + '\n');
  assert.notEqual(failed.status, 0, 'duplicate rank within category must fail the build');
  assert.match(failed.stderr, /rank is repeated within the category/);
  assert.equal(readFileSync(keep, 'utf8'), 'unrelated saved file\n', 'failed build preserves unrelated files');

  const swapped = JSON.parse(readFileSync(V3_FIXTURE, 'utf8'));
  const pinned = swapped.listings.find(l => l.id === 'verified-pinned');
  const listed = swapped.listings.find(l => l.id === 'listed-driver');
  [pinned.rank, listed.rank] = [listed.rank, pinned.rank];
  const retried = runBuild(dir, JSON.stringify(swapped, null, 2) + '\n');
  assert.equal(retried.status, 0, retried.stderr);
  assert.equal(readFileSync(keep, 'utf8'), 'unrelated saved file\n');

  const browser = await launch();
  try {
    const page = await open(browser, distWorld(join(dir, 'dist')));
    try {
      await page.go(`${SITE}/market/`);
      await page.until('document.readyState === "complete" && !!document.querySelector(".market-card")', 'swapped market');
      const order = await page.run(`[...document.querySelectorAll('.market-cards > .market-card')].map(c => c.dataset.listing).filter(id => ['listed-driver', 'verified-pinned', 'unverified-driver'].includes(id))`);
      assert.deepEqual(order, ['listed-driver', 'verified-pinned', 'unverified-driver']);
    } finally {
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test('check_site fails closed on broken clipboard button associations, bad button attributes, and unfingerprinted copy.js', t => {
  const dir = makeSiteCopy();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const built = runBuild(dir, readFileSync(V3_FIXTURE, 'utf8'));
  assert.equal(built.status, 0, built.stderr);
  const baseCheck = runCheckSite(dir);
  assert.equal(baseCheck.status, 0, baseCheck.stderr);

  const marketPath = join(dir, 'dist/market/index.html');
  const original = readFileSync(marketPath, 'utf8');
  for (const [label, mutate, expected] of [
    [
      'dangling copy target',
      html => html.replace('data-wiz-copy="install-line-verified-pinned"', 'data-wiz-copy="install-line-missing"'),
      /clipboard|unexpected markup/i,
    ],
    [
      'dangling status target',
      html => html.replace('aria-describedby="install-status-verified-pinned"', 'aria-describedby="install-status-missing"'),
      /clipboard|unexpected markup/i,
    ],
    [
      'unfingerprinted copy.js',
      html => html.replace(/\/market\/copy\.[0-9a-f]+\.js/, '/market/copy.js'),
      /unfingerprinted/i,
    ],
    [
      'button onclick injection',
      html => html.replace('class="market-copy"', 'class="market-copy" onclick="alert(1)"'),
      /unexpected markup/i,
    ],
  ]) {
    writeFileSync(marketPath, mutate(original), 'utf8');
    const bad = runCheckSite(dir);
    assert.notEqual(bad.status, 0, `${label}: check_site must fail closed`);
    assert.match(bad.stderr, expected, `${label}: unexpected stderr ${bad.stderr}`);
    writeFileSync(marketPath, original, 'utf8');
  }
});
