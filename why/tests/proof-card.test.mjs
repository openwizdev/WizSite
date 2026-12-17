import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import test from 'node:test';

const moduleURL = new URL('../proof-card.js', import.meta.url);
const { parseRedactedCard, parseHeadToHead } = existsSync(moduleURL) ? await import(moduleURL) : {};
const fixture = name => readFileSync(new URL('fixtures/' + name, import.meta.url), 'utf8');
const refused = "this isn't a redacted card";

test('catches: a full card reaches the viewer without an explicit refusal', () => {
  assert.equal(parseRedactedCard?.(fixture('full.txt')), refused);
});

const complete = fixture('complete.txt');
const partial = fixture('partial.txt');
const unknown = fixture('unknown.txt');

test('catches: losing lower bounds, unknown days or paste line endings', () => {
  for (const card of [complete, partial, unknown, complete.trimEnd(), complete.replaceAll('\n', '\r\n'),
    complete.replace('4', '1'), complete.replace('4', '5').replace('started', 'strong'),
    complete.replace('4', '0').replace('started', 'none').replace(': 2', ': unknown').replace(/0\n$/, 'unknown\n')]) {
    assert.equal(parseRedactedCard?.(card), card);
  }
});

test('catches: private data hidden in a valid-looking card or incomplete paste', () => {
  for (const bad of [null, '', complete + '\n', complete.slice(0, -3), complete.replace('4', '04'),
    complete.replace('started', 'strong'), complete.replace('complete', 'incomplete'),
    partial.replace('at least 5', '5'), partial.replace('unknown', '0'),
    unknown.replace('unknown', 'at least 0'), unknown.replace('unknown (', 'unknown (x; '),
    ...['https://example.com', '@name', '/', '#7', 'x', '-1', '0.5', '2\nextra'].map(x => complete.replace('2', x))]) {
    assert.equal(parseRedactedCard?.(bad), refused);
  }
  assert.equal(parseRedactedCard?.(complete), complete);
});

test('catches: truncating a 120-character line or accepting 121', () => {
  const edge = complete.replace('4', '9'.repeat(106)).replace('started', 'strong');
  assert.equal(parseRedactedCard?.(edge), edge);
  assert.equal(parseRedactedCard?.(edge.replace('9', '99')), refused);
});
