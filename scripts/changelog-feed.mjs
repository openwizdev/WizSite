import { site } from './registry.mjs';

export const FEED_PATH = 'changelog/feed.xml';
const changelog = new URL('changelog/', site).href;
const self = new URL(FEED_PATH, site).href;
const emptyUpdated = '1970-01-01T00:00:00Z';
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;', '\r': '&#13;' };

function xml(text) {
  if (/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(text)) {
    throw new Error('Changelog feed text contains a character forbidden in XML');
  }
  return text.replace(/[&<>"'\r]/g, character => entities[character]);
}

function updated(release) {
  const stamp = `${release.date}T00:00:00Z`;
  const date = new Date(stamp);
  if (Number.isNaN(date.valueOf()) || date.toISOString() !== `${release.date}T00:00:00.000Z`) {
    throw new Error('Changelog feed requires a valid release date');
  }
  return stamp;
}
const bulletLines = bullets => bullets.map(bullet => `- ${bullet}`).join('\n');

function entry(release, stamp) {
  const notes = xml(release.notes);
  const content = release.areas
    ? release.areas.map(area => `${area.name}\n${bulletLines(area.bullets)}`).join('\n\n')
    : bulletLines(release.bullets);
  return `  <entry>
    <id>${notes}</id>
    <title>${xml(release.name)}</title>
    <updated>${stamp}</updated>
    <link rel="alternate" href="${notes}"/>
    <summary>${xml(release.headline)}</summary>
    <content type="text">${xml(content)}</content>
  </entry>\n`;
}

export function renderFeed(releases, live) {
  const shown = live ? releases : [];
  const dates = shown.map(updated);
  const latest = dates.toSorted().at(-1) ?? emptyUpdated;
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${self}</id>
  <title>OpenWiz Changelog</title>
  <updated>${latest}</updated>
  <author><name>OpenWiz</name></author>
  <link rel="self" type="application/atom+xml" href="${self}"/>
  <link rel="alternate" href="${changelog}"/>
${shown.map((release, index) => entry(release, dates[index])).join('')}</feed>
`;
}
