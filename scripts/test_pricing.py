from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

from check import ROOT, check_site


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
            'the four plans': ('<li>The same OpenWiz as Free.</li>', ''),
            'promises stay off the pricing page: .class="price-cadence"': (
                '<div class="price-grid">',
                '<p class="price-cadence">A new OpenWiz version ships every week.</p><div class="price-grid">'),
            'promises stay off the pricing page: .Friday': ('<h1>Pricing</h1>', '<h1>Pricing</h1><p>New every Friday.</p>'),
            'promises stay off the pricing page: .Thursday': (
                'bill you themselves.</p>', 'bill you themselves. Archmage gets the Thursday-night beta.</p>'),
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
