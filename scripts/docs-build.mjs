import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { devNull, homedir } from 'node:os';
import { join, posix, resolve } from 'node:path';

const REVISION = /^[0-9a-f]{40}$/;
const REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const ROUTE = /^\/docs\/(?:[a-z0-9-]+\/)*$/;
export const DOCS_CHECK = '.github/workflows/docs-commands.yml';
const ISOLATED = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))),
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: devNull, GIT_TERMINAL_PROMPT: '0',
};

export const defaultCache = () => resolve(process.env.DOCS_CHECKOUTS || join(homedir(), '.cache', 'openwiz-docs'));
const pin = ({ repository, revision }) => `${repository}@${revision}`;
const refuse = why => { throw new Error(`docs-build: ${why}`); };

function safePath(path) {
  return typeof path === 'string' && path !== '' && !path.startsWith('/') && !path.includes('\\')
    && posix.normalize(path) === path && !path.split('/').includes('..');
}

const validEdits = edits => Array.isArray(edits) && edits.length > 0
  && edits.every(edit => edit !== null && typeof edit === 'object' && !Array.isArray(edit)
    && Object.keys(edit).sort().join() === 'find,replace' && typeof edit.find === 'string' && edit.find !== '' && typeof edit.replace === 'string')
  && new Set(edits.map(({ find }) => find)).size === edits.length;

function applyEdits(markdown, page, source) {
  let text = markdown;
  for (const { find, replace } of page.edits ?? []) {
    const count = text.split(find).length - 1;
    if (count !== 1) refuse(`${pin(source)}: ${page.source}: an edit's text is found ${count} times at its pin, not once: ${find}`);
    text = text.replace(find, () => replace);
  }
  return text;
}

export function checkManifest(sources) {
  if (!Array.isArray(sources) || !sources.length) refuse('the manifest needs a list of sources');
  const routes = new Set();
  for (const source of sources) {
    const { repository, revision, pages } = source ?? {};
    if (!REPOSITORY.test(repository ?? '')) refuse(`invalid repository: ${repository}`);
    if (!REVISION.test(revision ?? '')) refuse(`${repository}: the pin must be a full 40-hex commit`);
    if (!Array.isArray(pages) || !pages.length) refuse(`${repository}: no pages`);
    for (const page of pages) {
      if (!safePath(page?.source)) refuse(`${repository}: invalid source path: ${page?.source}`);
      if (!ROUTE.test(page.route ?? '')) refuse(`${repository}: invalid docs route: ${page.route}`);
      if (routes.has(page.route)) refuse(`two pages use the route ${page.route}`);
      if (page.title !== undefined && (typeof page.title !== 'string' || !page.title.trim())) refuse(`${repository}: invalid title for ${page.source}`);
      if (page.edits !== undefined && !validEdits(page.edits)) refuse(`${repository}: invalid edits for ${page.source}`);
      routes.add(page.route);
    }
  }
  return sources;
}

export async function readManifest(url) {
  let data;
  try {
    data = JSON.parse(await readFile(url, 'utf8'));
  } catch {
    refuse(`cannot read the docs sources manifest ${url}`);
  }
  return checkManifest(data?.sources);
}

const git = (dir, ...args) => execFileSync('git', ['-c', 'credential.helper=', '-c', `core.hooksPath=${devNull}`, '-c', 'core.fsmonitor=false',
  '-c', 'protocol.file.allow=always', '-C', dir, ...args], { encoding: 'utf8', env: ISOLATED, stdio: ['ignore', 'pipe', 'pipe'], timeout: 120_000 });

export async function saveCheckout(source, cache = defaultCache(), url = `https://github.com/${source.repository}.git`) {
  const [owner, name] = source.repository.split('/');
  const parent = join(cache, owner, name);
  const files = [DOCS_CHECK, ...source.pages.map(({ source: path }) => path)].sort();
  const target = join(parent, `${source.revision}-${createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12)}`);
  if (existsSync(target)) return target;
  await mkdir(parent, { recursive: true });
  const staging = await mkdtemp(join(parent, '.staging-'));
  try {
    try {
      git(staging, 'init', '-q');
      git(staging, 'fetch', '-q', '--depth', '1', '--no-tags', '--filter=blob:none', '--', url, source.revision);
    } catch {
      refuse(`${pin(source)}: could not fetch the pinned commit`);
    }
    git(staging, 'sparse-checkout', 'set', '--no-cone', ...files.map(path => `/${path}`));
    git(staging, 'checkout', '-q', '--detach', source.revision);
    if (git(staging, 'rev-parse', 'HEAD').trim() !== source.revision) refuse(`${pin(source)}: the saved checkout is at another commit`);
    if (!existsSync(join(staging, DOCS_CHECK))) refuse(`${pin(source)}: the pinned commit does not run the docs-commands check (${DOCS_CHECK})`);
    await rename(staging, target);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return target;
}

const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const stripTags = text => text.replace(/<\/?[A-Za-z][^<>]*>|<!--[\s\S]*?-->/g, '');
const plain = text => stripTags(text).replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*_]/g, '').trim();

export function slug(text) {
  return plain(text).toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');
}

export function destination(href, from, source, routes) {
  let target = href.trim();
  if (target.startsWith('#')) return target.length > 1 ? target : null;
  const own = target.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|tree)\/[^/#?]+(\/[^?#]*)?(\?[^#]*)?(#.*)?$/i);
  if (own && own[1].toLowerCase() === source.repository.toLowerCase()) target = `${own[2] || '/'}${own[4] ?? ''}`;
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(target) || target.startsWith('//')) {
    return /^https?:\/\/[^\s"<>]+$/i.test(target) ? target : null;
  }
  const [beforeFragment, fragment] = target.split('#', 2);
  const path = beforeFragment.split('?')[0];
  const joined = path.startsWith('/') ? path.slice(1) : posix.join(posix.dirname(from), path);
  const resolved = posix.normalize(joined || '.').replace(/(.)\/$/, '$1');
  if (resolved === '..' || resolved.startsWith('../') || /[\s"<>\\]/.test(resolved)) return null;
  const tail = fragment ? `#${fragment}` : '';
  const route = routes.get(resolved);
  if (route) return route + tail;
  const kind = path.endsWith('/') || resolved === '.' ? 'tree' : 'blob';
  return `https://github.com/${source.repository}/${kind}/${source.revision}/${resolved === '.' ? '' : resolved}${tail}`;
}

function spans(text, link) {
  const anchors = [];
  const out = text.replace(/(!?)\[([^\]]*)\]\(\s*<?([^()\s<>]*(?:\([^()\s]*\)[^()\s<>]*)*)>?(?:\s+"[^"]*")?\s*\)/g, (_, image, label, href) => {
    const body = spans(label, link);
    const to = image ? null : link(href);
    anchors.push(to ? `<a href="${escape(to)}">${body}</a>` : body);
    return `\u0001${anchors.length - 1}\u0001`;
  });
  return escape(out)
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])\*(?=\S)([^*]*?\S)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/\u0001(\d+)\u0001/g, (_, i) => anchors[i]);
}

function inline(text, link) {
  const codes = [];
  const marked = text.replace(/[\u0000\u0001]/g, '').replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, __, code) => {
    codes.push(`<code>${escape(code.trim())}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  return spans(stripTags(marked), link).replace(/\u0000(\d+)\u0000/g, (_, i) => codes[i]);
}

const cells = row => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(cell => cell.trim());

export function render(markdown, link) {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  const ids = new Map();
  let title = '';
  let i = 0;
  const paragraph = [];
  const flush = () => {
    if (paragraph.length) html.push(`<p>${inline(paragraph.join(' '), link)}</p>`);
    paragraph.length = 0;
  };
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/);
    if (fence) {
      flush();
      const body = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++]);
      i += 1;
      const language = /^[A-Za-z0-9_+-]+$/.test(fence[2]) ? ` class="language-${fence[2]}"` : '';
      html.push(`<!--email_off--><pre tabindex="0"><code${language}>${escape(body.map(text => `${text}\n`).join(''))}</code></pre><!--/email_off-->`);
      continue;
    }
    const heading = line.match(/^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) {
      flush();
      const level = heading[1].length;
      const base = slug(heading[2]);
      const seen = ids.get(base) ?? 0;
      ids.set(base, seen + 1);
      const id = seen ? `${base}-${seen}` : base;
      if (!title && level === 1) title = plain(heading[2]);
      html.push(`<h${level} id="${escape(id)}">${inline(heading[2], link)}</h${level}>`);
      i += 1;
      continue;
    }
    if (/^\s*$/.test(line)) { flush(); i += 1; continue; }
    if (/^ {0,3}<(?:!--|\/?[A-Za-z])/.test(line)) {
      flush();
      while (i < lines.length && !/^\s*$/.test(lines[i])) i += 1;
      continue;
    }
    if (/^ {0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); html.push('<hr>'); i += 1; continue; }
    if (/^ {0,3}>/.test(line)) {
      flush();
      const quote = [];
      while (i < lines.length && /^ {0,3}>/.test(lines[i])) quote.push(lines[i++].replace(/^ {0,3}> ?/, ''));
      html.push(`<blockquote>${render(quote.join('\n'), link).html}</blockquote>`);
      continue;
    }
    if (line.trim().startsWith('|') && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? '')) {
      flush();
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cells(lines[i++]));
      html.push(`<div class="docs-table" tabindex="0"><table><thead><tr>${head.map(cell => `<th>${inline(cell, link)}</th>`).join('')}</tr></thead><tbody>${
        rows.map(row => `<tr>${row.map(cell => `<td>${inline(cell, link)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    const item = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (item) {
      flush();
      const ordered = /\d/.test(item[2]);
      const items = [];
      while (i < lines.length) {
        const next = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (next && /\d/.test(next[2]) === ordered) items.push([next[3]]);
        else if (next || /^\s*$/.test(lines[i]) || !/^\s/.test(lines[i])) break;
        else items.at(-1).push(lines[i].trim());
        i += 1;
      }
      const tag = ordered ? 'ol' : 'ul';
      html.push(`<${tag}>${items.map(parts => `<li>${inline(parts.join(' '), link)}</li>`).join('')}</${tag}>`);
      continue;
    }
    paragraph.push(line.trim());
    i += 1;
  }
  flush();
  return { title, html: html.join('\n') };
}

export async function buildDocs(sources, checkoutOf) {
  checkManifest(sources);
  const pages = new Map();
  for (const source of sources) {
    const dir = await checkoutOf(source);
    const routes = new Map(source.pages.map(page => [page.source, page.route]));
    for (const page of source.pages) {
      let markdown;
      try {
        markdown = await readFile(join(dir, page.source), 'utf8');
      } catch {
        refuse(`${pin(source)}: ${page.source} is missing at its pin`);
      }
      const { title, html } = render(applyEdits(markdown, page, source), href => destination(href, page.source, source, routes));
      pages.set(page.route, {
        title: page.title ?? (title || posix.basename(page.source, '.md')),
        article: html,
        repository: source.repository,
        revision: source.revision,
        source: page.source,
        edits: page.edits?.length ?? 0,
      });
    }
  }
  return pages;
}

const fill = (template, values) => template.replace(/<template data-slot="docs-([a-z]+)"><\/template>/g, (slot, name) => {
  if (!Object.hasOwn(values, name)) refuse(`docs-site/page.html: unknown slot ${name}`);
  return values[name];
});

export function renderPage(template, page) {
  const github = `https://github.com/${page.repository}/blob/${page.revision}/${page.source}`;
  return fill(template, {
    title: escape(`${page.title} · OpenWiz docs`),
    source: `<p class="docs-source">From <a href="${escape(github)}">${escape(page.repository)}/${escape(page.source)}</a> at <code>${page.revision.slice(0, 12)}</code>${page.edits ? `, with ${page.edits} edit${page.edits === 1 ? '' : 's'} by openwiz.dev listed in scripts/docs-sources.json` : ''}</p>`,
    article: `<article class="docs-article" data-docs-repository="${escape(page.repository)}" data-docs-revision="${page.revision}">\n${page.article}\n</article>`,
  });
}

export const pageFile = route => `${route.slice(1)}index.html`;
