import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest

from check import ROOT, SITE_PAGES, check_site


def node(code):
    return subprocess.run(
        ['node', '--input-type=module', '-e', code],
        cwd=ROOT, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )


class Pricing(unittest.TestCase):
    def assert_node(self, code):
        run = node(code)
        self.assertEqual(run.returncode, 0, run.stdout + run.stderr)

    def test_checkout_data(self):
        self.assert_node(r'''
import assert from 'node:assert/strict';
import { readCheckout } from './scripts/pricing.mjs';
const tiers = {
  archmage: 'https://pay.example/archmage',
  apprentice: ' https://pay.example/apprentice ',
  wizard: ' ',
};
assert.deepEqual(readCheckout(JSON.stringify(tiers)), {
  apprentice: 'https://pay.example/apprentice',
  wizard: '',
  archmage: 'https://pay.example/archmage',
});
assert.deepEqual(Object.keys(readCheckout()).sort(), ['apprentice', 'archmage', 'wizard']);
for (const bad of [1, 'http://pay.example/x', 'https://user:pass@pay.example/x', 'javascript:alert(1)', 'not a url', '//pay.example/x']) {
  for (const tier of Object.keys(tiers)) {
    assert.throws(() => readCheckout(JSON.stringify({ ...tiers, [tier]: bad })), /checkout\.json/);
  }
}
for (const bad of [{ checkoutUrl: '' }, { ...tiers, extra: '' }, { apprentice: '', wizard: '' }, [], null]) {
  assert.throws(() => readCheckout(JSON.stringify(bad)), /checkout\.json/);
}
''')

    def test_each_card_renders_its_own_checkout(self):
        self.assert_node(r'''
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withCheckout } from './scripts/pricing.mjs';
const source = readFileSync('pricing/index.html', 'utf8');
const html = withCheckout(source, {
  apprentice: 'https://pay.example/apprentice?x=1&y=2',
  wizard: '',
  archmage: 'https://pay.example/archmage',
});
const cards = [...html.matchAll(/<article class="price-card[^"]*" aria-labelledby="price-([^"]+)">([\s\S]*?)<\/article>/g)];
assert.deepEqual(cards.map(([, tier]) => tier), ['free', 'apprentice', 'wizard', 'archmage']);
assert.doesNotMatch(cards[0][2], /data-checkout/);
assert.match(cards[1][2], /href="https:\/\/pay\.example\/apprentice\?x=1&amp;y=2" rel="noreferrer"[^>]*>Subscribe</);
assert.match(cards[2][2], /<button[^>]*disabled[^>]*>Coming soon</);
assert.doesNotMatch(cards[2][2], /href=/);
assert.match(cards[3][2], /href="https:\/\/pay\.example\/archmage" rel="noreferrer"[^>]*>Subscribe</);
assert.equal(html.match(/data-checkout/g).length, 3);
''')

    def test_tiers_are_validated_and_rendered_from_configuration(self):
        self.assert_node(r'''
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readCheckout, readTiers, withCheckout } from './scripts/pricing.mjs';

const source = readFileSync('pricing/index.html', 'utf8');
const free = { id: 'free', name: 'Free', price: 0, period: null, checkoutKey: null,
  cta: { label: 'Get OpenWiz', href: '/' }, perks: ['All features included.'] };
const patron = { id: 'patron', name: 'Patron & Friend', price: 50.25, period: 'month',
  checkoutKey: '50', perks: ['A gold badge.'], thankYou: 'Thanks, Patron & Friend!' };
const tiers = readTiers(JSON.stringify([free, patron]));
const checkout = readCheckout('{"50":"https://pay.example/patron"}', ['50']);
const html = withCheckout(source, checkout, tiers);

assert.match(html, /id="price-patron">Patron &amp; Friend<\/h2>/);
assert.ok(html.includes('<b>$50.25</b> <span>per month</span>'));
assert.ok(html.includes('<li>A gold badge.</li>'));
assert.ok(html.includes('href="https://pay.example/patron"'));
assert.ok(html.includes('data-subscribed="50" hidden>Thanks, Patron &amp; Friend!'));
assert.doesNotMatch(html, /Apprentice|Archmage|checkout-thanks/);
const waiting = withCheckout(source, { '50': '' }, tiers);
assert.match(waiting, /aria-describedby="price-wait-50">Coming soon<\/button>/);
assert.doesNotMatch(waiting, /href="https:\/\/pay\.example/);
assert.throws(() => withCheckout(source, { patron: '' }, tiers), /checkout\.json/);

for (const bad of [[], {}, [{ id: 'free' }], [{ ...free, id: 'bad id' }],
  [{ ...free, cta: { label: 'Go', href: '/\\outside.example' } }],
  [free, { ...patron, price: -1 }], [free, { ...patron, price: 0.999 }],
  [free, { ...patron, id: 'free' }], [free, { ...patron, perks: [] }],
  [free, { ...patron, thankYou: '' }],
  [free, patron, { ...patron, id: 'duplicate-checkout' }]]) {
  assert.throws(() => readTiers(JSON.stringify(bad)), /tiers\.json/);
}
''')

    def test_old_five_dollar_tier_is_gone_and_priority_support_is_pricing_copy(self):
        pricing_url = 'https://openwiz.dev/pricing/'
        for rel in (*SITE_PAGES, 'ask-index.json', 'llms.txt', 'llms-full.txt'):
            text = (ROOT / 'dist' / rel).read_text()
            self.assertNotRegex(text, r'\$5\b', f'old $5 tier still present in {rel}')
            if rel == 'ask-index.json':
                index = json.loads(text)
                sections = [(index['sources'][entry['source']]['url'], entry['text']) for entry in index['passages']]
            elif rel == 'llms-full.txt':
                parts = re.split(r'^## [^\n]+\n\nURL: (https://[^\n]+)\n\n', text, flags=re.M)
                sections = [('llms-full.txt preamble', parts[0]), *zip(parts[1::2], parts[2::2], strict=True)]
            else:
                sections = [(pricing_url if rel == 'pricing/index.html' else rel, text)]
            for source, copy in sections:
                if source != pricing_url:
                    self.assertNotRegex(copy, r'(?i)priority support', f'priority support outside pricing in {source}')

    def test_discovery_offers(self):
        self.assert_node(r'''
import assert from 'node:assert/strict';
import { withMetadata } from './scripts/discovery.mjs';
import { siteRegistry } from './scripts/registry.mjs';
const html = withMetadata('index.html', siteRegistry().get('/'), '<template data-slot="page-metadata"></template>', '');
const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
const software = data['@graph'].find(entity => entity['@type'] === 'SoftwareApplication');
assert.deepEqual(software.offers.map(({ name, price, priceCurrency }) => [name, price, priceCurrency]), [
  ['Free', 0, 'USD'], ['Apprentice', 0.99, 'USD'], ['Wizard', 9.99, 'USD'], ['Archmage', 99.99, 'USD'],
]);
''')

    def test_built_control_matches_checkout_json(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve() / 'dist'
            shutil.copytree(ROOT / 'dist', root)
            page = root / 'pricing/index.html'
            original = page.read_text()
            self.assertEqual(original.count('data-checkout'), 3)
            label = '>Subscribe<' if '>Subscribe<' in original else '>Coming soon<'
            page.write_text(original.replace(label, '>Unavailable<', 1))
            with self.assertRaisesRegex(AssertionError, 'checkout control comes from pricing/checkout.json'):
                check_site(root)

    def test_check_pins_the_tier_perks_and_cadence(self):
        cases = {
            'tier perks match pricing/tiers.json': ('<li>The same OpenWiz as Free.</li>', ''),
            'the release cadence line': ('A new OpenWiz version ships every Friday.', 'A new OpenWiz version ships soon.'),
        }
        for message, (old, new) in cases.items():
            with self.subTest(message), tempfile.TemporaryDirectory() as temp:
                root = Path(temp).resolve() / 'dist'
                shutil.copytree(ROOT / 'dist', root)
                page = root / 'pricing/index.html'
                original = page.read_text()
                self.assertIn(old, original)
                page.write_text(original.replace(old, new, 1))
                with self.assertRaisesRegex(AssertionError, message):
                    check_site(root)


if __name__ == '__main__':
    unittest.main()
