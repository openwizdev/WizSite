import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const dist = new URL('../dist/', import.meta.url);
const read = path => readFileSync(new URL(path, dist), 'utf8');
const plain = html => html.replace(/<[^>]+>/g, '').replaceAll('&#39;', "'").replaceAll('&amp;', '&').trim();

function page(slug, heading, opening) {
  const path = new URL(slug + '/index.html', dist);
  assert.ok(existsSync(path), `expected a built page for /${slug}/`);
  const html = readFileSync(path, 'utf8');
  const first = html.match(/<main\b[^>]*>\s*<h1>(.*?)<\/h1>\s*<p>(.*?)<\/p>/s);
  assert.ok(first, 'the answer is the first paragraph, immediately after the page heading');
  assert.equal(plain(first[1]), heading);
  assert.ok(plain(first[2]).startsWith(opening));
  const json = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(([, raw]) => JSON.parse(raw));
  return { html, data: json.flatMap(item => item['@graph'] ?? [item]) };
}

function visibleQuestions(html) {
  return [...html.matchAll(/<dt>(.*?)<\/dt>\s*<dd>(.*?)<\/dd>/gs)]
    .map(([, question, answer]) => [plain(question), plain(answer)]);
}

test('the existing answer builds with visible steps and matching HowTo and FAQPage', () => {
  const { html, data } = page('guides/claude-code-and-codex-fleet', 'Claude Code vs Codex fleet',
    'You can run Claude Code and Codex in one OpenWiz fleet.');
  const howTo = data.find(item => item['@type'] === 'HowTo');
  assert.equal(howTo?.about['@id'], 'https://openwiz.dev/#software');
  const steps = [...html.matchAll(/<li><strong>(.*?)<\/strong>\s*<p>(.*?)<\/p><\/li>/gs)]
    .map(([, name, text]) => [plain(name), plain(text)]);
  assert.equal(steps.length, 3);
  assert.deepEqual(howTo.step.map(({ name, text }) => [name, text]), steps);
  const faq = data.find(item => item['@type'] === 'FAQPage');
  assert.equal(faq?.about['@id'], 'https://openwiz.dev/#software');
  const questions = visibleQuestions(html);
  assert.equal(questions.length, 2);
  assert.deepEqual(faq.mainEntity.map(({ name, acceptedAnswer }) => [name, acceptedAnswer.text]), questions);
});

test('the existing comparison answers first, cites dated sources and explains the other tool’s fit', () => {
  const { html, data } = page('compare/openwiz-vs-conductor', 'OpenWiz vs Conductor',
    'OpenWiz is an open source agent factory that coordinates specs, tickets, builders and reviewers through GitHub.');
  assert.match(html, /<table>[\s\S]*<th scope="col">Conductor<\/th>[\s\S]*<\/table>/);
  assert.match(html, /<h2>Where Conductor fits better<\/h2>/);
  assert.match(html, /<time datetime="2026-11-28">2026-11-28<\/time>/);
  assert.equal(data.find(item => item['@type'] === 'HowTo'), undefined);
  assert.deepEqual(data.find(item => item['@type'] === 'FAQPage').mainEntity.map(({ name, acceptedAnswer }) =>
    [name, acceptedAnswer.text]), visibleQuestions(html));
});

test('the answers sitemap includes every data record, Markdown copy and two routes from the site', () => {
  const records = new URL('../answers/', import.meta.url);
  assert.ok(existsSync(new URL('sitemaps/answers.xml', dist)), 'expected an answers sitemap');
  const sitemap = read('sitemaps/answers.xml');
  const paths = [...sitemap.matchAll(/<loc>https:\/\/openwiz\.dev\/(.*?)<\/loc>/g)].map(([, path]) => path);
  assert.equal(paths.length, 10);
  const guide = read('guides/run-many-coding-agents/index.html');
  const faq = read('faq/index.html');
  for (const path of paths) {
    const slug = path.split('/')[1];
    const record = JSON.parse(readFileSync(new URL(slug + '.json', records), 'utf8'));
    assert.equal(path, `${record.kind === 'compare' ? 'compare' : 'guides'}/${record.slug}/`);
    assert.ok(read(path.slice(0, -1) + '.md').includes(record.answer.split('. ')[0]));
    assert.ok(guide.includes(`href="/${path}"`), `the guide links /${path}`);
    assert.ok(faq.includes(`href="/${path}"`), `the FAQ links /${path}`);
  }
});
