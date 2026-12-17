import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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
  const slugs = readdirSync(records).filter(name => name.endsWith('.json')).map(name => name.slice(0, -5)).sort();
  assert.deepEqual(paths.map(path => path.split('/')[1]).sort(), slugs);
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

test('a duplicate or incomplete record fails before replacing the prior export and a corrected retry succeeds', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const work = mkdtempSync(join(tmpdir(), 'answer-retry-'));
  try {
    const ignored = new Set(['dist', 'node_modules', '.git']);
    cpSync(root, work, { recursive: true, filter: path => !ignored.has(basename(path)) });
    symlinkSync(join(root, 'node_modules'), join(work, 'node_modules'), 'dir');
    mkdirSync(join(work, 'dist'));
    const output = join(work, 'dist/index.html');
    const preserved = read('index.html');
    writeFileSync(output, preserved);
    const source = join(work, 'answers/claude-code-and-codex-fleet.json');
    const original = readFileSync(source, 'utf8');
    const unrelated = join(work, 'about-preserved.txt');
    writeFileSync(unrelated, 'unrelated fixture');
    const build = () => spawnSync(process.execPath, ['build.mjs'], { cwd: work, encoding: 'utf8' });
    const duplicate = { ...JSON.parse(original), title: 'OpenWiz vs Conductor' };
    for (const [input, reason] of [[JSON.stringify(duplicate), 'duplicate title'], ['{"slug":', 'Expecting value']]) {
      writeFileSync(source, input);
      const result = build();
      assert.ifError(result.error);
      assert.equal(result.status, 1, `the build must refuse ${reason}`);
      assert.ok(result.stderr.includes(reason), result.stderr);
      assert.deepEqual(readdirSync(join(work, 'dist')), ['index.html']);
      assert.equal(readFileSync(output, 'utf8'), preserved);
      assert.equal(readFileSync(unrelated, 'utf8'), 'unrelated fixture');
    }
    writeFileSync(source, original);
    const retry = build();
    assert.ifError(retry.error);
    assert.equal(retry.status, 0, retry.stderr);
    const built = join(work, 'dist/guides/claude-code-and-codex-fleet/index.html');
    const html = readFileSync(built, 'utf8');
    assert.equal(html, read('guides/claude-code-and-codex-fleet/index.html'));
    assert.equal(readFileSync(unrelated, 'utf8'), 'unrelated fixture');

    const changed = html.replace('"name": "Can I run both agents on my computer?"', '"name": "A different question?"');
    assert.notEqual(changed, html);
    writeFileSync(built, changed);
    const check = spawnSync('python3', ['-B', 'scripts/check.py', '--discovery-only'], { cwd: work, encoding: 'utf8' });
    assert.ifError(check.error);
    assert.equal(check.status, 1);
    assert.match(check.stderr, /answer JSON-LD must match the visible steps and questions/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test('all ten guides and comparisons describe OpenWiz 0.1.4 local fleets and Linux ARM64 support', () => {
  const records = new URL('../answers/', import.meta.url);
  const files = readdirSync(records).filter(name => name.endsWith('.json'));
  assert.equal(files.length, 10);
  for (const file of files) {
    const raw = readFileSync(new URL(file, records), 'utf8');
    const { checked, sections, sources } = JSON.parse(raw);
    assert.doesNotMatch(raw, /0\.1\.0/, file);
    assert.equal(checked, '2026-12-16', file);
    for (const source of sources) {
      if (source.url.startsWith('https://github.com/openwizdev/OpenWiz')) {
        assert.equal(source.checked, checked, source.url);
      }
    }
    const body = sections.map(section => section.body).join('\n');
    assert.match(body, /OpenWiz 0\.1\.4/, file);
    assert.match(body, /automatic local fleets/i, file);
    assert.match(body, /CloudRoom is optional/, file);
    assert.match(body, /Linux on x86_64 and ARM64 \(aarch64\) with glibc 2\.34 or later/, file);
    assert.doesNotMatch(raw, /(?:Linux|ARM64|local fleets?)[^.!?"]{0,50}(?:unavailable|unsupported|not supported|requires? x86)/i, file);
    assert.doesNotMatch(raw, /(?:start|review)[^.!?"]{0,50}(?:by hand|yourself)|automatic fleets? runs? (?:only )?in CloudRoom/i, file);
  }
});
