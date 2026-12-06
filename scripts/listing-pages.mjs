import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { clickLinkAttribute } from './count-links.mjs';
import { WIZMARKET } from './market.mjs';

const ID = /^[a-z0-9-]{2,40}$/;
const HEX40 = /^[0-9a-f]{40}$/;
const STATUS_LABELS = { listed: 'Listed', verified: 'Verified', unverified: 'Unverified', experimental: 'Experimental' };
const LINK_ONLY_CATEGORIES = new Set(['agent-cloud', 'compute', 'ci', 'model-provider']);
const INSTALLABLE_CATEGORIES = new Set(['driver', 'harness', 'skill', 'loop', 'plugin', 'tool', 'factory', 'persona']);

const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Escapes listing text and adds a <wbr> break point every 12 characters of any run longer than 14 with no space
// or hyphen (the only places a browser breaks on its own), so a long unbroken name, path or command wraps inside
// a 390px phone instead of widening the page. Ordinary words are left whole.
const RUN = /[^\s-]{15,}/g;
const wrap = text => {
  const value = String(text);
  let out = '';
  let last = 0;
  for (const match of value.matchAll(RUN)) {
    out += esc(value.slice(last, match.index));
    out += match[0].match(/.{1,12}/gsu).map(esc).join('<wbr>');
    last = match.index + match[0].length;
  }
  return out + esc(value.slice(last));
};
const extLink = (href, text) => `<a href="${esc(href)}"${clickLinkAttribute(href)} rel="noreferrer">${esc(text)}</a>`;

export function listingPath(id) {
  if (typeof id !== 'string' || !ID.test(id)) throw new Error(`listing page: invalid listing id ${String(id)}`);
  return `market/${id}/index.html`;
}

export function categoryOf(listing) {
  if (listing.contract === 'listing.v3' && typeof listing.category === 'string') return listing.category;
  const known = ['driver', 'harness', 'skill', 'plugin', 'loop', 'tool', 'factory', 'persona'];
  return known.find(tag => Array.isArray(listing.tags) && listing.tags.includes(tag)) ?? listing.tags?.[0] ?? 'listing';
}

function categoryLabel(category) {
  const words = String(category).replaceAll('-', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function isInstallable(listing) {
  if (listing.stage === 'being-built') return false;
  const category = categoryOf(listing);
  if (LINK_ONLY_CATEGORIES.has(category)) return false;
  return Boolean(listing.package || listing.preset || INSTALLABLE_CATEGORIES.has(category));
}

export function installLine(listing) {
  return `Wiz, install ${listing.id} from WizMarket`;
}

function renderStatus(listing) {
  const label = STATUS_LABELS[listing.status] ?? 'Listed';
  if (listing.status === 'verified') {
    const parts = [];
    if (listing.proof?.receipt) parts.push(`Kit receipt verified on ${listing.proof.receipt.date}.`);
    if (listing.proof?.skill) parts.push('Skill check passed at a pinned commit.');
    return `<p class="market-status" data-status="verified"><span class="market-badge">${label}</span> ${esc(parts.join(' '))}</p>`;
  }
  if (listing.status === 'unverified') {
    return `<p class="market-status" data-status="unverified"><span class="market-badge">${label}</span> ${wrap(listing.reason)} · Since <time datetime="${esc(listing.since)}">${esc(listing.since)}</time></p>`;
  }
  if (listing.status === 'experimental') {
    return `<p class="market-status" data-status="experimental"><span class="market-badge">${label}</span> ${wrap(listing.gate_result)}</p>`;
  }
  return `<p class="market-status" data-status="listed"><span class="market-badge">${label}</span> A link, not proven.</p>`;
}

function renderStage(listing) {
  if (listing.stage !== 'being-built') return '';
  const work = listing.links?.[0];
  return work
    ? `<p class="market-stage" data-stage="being-built">Being built: ${extLink(work.url, work.label)}</p>`
    : '<p class="market-stage" data-stage="being-built">Being built</p>';
}

function renderPackage(listing) {
  if (!listing.package) return '';
  const pin = listing.package;
  const repoUrl = `https://github.com/${pin.repository}`;
  const releaseUrl = `${repoUrl}/releases/tag/v${pin.version}`;
  const keyRow = listing.key_host
    ? `<dt>Key host</dt><dd>${wrap(listing.key_host.origin)} (<code>${wrap(listing.key_host.variable)}</code>)</dd>`
    : '';
  return '<section class="market-all" aria-labelledby="package-heading">'
    + '<h2 id="package-heading">Package</h2>'
    + '<dl>'
    + `<dt>Repository</dt><dd>${extLink(repoUrl, pin.repository)}</dd>`
    + `<dt>Release</dt><dd>${extLink(releaseUrl, `v${pin.version}`)}</dd>`
    + `<dt>Pinned commit</dt><dd><code>${esc(pin.commit.slice(0, 12))}</code></dd>`
    + `<dt>Kit commit</dt><dd><code>${esc(pin.kit_commit.slice(0, 12))}</code></dd>`
    + `<dt>Archive SHA-256</dt><dd><code>${esc(pin.sha256.slice(0, 16))}</code></dd>`
    + keyRow
    + '</dl></section>';
}

function renderReceipts(listing, commit) {
  const rows = [];
  const receipt = listing.proof?.receipt;
  if (receipt) {
    const expected = `${WIZMARKET}/blob/${commit}/${receipt.path}`;
    if (receipt.url !== expected) throw new Error(`listing ${listing.id}: receipt url must point at index commit ${commit}`);
    rows.push(`<li>${extLink(receipt.url, receipt.path)} · <time datetime="${esc(receipt.date)}">${esc(receipt.date)}</time></li>`);
  }
  const skill = listing.proof?.skill;
  if (skill) {
    rows.push(`<li>${extLink(skill.url, skill.source)} · ${wrap(skill.check)}</li>`);
  }
  const body = rows.length
    ? `<ul>${rows.join('')}</ul>`
    : '<p class="market-summary">Receipt unavailable.</p>';
  return '<section class="market-all" aria-labelledby="receipts-heading">'
    + '<h2 id="receipts-heading">Receipts and proof</h2>'
    + body
    + `<p class="market-count">WizMarket index commit <code>${esc(commit.slice(0, 12))}</code>.</p>`
    + '</section>';
}

function renderMetrics(listing) {
  const items = [];
  if (listing.counts) {
    const { installs, factories, checks_passed, checks_failed, updated } = listing.counts;
    items.push(`${installs} ${installs === 1 ? 'install' : 'installs'}`);
    items.push(`${factories} ${factories === 1 ? 'factory' : 'factories'}`);
    items.push(`${checks_passed} passed / ${checks_failed} failed`);
    items.push(`Updated ${updated}`);
  }
  if (typeof listing.success_rate === 'number' && Number.isFinite(listing.success_rate)) {
    items.push(`${Math.round(listing.success_rate * 100)}% success rate`);
  } else {
    items.push('Success rate unavailable');
  }
  // A plain list, not the Market's market-stats row: that row never wraps on phones and set the grid's minimum
  // width, so the page grew past 390px.
  return '<section class="market-all" aria-labelledby="metrics-heading">'
    + '<h2 id="metrics-heading">Counts and reliability</h2>'
    + `<ul aria-label="Listing metrics">${items.map(text => `<li>${esc(text)}</li>`).join('')}</ul>`
    + '</section>';
}

function renderAction(listing) {
  const extra = (listing.links ?? []).slice(listing.stage === 'being-built' ? 1 : 0);
  const referral = listing.referral
    ? `<p class="market-status"><span class="market-badge">Referral</span> ${extLink(listing.referral.url, listing.referral.vendor)}</p>`
    : '';
  if (isInstallable(listing)) {
    const lineId = `install-line-${listing.id}`;
    const statusId = `install-status-${listing.id}`;
    const links = [extLink(listing.url, 'Project page'), ...extra.map(l => extLink(l.url, l.label))].join('');
    return '<aside class="market-card" aria-labelledby="install-heading">'
      + '<h2 id="install-heading">Install in Wiz</h2>'
      + `<p class="market-count"><code id="${esc(lineId)}">${esc(installLine(listing))}</code></p>`
      + `<p><button type="button" class="market-publish-jump" data-wiz-copy="${esc(lineId)}" aria-describedby="${esc(statusId)}">Install in Wiz</button></p>`
      + `<p id="${esc(statusId)}" class="market-live" role="status" aria-live="polite"></p>`
      + referral
      + `<p class="market-links">${links}</p>`
      + '</aside>';
  }
  // Sign up always opens the listing's own URL; a referral appears once, next to its Referral badge.
  const links = [extLink(listing.url, 'Sign up'), ...extra.map(l => extLink(l.url, l.label))].join('');
  return '<aside class="market-card" aria-labelledby="action-heading">'
    + '<h2 id="action-heading">Get started</h2>'
    + referral
    + `<p class="market-links">${links}</p>`
    + '</aside>';
}

export function renderListingPage(template, listing, commit, siteUrl = 'https://openwiz.dev/') {
  if (typeof commit !== 'string' || !HEX40.test(commit)) throw new Error('listing page: invalid index commit');
  listingPath(listing.id);
  for (const slot of ['<template data-slot="listing-head"></template>', '<template data-slot="listing-scripts"></template>', '<template data-slot="listing-content"></template>']) {
    if (template.split(slot).length !== 2) throw new Error(`listing template: expected one ${slot}`);
  }
  const category = categoryOf(listing);
  const label = categoryLabel(category);
  const title = `${listing.name} · OpenWiz Market`;
  const canonical = new URL(`market/${listing.id}/`, siteUrl).href;
  const head = `<title>${esc(title)}</title>`
    + `<meta name="description" content="${esc(listing.summary)}">`
    + `<link rel="canonical" href="${esc(canonical)}">`
    + `<meta property="og:title" content="${esc(title)}">`
    + `<meta property="og:description" content="${esc(listing.summary)}">`
    + `<meta property="og:url" content="${esc(canonical)}">`;
  const scripts = isInstallable(listing) ? '<script src="/market/copy.js" defer></script>' : '';
  const tags = (listing.tags ?? []).map(tag => `<li><a href="/market/#tag-${esc(tag)}">${esc(tag)}</a></li>`).join('');
  const details = '<dl>'
    + `<dt>Category</dt><dd>${wrap(label)}</dd>`
    + `<dt>Plugs into</dt><dd>${wrap(listing.plugs_into)}</dd>`
    + `<dt>Publisher</dt><dd>${wrap(listing.publisher)}</dd>`
    + (listing.login ? `<dt>Login</dt><dd>${wrap(listing.login)}</dd>` : '')
    + (listing.preset ? `<dt>Preset</dt><dd><code>${wrap(listing.preset)}</code></dd>` : '')
    + '</dl>';
  const content = `<nav aria-label="Breadcrumb"><p class="market-kicker"><a href="/market/">Market</a> / <span>${wrap(label)}</span></p></nav>`
    + `<div class="market-title"><h1>${wrap(listing.name)}</h1></div>`
    + `<p class="lead">${wrap(listing.summary)}</p>`
    + `<div class="market-flags">${renderStatus(listing)}${renderStage(listing)}</div>`
    + '<div class="market-publish">'
    + '<div class="market-publish-copy">'
    + '<section aria-labelledby="details-heading"><h2 id="details-heading">Details</h2>'
    + details
    + (tags ? `<ul class="market-tags" aria-label="Tags">${tags}</ul>` : '')
    + '</section>'
    + renderPackage(listing)
    + renderReceipts(listing, commit)
    + renderMetrics(listing)
    + '</div>'
    + renderAction(listing)
    + '</div>';
  return template
    .replace('<template data-slot="listing-head"></template>', () => head)
    .replace('<template data-slot="listing-scripts"></template>', () => scripts)
    .replace('<template data-slot="listing-content"></template>', () => content);
}

export async function writeListingPages(outputDir, index, template, siteUrl = 'https://openwiz.dev/') {
  if (!index || typeof index !== 'object' || !Array.isArray(index.listings)) throw new Error('listing pages: invalid index');
  if (typeof index.commit !== 'string' || !HEX40.test(index.commit)) throw new Error('listing pages: invalid index commit');
  const seen = new Set();
  const rendered = [];
  for (const listing of index.listings) {
    const rel = listingPath(listing?.id);
    if (seen.has(listing.id)) throw new Error(`listing pages: duplicate listing id ${listing.id}`);
    seen.add(listing.id);
    rendered.push([rel, renderListingPage(template, listing, index.commit, siteUrl)]);
  }
  for (const [rel, html] of rendered) {
    const target = join(outputDir, rel);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, html, 'utf8');
  }
  return rendered.map(([rel]) => rel);
}
