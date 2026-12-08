// Checks the hero feed fixtures against contracts/hero-feed.v1.md: node scripts/hero-fixtures/check.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { deepStrictEqual } from 'node:assert/strict';

const here = new URL('./', import.meta.url);
const contractUrl = new URL('../../contracts/hero-feed.v1.md', import.meta.url);
const REQUESTS = 'https://api.github.com/search/issues?q=org%3Aopenwizdev+is%3Apublic+is%3Aissue+is%3Aclosed+label%3Asubscriber-request&sort=updated&order=desc&per_page=30';
const PULLS = 'https://api.github.com/search/issues?q=org%3Aopenwizdev+is%3Apublic+is%3Apr+is%3Amerged+%22Requested+by%22+in%3Abody&sort=updated&order=desc&per_page=30';
const SHOWCASE = 'https://api.github.com/repos/openwizdev/WizSite/contents/showcase/data.json?ref=showcase-data';
const SCOPE = new Set(['openwiz', 'wizskills', 'wizmarket']);
const CREDIT = /^Requested by @([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))$/;
const CLOSES = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(?:openwizdev\/([A-Za-z0-9._-]+))?#(\d+)\b/gi;
const NA = 'unavailable';

const repoOf = (url) => /^https:\/\/api\.github\.com\/repos\/openwizdev\/([A-Za-z0-9._-]+)$/.exec(url ?? '')?.[1].toLowerCase() ?? null;
const complete = (read) => read?.status === 200 && read.body?.incomplete_results === false && Array.isArray(read.body.items);
const count = (value) => (Number.isInteger(value) && value >= 0 ? value : NA);

function counters(showcase, now) {
  const read = showcase?.schema === 'openwiz.showcase.v1' ? Date.parse(showcase.read_at) : NaN;
  const age = (Date.parse(now) - read) / 1000;
  if (!(age >= 0 && age <= 7200)) return { prs_merged_total: NA, prs_merged_7d: NA, requests_merged: NA };
  return { prs_merged_total: count(showcase.prs_merged_total), prs_merged_7d: count(showcase.prs_merged_7d), requests_merged: NA };
}

function hero(fixture) {
  const shown = counters(fixture.showcase, fixture.now);
  if (!complete(fixture.requests) || !complete(fixture.pulls)) return { state: 'counters-only', items: [], counters: shown, cache: 'kept' };
  const requests = new Map();
  for (const issue of fixture.requests.body.items) {
    const repo = repoOf(issue.repository_url);
    const labelled = issue.labels?.some((label) => label.name === 'subscriber-request');
    if (SCOPE.has(repo) && labelled && !issue.pull_request && issue.state === 'closed' && issue.state_reason === 'completed') {
      requests.set(`${repo}#${issue.number}`, issue);
    }
  }
  const best = new Map();
  for (const pull of fixture.pulls.body.items) {
    const repo = repoOf(pull.repository_url);
    const merged = pull.pull_request?.merged_at;
    const credits = String(pull.body ?? '').split(/\r?\n/).map((line) => CREDIT.exec(line.trim())).filter(Boolean);
    if (!repo || typeof merged !== 'string' || credits.length !== 1) continue;
    for (const [, target, number] of String(pull.body).matchAll(CLOSES)) {
      const key = `${(target ?? repo).toLowerCase()}#${number}`;
      const issue = requests.get(key);
      if (!issue) continue;
      const item = { request_url: issue.html_url, request_title: issue.title, requested_by: credits[0][1],
        pull_request_url: pull.pull_request.html_url, merged_at: merged };
      const held = best.get(key);
      if (!held || merged > held.merged_at || (merged === held.merged_at && item.pull_request_url < held.pull_request_url)) best.set(key, item);
    }
  }
  const items = [...best.values()]
    .sort((a, b) => b.merged_at.localeCompare(a.merged_at) || a.pull_request_url.localeCompare(b.pull_request_url))
    .slice(0, 6);
  return { state: items.length ? 'live' : 'counters-only', items, counters: shown, cache: 'written' };
}

let contract = '';
try { contract = readFileSync(contractUrl, 'utf8'); } catch { /* reported by the assertions below */ }
const names = readdirSync(here).filter((name) => name.endsWith('.json')).sort();
const missing = [REQUESTS, PULLS, SHOWCASE, '300 seconds', ...names.map((name) => `\`${name}\``)]
  .filter((text) => !contract.includes(text));
deepStrictEqual(missing, [], 'contracts/hero-feed.v1.md must state each search, the showcase read, the cache time and each fixture');
for (const required of ['live', 'empty', 'rate-limited', 'offline', 'private-item']) {
  deepStrictEqual(names.includes(`${required}.json`), true, `missing fixture ${required}.json`);
}
for (const name of names) {
  const fixture = JSON.parse(readFileSync(new URL(name, here), 'utf8'));
  deepStrictEqual(fixture.fixture, 'openwiz.hero-feed.v1', `${name}: fixture kind`);
  deepStrictEqual(hero(fixture), fixture.expect, `${name}: the contract's rules disagree with expect`);
  const zeros = Object.entries(fixture.expect.counters).filter(([key, value]) => value === 0 && fixture.showcase?.[key] !== 0);
  deepStrictEqual(zeros, [], `${name}: a zero shown for a number the export did not give`);
}
console.log(`PASS: hero feed fixtures (${names.length} cases match contracts/hero-feed.v1.md)`);
