import { readFileSync } from 'node:fs';

const checkoutFile = new URL('../pricing/checkout.json', import.meta.url);
const tiersFile = new URL('../pricing/tiers.json', import.meta.url);
const TIER_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ALLOWED_TIER_KEYS = new Set(['id', 'name', 'price', 'period', 'checkoutKey', 'cta', 'perks', 'thankYou']);

export function parseCheckout(value) {
  if (typeof value !== 'string') throw new Error('pricing/checkout.json checkout URL must be a string');
  const url = value.trim();
  if (!url) return '';
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('pricing/checkout.json checkout URL must be an https URL');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || !parsed.hostname) {
    throw new Error('pricing/checkout.json checkout URL must be an https URL with no username or password');
  }
  return url;
}

export function readTiers(text = readFileSync(tiersFile, 'utf8')) {
  const data = JSON.parse(text);
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('pricing/tiers.json must be a non-empty array');
  }
  const seenIds = new Set();
  const seenCheckoutKeys = new Set();
  return data.map((tier, index) => {
    if (!tier || typeof tier !== 'object' || Array.isArray(tier)) {
      throw new Error(`pricing/tiers.json entry ${index} must be an object`);
    }
    for (const key of Object.keys(tier)) {
      if (!ALLOWED_TIER_KEYS.has(key)) {
        throw new Error(`pricing/tiers.json entry ${index} has unknown field ${key}`);
      }
    }
    const { id, name, price, period, checkoutKey, cta, perks, thankYou } = tier;
    if (typeof id !== 'string' || !TIER_ID.test(id) || seenIds.has(id)) {
      throw new Error(`pricing/tiers.json entry ${index} needs a unique slug id`);
    }
    seenIds.add(id);
    if (typeof name !== 'string' || !name.trim()) {
      throw new Error(`pricing/tiers.json ${id} needs a non-empty name`);
    }
    if (!Number.isFinite(price) || price < 0 || !Number.isSafeInteger(Math.round(price * 100)) || Number(price.toFixed(2)) !== price) {
      throw new Error(`pricing/tiers.json ${id} price must be non-negative with at most two decimal places`);
    }
    if (!Array.isArray(perks) || perks.length === 0 || perks.some(p => typeof p !== 'string' || !p.trim())) {
      throw new Error(`pricing/tiers.json ${id} perks must be a non-empty array of strings`);
    }
    if (price === 0) {
      if (period !== null || checkoutKey !== null || thankYou !== undefined) {
        throw new Error(`pricing/tiers.json free tier ${id} must have null period and checkoutKey and no thankYou`);
      }
      if (!cta || typeof cta !== 'object' || Array.isArray(cta) ||
          typeof cta.label !== 'string' || !cta.label.trim() ||
          typeof cta.href !== 'string' || (!cta.href.startsWith('/') || cta.href.startsWith('//') || /[\\\s\p{Cc}]/u.test(cta.href))) {
        throw new Error(`pricing/tiers.json free tier ${id} needs a relative cta {label, href}`);
      }
      return { id, name: name.trim(), price, period: null, checkoutKey: null, cta: { label: cta.label.trim(), href: cta.href }, perks: perks.map(p => p.trim()) };
    }
    if (period !== 'month') {
      throw new Error(`pricing/tiers.json paid tier ${id} period must be "month"`);
    }
    if (typeof checkoutKey !== 'string' || !TIER_ID.test(checkoutKey) || seenCheckoutKeys.has(checkoutKey)) {
      throw new Error(`pricing/tiers.json paid tier ${id} needs a unique slug checkoutKey`);
    }
    if (cta !== undefined) {
      throw new Error(`pricing/tiers.json paid tier ${id} must not define cta`);
    }
    if (thankYou !== undefined && (typeof thankYou !== 'string' || !thankYou.trim())) {
      throw new Error(`pricing/tiers.json paid tier ${id} needs non-empty thankYou text when supplied`);
    }
    seenCheckoutKeys.add(checkoutKey);
    return { id, name: name.trim(), price, period, checkoutKey, perks: perks.map(p => p.trim()), thankYou: thankYou?.trim() };
  });
}

const paidKeys = tiers => tiers.filter(tier => tier.price > 0).map(tier => tier.checkoutKey);

function checkCheckoutKeys(checkout, keys) {
  if (!checkout || typeof checkout !== 'object' || Array.isArray(checkout) ||
      Object.keys(checkout).length !== keys.length || !keys.every(key => Object.hasOwn(checkout, key))) {
    throw new Error(`pricing/checkout.json keys must match the paid tiers: ${keys.join(', ')}`);
  }
}

export function readCheckout(text = readFileSync(checkoutFile, 'utf8'), keys = paidKeys(readTiers())) {
  const checkout = JSON.parse(text);
  checkCheckoutKeys(checkout, keys);
  return Object.fromEntries(keys.map(key => [key, parseCheckout(checkout[key])]));
}

function escapeHtml(value) {
  return value.replace(/[&"<>]/g, char => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[char]);
}

export function checkoutControl(tier, url) {
  const href = parseCheckout(url);
  if (!href) {
    const waitId = `price-wait-${escapeHtml(tier)}`;
    return `<button class="price-subscribe" type="button" disabled data-checkout aria-describedby="${waitId}">Coming soon</button><p class="price-wait" id="${waitId}">Checkout is not open yet.</p>`;
  }
  return `<a class="price-subscribe" href="${escapeHtml(href)}" rel="noreferrer" data-checkout>Subscribe</a>`;
}

function renderTiers(tiers, checkout) {
  checkCheckoutKeys(checkout, paidKeys(tiers));
  return tiers.map(tier => {
    const cardClass = tier.price > 0 ? 'price-card price-supporter' : 'price-card';
    const headingId = `price-${escapeHtml(tier.id)}`;
    const amount = tier.price === 0
      ? `<p class="price-amount"><b>$0</b></p>`
      : `<p class="price-amount"><b>$${tier.price}</b> <span>per ${escapeHtml(tier.period)}</span></p>`;
    const items = tier.perks.map(perk => `          <li>${escapeHtml(perk)}</li>`).join('\n');
    const action = tier.price === 0
      ? `<a class="price-get" href="${escapeHtml(tier.cta.href)}">${escapeHtml(tier.cta.label)}</a>`
      : checkoutControl(tier.checkoutKey, checkout[tier.checkoutKey]);
    return [
      `      <article class="${cardClass}" aria-labelledby="${headingId}">`,
      `        <h2 id="${headingId}">${escapeHtml(tier.name)}</h2>`,
      `        ${amount}`,
      '        <ul>',
      items,
      '        </ul>',
      `        ${action}`,
      '      </article>',
    ].join('\n');
  }).join('\n');
}

export function withCheckout(html, checkout, tiers = readTiers()) {
  const cardsSlot = '<template data-slot="checkout"></template>';
  const thanksSlot = '<template data-slot="checkout-thanks"></template>';
  if (html.split(cardsSlot).length !== 2 || html.split(thanksSlot).length !== 2) {
    throw new Error('the pricing page needs one checkout slot and one checkout thank-you slot');
  }
  const thanks = tiers.filter(tier => tier.price > 0).map(tier => {
    const message = tier.thankYou ?? `Thank you for supporting OpenWiz on the ${tier.name} tier!`;
    return `<p class="price-thanks" data-subscribed="${escapeHtml(tier.checkoutKey)}" hidden>${escapeHtml(message)}</p>`;
  }).join('\n    ');
  const cards = renderTiers(tiers, checkout === undefined ? readCheckout(undefined, paidKeys(tiers)) : checkout);
  return html.replace(thanksSlot, () => thanks).replace(cardsSlot, () => cards.trimStart());
}
