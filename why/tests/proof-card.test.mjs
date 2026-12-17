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
