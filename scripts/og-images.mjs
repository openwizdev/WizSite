import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pageFile, site, siteRegistry } from './registry.mjs';

const ROOT = new URL('../', import.meta.url);
const MANIFEST = 'brand/og/manifest.json';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const pageKey = ({ title, section }) => sha256(JSON.stringify([title, section]));
const indexable = registry => [...registry.values()].filter(page => page.indexable);
const shareTags = /<meta (?:property="og:image(?::(?:alt|width|height))?"|name="twitter:image") content="[^"]*">/g;
const escape = text => text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function imageFile(name, hash) {
  if (!/^(?:[\w.-]+\/)*[\w.-]+\.html$/.test(name) || name.split('/').some(part => part === '.' || part === '..')
      || !/^[0-9a-f]{64}$/.test(hash)) {
    throw new Error('Invalid share image record');
  }
  return `brand/og/cards/${name.slice(0, -5)}.${hash.slice(0, 12)}.png`;
}

async function brandAssets(base) {
  const [template, background, font] = await Promise.all(
    ['brand/og/card.js', 'brand/og.png', 'fonts/Geist-var.woff2'].map(path => readFile(new URL(path, base))),
  );
  const stamp = sha256(JSON.stringify([template, background, font].map(sha256)));
  return { template, background, font, stamp };
}

async function readManifest(base) {
  const data = JSON.parse(await readFile(new URL(MANIFEST, base), 'utf8'));
  return { brand: data.brand, images: new Map(Object.entries(data.images)) };
}

function checkPng(bytes, name) {
  if (bytes.length < 33 || bytes.subarray(0, 16).toString('hex') !== '89504e470d0a1a0a0000000d49484452'
      || bytes.readUInt32BE(16) !== 1200 || bytes.readUInt32BE(20) !== 630) {
    throw new Error(`${name}: expected a 1200 × 630 share PNG`);
  }
}

export async function loadShareImages(registry, base = ROOT) {
  const [{ stamp }, manifest] = await Promise.all([brandAssets(base), readManifest(base)]);
  const pages = indexable(registry);
  const stale = name => new Error(`${name}: stale share images; run node scripts/og-images.mjs`);
  if (manifest.brand !== stamp || manifest.images.size !== pages.length) throw stale(MANIFEST);
  const images = new Map();
  const digests = new Set();
  for (const page of pages) {
    const name = pageFile(page.path);
    const pin = manifest.images.get(name);
    if (pin?.key !== pageKey(page)) throw stale(name);
    const file = imageFile(name, pin.sha256);
    if (digests.has(pin.sha256)) throw new Error(`${name}: duplicate share image`);
    digests.add(pin.sha256);
    const bytes = await readFile(new URL(file, base));
    if (sha256(bytes) !== pin.sha256) throw stale(file);
    checkPng(bytes, file);
    images.set(page.path, { file, bytes });
  }
  return images;
}

export function withShareImage(html, title, file) {
  const end = '<!-- metadata:end -->';
  const stop = html.indexOf('</head>');
  const head = html.slice(0, stop);
  if (stop < 0 || !head.includes(end)) throw new Error('A share image needs a page metadata slot');
  const url = new URL(file, site).href;
  const tags = [
    `<meta property="og:image" content="${url}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    `<meta property="og:image:alt" content="${escape(title)}">`,
    `<meta name="twitter:image" content="${url}">`,
  ];
  return head.replace(shareTags, '').replace(end, () => tags.join('\n') + '\n' + end) + html.slice(stop);
}

function chromePath() {
  const found = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(path => path && existsSync(path));
  if (!found) throw new Error('Set CHROME to Chrome or Chromium to regenerate share images');
  return found;
}

async function renderBatch(pages, assets, temp, chrome) {
  const data = JSON.stringify({
    pages: pages.map(({ title, section }) => ({ title, section })),
    background: assets.background.toString('base64'), font: assets.font.toString('base64'),
  });
  const browser = spawn(chrome, [
    '--headless=new', '--no-sandbox', '--disable-background-networking', '--no-first-run',
    `--user-data-dir=${join(temp, 'profile')}`, '--remote-debugging-pipe', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const input = browser.stdio[3];
  const responses = browser.stdio[4].setEncoding('utf8');
  const output = responses[Symbol.asyncIterator]();
  let browserError;
  browser.on('error', error => { browserError = error; });
  input.on('error', error => { browserError = error; });
  const closed = new Promise(resolve => browser.once('close', resolve));
  const timeout = setTimeout(() => {
    browserError = new Error('Share image renderer timed out');
    responses.destroy(browserError);
  }, 60000);

  let id = 0;
  let buffer = '';
  async function call(method, params, sessionId) {
    const request = ++id;
    input.write(JSON.stringify({ id: request, method, params, sessionId }) + '\0');
    for (;;) {
      const end = buffer.indexOf('\0');
      if (end < 0) {
        const chunk = await output.next();
        if (chunk.done) throw browserError ?? new Error('Share image renderer stopped');
        buffer += chunk.value;
        continue;
      }
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (message.id !== request) continue;
      if (message.error) throw new Error(`Share image renderer: ${message.error.message}`);
      return message.result;
    }
  }

  try {
    const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
    const { result, exceptionDetails } = await call('Runtime.evaluate', {
      expression: `(async () => { ${assets.template.toString()}\nreturn render(${data}); })()`,
      awaitPromise: true, returnByValue: true,
    }, sessionId);
    if (exceptionDetails || !Array.isArray(result.value) || result.value.length !== pages.length) {
      throw new Error('Share image renderer did not return a complete batch');
    }
    return result.value.map(value => Buffer.from(value, 'base64'));
  } finally {
    clearTimeout(timeout);
    browser.kill();
    input.destroy();
    responses.destroy();
    await closed;
  }
}

export async function regenerateShareImages(registry, base = ROOT) {
  const assets = await brandAssets(base);
  const previous = await readManifest(base).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return { images: new Map() };
  });
  const oldFiles = [...previous.images].map(([name, pin]) => imageFile(name, pin.sha256));
  const pages = indexable(registry);
  const chrome = chromePath();
  const temp = await mkdtemp(join(tmpdir(), 'wizsite-share-'));
  const og = new URL('brand/og/', base);
  let stage;
  const ready = new Map();
  try {
    await mkdir(og, { recursive: true });
    stage = pathToFileURL(await mkdtemp(fileURLToPath(new URL('.render-', og))) + '/');
    for (let offset = 0; offset < pages.length; offset += 16) {
      const batch = pages.slice(offset, offset + 16);
      const renders = await renderBatch(batch, assets, temp, chrome);
      for (const [i, page] of batch.entries()) {
        const name = pageFile(page.path);
        const bytes = renders[i];
        checkPng(bytes, name);
        const pin = { key: pageKey(page), sha256: sha256(bytes) };
        const file = imageFile(name, pin.sha256);
        const target = new URL(file, stage);
        await mkdir(new URL('./', target), { recursive: true });
        await writeFile(target, bytes);
        ready.set(file, { name, pin });
      }
    }
    const manifest = { brand: assets.stamp, images: Object.fromEntries([...ready.values()].map(({ name, pin }) => [name, pin])) };
    const stagedManifest = new URL('manifest.json', stage);
    await writeFile(stagedManifest, JSON.stringify(manifest, null, 2) + '\n');
    for (const file of ready.keys()) {
      const target = new URL(file, base);
      await mkdir(new URL('./', target), { recursive: true });
      await rename(new URL(file, stage), target);
    }
    await rename(stagedManifest, new URL(MANIFEST, base));
    for (const file of oldFiles) if (!ready.has(file)) await rm(new URL(file, base), { force: true });
  } finally {
    if (stage) await rm(stage, { recursive: true, force: true });
    await rm(temp, { recursive: true, force: true });
  }
  return ready.size;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const count = await regenerateShareImages(siteRegistry());
  console.log(`Prepared ${count} share images.`);
}
