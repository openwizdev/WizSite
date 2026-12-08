import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, withMarket } from '../../scripts/market.mjs';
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
