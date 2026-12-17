import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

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
