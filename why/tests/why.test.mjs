import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { toMarkdown } from '../../scripts/mirrors.mjs';

const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const banned = /saves|cheaper|faster\s+than|vs\s+Claude|vs\s+a\s+single\s+agent|%|zero-login|signed/i;
const checkCopy = text => assert.doesNotMatch(text.replace(/<[^>]+>/g, ' '), banned);

test('catches: an unsupported claim in the comparison', () => {
  assert.throws(() => checkCopy('Faster than'), assert.AssertionError);
  assert.ok(existsSync(new URL('index.html', root)), 'missing comparison page');
  checkCopy(read('index.html'));
  checkCopy(read('why.js'));
});

test('catches: oversized assets, broken build slots, intercepted links or browser I/O', () => {
  assert.ok(existsSync(new URL("index.html", root)), "missing page");
  const page = read('index.html');
  for (const slot of ['footer', 'top-bar']) assert.equal(page.split('data-slot="' + slot + '"').length, 2);
  for (const url of ['/book/', '/market/']) assert.ok(page.includes('<a href="' + url + '">'));
  assert.doesNotMatch(page, /data-book|<canvas/);
  assert.ok(gzipSync(read('why.js')).length <= 15000);
  assert.ok(Buffer.byteLength(page + read('why.css') + read('why.js') + read('proof.json')) <= 60000);
  for (const file of readdirSync(root).filter(name => name.endsWith('.js'))) {
    assert.doesNotMatch(read(file), /\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|localStorage|sessionStorage|indexedDB|caches|cookie|WebGL\w*|innerHTML)\b/i);
  }
});

test('catches: stepping during hover, focus, manual pause or reduced motion', async t => {
  assert.ok(existsSync(new URL("why.js", root)), "missing tour");
  const { startTour } = await import('../why.js');
  const steps = Array.from({ length: 4 }, () => Object.assign(new EventTarget(), {
    setAttribute(name, value) { this[name] = value; },
    removeAttribute(name) { delete this[name]; },
  }));
  const pause = new EventTarget();
  const motion = new EventTarget();
  const walk = Object.assign(new EventTarget(), {
    querySelectorAll: () => steps, querySelector: () => pause,
    matches: selector => selector === ':hover, :focus-within' && walk.inside,
  });
  const active = () => steps.findIndex(step => step['aria-current'] === 'step');
  t.mock.timers.enable({ apis: ['setInterval'] });
  startTour(walk, motion);
  t.mock.timers.tick(6999);
  assert.equal(active(), 0);
  t.mock.timers.tick(1);
  assert.equal(active(), 1);
  walk.inside = true;
  walk.dispatchEvent(new Event('mouseenter'));
  t.mock.timers.tick(7000);
  assert.equal(active(), 1);
  steps[2].dispatchEvent(new Event('focus'));
  walk.dispatchEvent(new Event('focusin'));
  walk.dispatchEvent(new Event('mouseleave'));
  t.mock.timers.tick(7000);
  assert.equal(active(), 2);
  pause.dispatchEvent(new Event('click'));
  walk.inside = false;
  walk.dispatchEvent(new Event('focusout'));
  t.mock.timers.tick(7000);
  assert.equal(active(), 2);
  pause.dispatchEvent(new Event('click'));
  t.mock.timers.tick(7000);
  assert.equal(active(), 3);
  motion.matches = true;
  motion.dispatchEvent(new Event('change'));
  t.mock.timers.tick(7000);
  assert.equal(active(), -1);
  assert.ok(pause.hidden && steps.every(step => step.disabled));
  assert.doesNotMatch(read('why.css'), /animation|transition/);
});

test('catches: showing numbers on a missing read or retaining them after a failed retry', async () => {
  assert.ok(existsSync(new URL("why.js", root)), "missing numbers panel");
  const { showNumbers } = await import('../why.js');
  const link = {}, pre = {}, pending = {};
  const panel = { querySelector: tag => tag === 'a' ? link : pre };
  const initial = JSON.parse(read('proof.json'));
  assert.deepEqual(initial, { schema: 'openwiz.head-to-head.v1', comparison: null });
  assert.match(read('index.html'), /id="numbers" hidden/);
  for (const data of [null, initial, {}, { results_commit: 'abc', metrics: {} }]) {
    showNumbers(panel, pending, data, value => value);
    assert.ok(panel.hidden && !pending.hidden);
  }
  showNumbers(panel, pending, undefined, () => { throw Error('missing'); });
  assert.ok(panel.hidden && !pending.hidden);

  if (!existsSync(new URL('proof-card.js', root))) return;
  const { parseHeadToHead } = await import('../proof-card.js');
  const data = JSON.parse(read('tests/fixtures/comparison.json'));
  const original = structuredClone(data);
  for (const input of [data, { ...data, link: '' }, { ...data, metrics: {} }, data]) {
    showNumbers(panel, pending, input, parseHeadToHead);
    assert.equal(panel.hidden, input !== data);
    assert.equal(pending.hidden, input === data);
  }
  assert.equal(link.href, data.link);
  assert.ok(pre.textContent.includes(data.metrics.passes));
  assert.deepEqual(data, original);
});

test('catches: unpublished results or empty viewer blocks leaking into Markdown', () => {
  const mirror = toMarkdown(read('index.html'), 'https://openwiz.dev/why/');
  assert.match(mirror, /Numbers appear here only with their receipts/);
  assert.doesNotMatch(mirror, /is being measured/);
  assert.doesNotMatch(mirror, /Timed comparison|View results|```/);
});

for (const phrase of ['Plan One chat', 'Build One branch', 'Review Self-check', 'Proof Scrollback', '/book/) [Explore']) {
  test('catches: missing Markdown spacing in ' + phrase, () => {
    const mirror = toMarkdown(read('index.html'), 'https://openwiz.dev/why/');
    assert.ok(mirror.includes(phrase), phrase);
  });
}

test('catches: promising the other model family without both logins, or a format preview that sounds like verification', () => {
  const page = read('index.html');
  assert.ok(page.includes('from the other model family when you have both logins'));
  assert.ok(page.includes('<h2>Preview a redacted card</h2>'));
  assert.doesNotMatch(page, /Check a receipt/);
});
