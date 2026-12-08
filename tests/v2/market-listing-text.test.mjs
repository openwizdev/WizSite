import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndex, serialize } from '../../scripts/ask-index.mjs';
import { render, validate, withMarket } from '../../scripts/market.mjs';
import { renderListingPage } from '../../scripts/listing-pages.mjs';
import { toMarkdown } from '../../scripts/mirrors.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BANNED = 'play' + 'book';
const MARKER = 'closed' + 'wiz';
const COMMIT = 'a'.repeat(40);

const listing = (over = {}) => ({
  id: 'synthetic-tool',
  links: [{ label: 'Synthetic proof', url: 'https://example.com/proof' }],
  login: 'Run synthetic login once.',
  name: 'エージェント工房 Ωmega',
  plugs_into: 'OpenWiz local driver',
  publisher: 'example-publisher',
  stage: 'being-built',
  status: 'listed',
  summary: `日本語の説明 with a ${BANNED} inside;  使える${BANNED}テンプレート集です <*draft_one*>`,
  tags: ['harness', 'cli'],
  url: 'https://example.com/tool',
  ...over,
});
const index = (...listings) => ({ commit: COMMIT, contract: 'index.v1', listings });
const asciiJson = data => JSON.stringify(data).replace(/[\u007f-\uffff]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
const registry = data => JSON.stringify(data, null, 2) + '\n';
const marketPage = data => withMarket(readFileSync(join(ROOT, 'market/index.html'), 'utf8'), render(data));
const listingPage = item => renderListingPage(readFileSync(join(ROOT, 'market/listing.template.html'), 'utf8'), item, COMMIT);

const PROBE = String.raw`
import json, sys, tempfile, traceback
from pathlib import Path
sys.path.insert(0, 'scripts')
import check, font_chars

def run(case):
    with tempfile.TemporaryDirectory() as tmp:
        src, dist = Path(tmp, 'src'), Path(tmp, 'dist')
        for root, files in ((src, case.get('src', {})), (dist, case.get('dist', {}))):
            for rel, text in files.items():
                (root / rel).parent.mkdir(parents=True, exist_ok=True)
                (root / rel).write_text(text, 'utf-8')
        try:
            if case['kind'] == 'privacy':
                extra = {'registry': src / 'market/registry.json'} if 'src' in case else {}
                check.check_privacy(case['path'], case['data'].encode('utf-8'), **extra)
            elif case['kind'] == 'rendered':
                copy = check.rendered_listing_text(src / 'market/registry.json')
                assert not check.rendered_copy_banned(check.Text(case['data']), copy), 'banned word rendered'
            else:
                font_chars.check_font_chars(dist, src)
        except AssertionError as error:
            return 'fail: ' + str(error)
        except Exception:
            return 'crash: ' + traceback.format_exc(limit=1).strip().splitlines()[-1]
    return 'ok'

print(json.dumps({name: run(case) for name, case in json.load(sys.stdin).items()}))
`;

function probe(cases) {
  const out = spawnSync('python3', ['-I', '-c', PROBE], { cwd: ROOT, input: JSON.stringify(cases), encoding: 'utf8', timeout: 60_000 });
  assert.equal(out.status, 0, `probe exited ${out.status} ${out.signal ?? ''}: ${out.stderr}`);
  return JSON.parse(out.stdout);
}

const THIRD_PARTY = index(listing());
const SRC = { 'market/registry.json': registry(THIRD_PARTY) };

test('third-party listing text passes BANNED_COPY and the font subset where the market renders it', () => {
  const result = probe({
    registry: { kind: 'privacy', path: 'market/registry.json', data: registry(THIRD_PARTY) },
    market: { kind: 'privacy', path: 'dist/market/index.html', data: marketPage(THIRD_PARTY), src: SRC },
    listing: { kind: 'privacy', path: 'dist/market/synthetic-tool/index.html', data: listingPage(listing()), src: SRC },
    mirror: { kind: 'privacy', path: 'dist/market.md', data: toMarkdown(marketPage(THIRD_PARTY), 'https://openwiz.dev/market/'), src: SRC },
    ask: { kind: 'privacy', path: 'dist/ask-index.json', data: asciiJson({ chunks: [{ text: listing().summary }] }), src: SRC },
    font: { kind: 'font', src: SRC, dist: { 'market/index.html': marketPage(THIRD_PARTY) } },
  });
  assert.deepEqual(result, { registry: 'ok', market: 'ok', listing: 'ok', mirror: 'ok', ask: 'ok', font: 'ok' });
});

test('privacy markers, our own copy and other pages still fail closed', () => {
  const leaky = index(listing({ summary: `notes from ${MARKER} drafts` }));
  const masking = index(listing({ tags: ['harness', 'book', 'Ω'] }));
  const masked = marketPage(masking).replace('<!-- market:end -->', `<!-- market:end --><p>Our ${BANNED}</p>`);
  const ownCopy = marketPage(THIRD_PARTY).replace('<!-- market:start -->', `<p>Our ${BANNED} Ωmega</p><!-- market:start -->`);
  const elsewhere = `<html><body><p>${listing().summary}</p></body></html>`;
  const notListing = registry({ ...THIRD_PARTY, contract: `index.v1 ${BANNED}` });
  const unreadable = registry(THIRD_PARTY).replace('"listings"', '"listings" oops');
  const result = probe({
    registryMarker: { kind: 'privacy', path: 'market/registry.json', data: registry(leaky) },
    pageMarker: { kind: 'privacy', path: 'dist/market/synthetic-tool/index.html', data: listingPage(leaky.listings[0]), src: { 'market/registry.json': registry(leaky) } },
    ownBanned: { kind: 'privacy', path: 'dist/market/index.html', data: ownCopy, src: SRC },
    maskedBanned: { kind: 'privacy', path: 'dist/market/index.html', data: masked, src: { 'market/registry.json': registry(masking) } },
    otherPage: { kind: 'privacy', path: 'dist/index.html', data: elsewhere, src: SRC },
    notListing: { kind: 'privacy', path: 'market/registry.json', data: notListing },
    unreadable: { kind: 'privacy', path: 'market/registry.json', data: unreadable },
    unreadablePage: { kind: 'privacy', path: 'dist/market/index.html', data: marketPage(THIRD_PARTY), src: { 'market/registry.json': unreadable } },
    ownFont: { kind: 'font', src: SRC, dist: { 'market/index.html': ownCopy } },
    otherFont: { kind: 'font', src: SRC, dist: { 'index.html': elsewhere } },
  });
  assert.match(result.registryMarker, /^fail: private marker in market\/registry\.json/);
  assert.match(result.pageMarker, /^fail: private marker in dist\/market\/synthetic-tool\/index\.html/);
  assert.match(result.ownBanned, /^fail: banned word in dist\/market\/index\.html/);
  assert.match(result.maskedBanned, /^fail: banned word in dist\/market\/index\.html/);
  assert.match(result.otherPage, /^fail: banned word in dist\/index\.html/);
  assert.match(result.notListing, /^fail: banned word in market\/registry\.json/);
  assert.match(result.unreadable, /^fail: banned word in market\/registry\.json/);
  assert.match(result.unreadablePage, /^fail: banned word in dist\/market\/index\.html/);
  assert.match(result.ownFont, /^fail: character outside font subset: U\+03A9 \('Ω'\) in dist\/market\/index\.html$/);
  assert.match(result.otherFont, /^fail: character outside font subset: .*in dist\/index\.html/);
});

async function askIndex(pages) {
  const site = mkdtempSync(join(tmpdir(), 'market-listing-text-'));
  try {
    for (const [rel, html] of Object.entries(pages)) {
      mkdirSync(dirname(join(site, rel)), { recursive: true });
      writeFileSync(join(site, rel), html);
    }
    return serialize(await buildIndex({ site }));
  } finally {
    rmSync(site, { recursive: true, force: true });
  }
}

async function built(data, own = '') {
  const page = marketPage(data).replace('<!-- market:end -->', `<!-- market:end -->${own}`);
  const pages = { 'market/index.html': page };
  for (const item of data.listings) pages[`market/${item.id}/index.html`] = listingPage(item);
  return { page, pages, mirror: toMarkdown(page, 'https://openwiz.dev/market/'), ask: await askIndex(pages) };
}

const plain = { name: 'Synthetic tool', summary: 'A plain synthetic summary.' };
const SHA = 'b'.repeat(40);
const RENDERED = {
  squashed: listing(),
  quoted: listing({ ...plain, summary: ` Say "${BANNED}"  twice \\ then　${BANNED}  集 ` }),
  firstTag: listing({ ...plain, tags: [`agent-${BANNED}`, 'cli'] }),
  longTag: listing({ ...plain, tags: [`synthetic-agent${BANNED}s-catalog`] }),
  skillSource: listing({
    ...plain, tags: ['skill'], status: 'verified',
    proof: { skill: { source: `example-publisher/${BANNED}-skill@${SHA}`, check: 'synthetic check', url: `https://github.com/example-publisher/${BANNED}-skill/tree/${SHA}` } },
  }),
  linkTarget: listing({ ...plain, url: `https://Docs.Example.com/${BANNED}_(guide)` }),
};

test('listing text passes BANNED_COPY in every form the real renderers write it', async () => {
  const cases = {};
  for (const [name, item] of Object.entries(RENDERED)) {
    const data = validate({ commit: COMMIT, contract: 'listing.v1', listings: [item] });
    const src = { 'market/registry.json': registry(data) };
    const out = await built(data);
    assert.ok(out.ask.toLowerCase().includes(BANNED) || name === 'linkTarget', `${name}: the ask index holds the listing text`);
    cases[`${name} market`] = { kind: 'privacy', path: 'dist/market/index.html', data: out.page, src };
    cases[`${name} listing`] = { kind: 'privacy', path: `dist/market/${item.id}/index.html`, data: out.pages[`market/${item.id}/index.html`], src };
    cases[`${name} mirror`] = { kind: 'privacy', path: 'dist/market.md', data: out.mirror, src };
    cases[`${name} full`] = { kind: 'privacy', path: 'dist/llms-full.txt', data: `# OpenWiz\n\n${out.mirror}`, src };
    cases[`${name} ask`] = { kind: 'privacy', path: 'dist/ask-index.json', data: out.ask, src };
    cases[`${name} rendered`] = { kind: 'rendered', data: out.page, src };
  }
  const result = probe(cases);
  assert.deepEqual(result, Object.fromEntries(Object.keys(cases).map(name => [name, 'ok'])));
});

test('our own copy still fails in every rendered form, and a malformed registry exempts nothing', async () => {
  const data = validate({ commit: COMMIT, contract: 'listing.v1', listings: [RENDERED.firstTag] });
  const src = { 'market/registry.json': registry(data) };
  const out = await built(data, `<p>Our  "${BANNED}"</p>`);
  const notAList = registry({ commit: COMMIT, contract: 'listing.v1', listings: { note: `a ${BANNED}` } });
  const result = probe({
    ownMirror: { kind: 'privacy', path: 'dist/market.md', data: out.mirror, src },
    ownAsk: { kind: 'privacy', path: 'dist/ask-index.json', data: out.ask, src },
    ownRendered: { kind: 'rendered', data: out.page, src },
    notAList: { kind: 'privacy', path: 'market/registry.json', data: notAList },
    notAListPage: { kind: 'privacy', path: 'dist/market/index.html', data: marketPage(THIRD_PARTY), src: { 'market/registry.json': notAList } },
  });
  assert.deepEqual(result, {
    ownMirror: 'fail: banned word in dist/market.md',
    ownAsk: 'fail: banned word in dist/ask-index.json',
    ownRendered: 'fail: banned word rendered',
    notAList: 'fail: banned word in market/registry.json',
    notAListPage: 'fail: banned word in dist/market/index.html',
  });
});
