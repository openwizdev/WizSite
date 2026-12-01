import { readFileSync } from 'node:fs';

const file = new URL('../pricing/checkout.json', import.meta.url);

const tiers = ['apprentice', 'wizard', 'archmage'];

function parseCheckout(value, tier) {
  if (typeof value !== 'string') throw new Error(`pricing/checkout.json ${tier} must be a string`);
  const url = value.trim();
  if (!url) return '';
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`pricing/checkout.json ${tier} must be an https URL`);
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || !parsed.hostname) {
    throw new Error(`pricing/checkout.json ${tier} must be an https URL with no username or password`);
  }
  return url;
}

export function readCheckout(text = readFileSync(file, 'utf8')) {
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).length !== tiers.length || !tiers.every(tier => Object.hasOwn(data, tier))) {
    throw new Error('pricing/checkout.json needs exactly apprentice, wizard and archmage');
  }
  return Object.fromEntries(tiers.map(tier => [tier, parseCheckout(data[tier], tier)]));
}

function escapeAttr(value) {
  return value.replace(/[&"<>]/g, char => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[char]);
}

export function checkoutControl(tier, url) {
  const href = parseCheckout(url, tier);
  if (!href) {
    return `<button class="price-subscribe" type="button" disabled data-checkout aria-describedby="price-wait-${tier}">Coming soon</button><p class="price-wait" id="price-wait-${tier}">Checkout is not open yet.</p>`;
  }
  return `<a class="price-subscribe" href="${escapeAttr(href)}" rel="noreferrer" data-checkout>Subscribe</a>`;
}

export function withCheckout(html, checkout = readCheckout()) {
  for (const tier of tiers) {
    const slot = `<template data-slot="checkout-${tier}"></template>`;
    if (html.split(slot).length !== 2) throw new Error(`the pricing page needs one ${tier} checkout slot`);
    html = html.replace(slot, () => checkoutControl(tier, checkout[tier]));
  }
  return html;
}
