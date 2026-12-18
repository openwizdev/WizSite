import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { launch, open, SITE, World } from '../../tests/v2/browser.mjs';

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

for (const [group, step] of [['who', 1], ['budget', 2]]) {
  test(`catches: arrow keys advancing the ${group} question before Next`, async t => {
    const browser = await launch();
    t.after(() => browser.close());
    const world = new World();
    const script = readFileSync(new URL('../book.js', import.meta.url));
    world.answer = async request => {
      if (request.url === SITE + '/book/') return { status: 200, type: 'html', raw: html };
      if (request.url === SITE + '/book/book.js') return { status: 200, type: 'js', raw: script };
      return null;
    };
    const page = await open(browser, world);
    await page.go(SITE + '/book/');
    await page.until('document.querySelector("#book-form")', 'booking form');
    if (group === 'budget') {
      await page.run('document.querySelector("[name=who]").checked = true');
      await page.run('document.querySelector("[data-next]").click()');
    }
    await page.run(`document.querySelector("[name=${group}]").focus()`);
    for (const [key, index] of [['ArrowDown', 1], ['ArrowDown', 2], ['ArrowDown', 3], ['ArrowUp', 2]]) {
      await page.key(key);
      assert.equal(await page.run('document.querySelector("[data-step-label]").textContent'), `Step ${step} of 4`);
      assert.ok(await page.run(`document.querySelectorAll("[name=${group}]")[${index}].matches(":checked:focus")`));
    }
    await page.run('document.querySelector("[data-next]").focus()');
    await page.key('Enter');
    assert.equal(await page.run('document.activeElement.id'), `q${step + 1}-title`);
  });
}
