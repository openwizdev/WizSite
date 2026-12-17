import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const base = 'https://cal.com/openwiz-jake/setup';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('catches: booking answers leaving the page or being stored', () => {
  const script = readFileSync(new URL('../book.js', import.meta.url), 'utf8');
  assert.doesNotMatch(script, /fetch|sendBeacon|localStorage|sessionStorage|document\s*\.\s*cookie/);
});

test('catches: a visible form without JavaScript or a missing calendar shortcut', () => {
  assert.match(html, /<template id="book-intake">\s*<form[^>]*>[\s\S]*<\/form>\s*<\/template>/);
  assert.equal(html.split(`href="${base}" rel="noreferrer" data-count="book-call"`).length, 2);
});

test('catches: lost choices, extra parameters or an overlong goal in the calendar URL', async () => {
  const choices = name => [...html.matchAll(new RegExp(`name="${name}" value="([^"]+)"`, 'g'))].map(m => m[1]);
  assert.deepEqual(choices('who'), ['Just me (solo builder)', 'My team (2–20+)',
    'An agency or studio (client work)', 'My business: I want the outcome, not the code']);
  assert.deepEqual(choices('budget'), ['Free and open source only', 'Under $100', '$100–$1,000', '$1,000+ or a paid pilot']);
  const { calUrl } = await import('../book.js');
  for (const who of choices('who')) {
    for (const budget of choices('budget')) {
      const goal = 'x'.repeat(319) + '🚀';
      const url = new URL(calUrl(base, { name: ' A & B ', who, budget, uses: ['Codex', 'Linux / VPS'], goal: goal + '!' }));
      assert.equal(url.origin + url.pathname, base);
      assert.deepEqual([...url.searchParams], [['name', 'A & B'],
        ['notes', `Who: ${who}\nBudget: ${budget}\nUses: Codex, Linux / VPS\n30-day goal: ${goal}`]]);
    }
  }
  const url = new URL(calUrl(base, { who: 'Me', budget: 'Free', goal: ' Ship #1 & #2 ' }));
  assert.deepEqual([...url.searchParams], [['notes', 'Who: Me\nBudget: Free\nUses: \n30-day goal: Ship #1 & #2']]);
});
