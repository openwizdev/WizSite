// The app's Context panel (#4900, CW6 of #4892) draws openwiz.context-window.v1 reports in the browser.
// tests/context-fixtures/ holds byte-identical copies of OpenWiz contracts/fixtures/context-window/reports/
// (full.json, moved.json) at 2ed322c; when the contract's golden reports change, copy them again.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import vm from 'node:vm';

const ROOT = new URL('../', import.meta.url);
const FIX = new URL('context-fixtures/', import.meta.url);
const SITE = 'https://openwiz.dev';
const HARNESS = `${SITE}/__context-panel/`;
const GOLDEN = ['full', 'moved'];
const text = url => readFile(url, 'utf8');

async function loadContext() {
  const file = new URL('app/pages/context.js', ROOT);
  assert.ok(existsSync(file), 'the app has no Context panel script (app/pages/context.js)');
  const pages = [];
  const OW = { page: page => pages.push(page), ui: {} };
  vm.runInNewContext(await text(file), { window: { OW }, OW, console });
  assert.ok(OW.context, 'app/pages/context.js gives no OW.context reader');
  assert.deepEqual(pages.map(p => p.id), ['context']);
  return OW.context;
}

// The exact lines the panel hands over for full.json's one appliable recommendation, written out by hand.
const FULL_LINES = {
  'ctx-15ad451728095739': 'Run `openwiz context apply ctx-15ad451728095739` in this project to preview turning off deploy-staging and release-notes for this project in Claude Code; show me the preview, and apply it with `openwiz context apply ctx-15ad451728095739 --yes` only after I say yes.',
};

describe('the Context panel reader', () => {
  let context;
  before(async () => { context = await loadContext(); });

  for (const name of GOLDEN) {
    test(`${name}: the golden report reads whole, unchanged`, async () => {
      const raw = await text(new URL(`${name}.json`, FIX));
      const got = context.read(raw);
      assert.equal(got.state, 'report');
      assert.deepEqual(JSON.parse(JSON.stringify(got.report)), JSON.parse(raw));
    });
  }

  test('another version, or no schema, reads as unknown; a broken v1 report is refused whole', async () => {
    const good = JSON.parse(await text(new URL('full.json', FIX)));
    assert.deepEqual({ ...context.read(JSON.stringify({ ...good, schema: 'openwiz.context-window.v2' })) }, { state: 'other', schema: 'openwiz.context-window.v2' });
    assert.equal(context.read(JSON.stringify({ kind: 'report' })).state, 'other');
    assert.equal(context.read('{"schema": "openwiz.context-window.v1", "kind": "report"').state, 'unreadable');
    const broken = [
      r => { r.extra = true; },
      r => { r.agents[0].items[13].tokens = { state: 'unknown', reason: 'not-started', value: 0 }; },
      r => { r.agents[0].items[13].tokens = { state: 'estimate', value: -1 }; },
      r => { delete r.agents[0].totals.unknown_items; },
      r => { r.agents.reverse(); },
      r => { r.agents[1] = { agent: 'codex', status: 'installed' }; },
      r => { delete r.agents[0].items[0].triggers; },
      r => { r.agents[0].items[7].triggers = { state: 'count', value: 0 }; },
      r => { r.recommendations[0].id = 'ctx-1'; },
      r => { r.recommendations[0].apply.setting.file = '/home/someone/.claude/settings.json'; },
      r => { r.recommendations[1].apply = { state: 'cant-apply' }; },
      r => { r.window.days = 7; },
      r => { r.project.folder = '/abs/synthetic-app'; },
      r => { r.estimate.margins.claude = { status: 'measured', low_percent: -5 }; },
      r => { r.kind = 'apply'; },
    ];
    for (const [i, breakIt] of broken.entries()) {
      const copy = structuredClone(good);
      breakIt(copy);
      assert.equal(context.read(JSON.stringify(copy)).state, 'unreadable', `case ${i} taken: ${breakIt}`);
    }
  });

  test('only an appliable recommendation gets a line, and it is exactly the hand-written one', async () => {
    const report = context.read(await text(new URL('full.json', FIX))).report;
    const lines = Object.fromEntries(report.recommendations.map(r => [r.id, context.line(r)]));
    assert.deepEqual(lines, { ...FULL_LINES, 'ctx-039d1588529974e9': null, 'ctx-232600f76dee7d62': null });
  });
});

function chromePath() {
  const found = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium',
    '/usr/bin/chromium-browser'].find(path => path && existsSync(path));
  assert.ok(found, 'no Chrome or Chromium found; set CHROME');
  return found;
}

async function launch() {
  const profile = await mkdtemp(join(tmpdir(), 'context-page-'));
  const child = spawn(chromePath(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
    '--disable-sync', '--no-sandbox', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((resolve, reject) => {
    let out = '';
    child.stderr.on('data', chunk => {
      out += chunk;
      const match = out.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) resolve(match[1]);
    });
    child.on('exit', code => reject(new Error(`browser exited (${code}): ${out.slice(-400)}`)));
  });
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let next = 0;
  const waiting = new Map();
  const listeners = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id && waiting.has(message.id)) {
      const { resolve, reject } = waiting.get(message.id);
      waiting.delete(message.id);
      message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result);
    } else if (message.method) listeners.forEach(listener => listener(message));
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++next;
    waiting.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const close = async () => {
    socket.close();
    child.kill();
    await new Promise(resolve => child.once('exit', resolve));
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
  };
  return { send, on: listener => listeners.push(listener), close };
}

// The panel at its seam: the app's own ui.js and ember.css with context.js and context.css, served from the tree,
// every request logged and anything else refused.
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,">
<link rel="stylesheet" href="/app/ember.css"><link rel="stylesheet" href="/app/pages/context.css">
<script src="/app/ui.js" defer></script><script src="/app/pages/context.js" defer></script><script src="/__context-panel/start.js" defer></script>
</head><body><main><h1>Context</h1><div class="page-body"></div></main></body></html>`;
const START = 'const body = document.querySelector(".page-body"); const page = OW.pages.find(p => p.id === "context");'
  + ' page.render(body, {}); page.render(body, {}); window.__ready = true;';
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript' };

async function open(browser) {
  const log = [];
  const problems = [];
  const { browserContextId } = await browser.send('Target.createBrowserContext');
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  browser.on(async message => {
    if (message.sessionId !== sessionId) return;
    if (message.method === 'Fetch.requestPaused') {
      const { requestId, request } = message.params;
      log.push({ method: request.method, url: request.url, body: request.postData || '' });
      const url = new URL(request.url);
      let body = null;
      let type = 'html';
      if (request.url === HARNESS) body = PAGE;
      else if (url.pathname === '/__context-panel/start.js') [body, type] = [START, 'js'];
      else if (url.origin === SITE && ['/app/ember.css', '/app/ui.js', '/app/pages/context.js', '/app/pages/context.css'].includes(url.pathname)) {
        [body, type] = [await text(new URL(url.pathname.slice(1), ROOT)), url.pathname.split('.').pop()];
      }
      if (body === null) {
        if (!/\/fonts\//.test(url.pathname)) problems.push(`refused ${request.method} ${request.url}`);
        await send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
        return;
      }
      await send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: TYPES[type] }],
        body: Buffer.from(body).toString('base64') }).catch(() => {});
    }
    if (message.method === 'Runtime.exceptionThrown') {
      problems.push(`exception: ${message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text}`);
    }
  });
  await browser.send('Browser.grantPermissions', { origin: SITE, browserContextId, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
  await send('Runtime.enable');
  await send('DOM.enable');
  const page = {
    log, problems, send,
    async run(expression) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(`page error: ${exceptionDetails.exception?.description || exceptionDetails.text}`);
      return result.value;
    },
    async until(expression, what, ms = 8000) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await page.run(`(() => { try { return !!(${expression}); } catch { return false; } })()`)) return;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      assert.fail(`timed out waiting for ${what}; page text: ${(await page.run('document.body.innerText')).slice(0, 800)}`);
    },
    paste: report => page.run(`(() => { const a = document.querySelector('.context-paste'); a.value = ${JSON.stringify(report)};
      [...document.querySelectorAll('button')].find(b => b.textContent === 'Show the report').click(); })()`),
    out: () => page.run(`document.querySelector('.context-out').innerText.replace(/\\s+/g, ' ')`),
    close: async () => {
      await browser.send('Target.closeTarget', { targetId });
      await browser.send('Target.disposeBrowserContext', { browserContextId });
    },
  };
  await send('Page.navigate', { url: HARNESS });
  await page.until('window.__ready && document.querySelector(".context-paste")', 'the Context panel');
  return page;
}

const cardText = (page, agent) => page.run(`document.querySelector('.context-agent.${agent}').innerText.replace(/\\s+/g, ' ')`);

describe('the Context panel in a browser', () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(async () => { await browser?.close(); });

  for (const name of GOLDEN) {
    test(`${name}: every item, count, total and recommendation the report holds, unknown never as zero`, async () => {
      const raw = await text(new URL(`${name}.json`, FIX));
      const report = JSON.parse(raw);
      const page = await open(browser);
      await page.paste(raw);
      await page.until(`document.querySelector('.context-agent')`, 'the agents');
      const out = await page.out();
      assert.match(out, /read 2026-11-30 12:00 UTC, with skill use counted over the 14 days from 2026-11-16 12:00 UTC to 2026-11-30 12:00 UTC/);
      for (const a of report.agents) {
        const card = await cardText(page, a.agent);
        if (a.status === 'not-installed') { assert.match(card, /Not installed on this computer\./); continue; }
        const plus = a.totals.unknown_items ? `, plus ${a.totals.unknown_items} item${a.totals.unknown_items === 1 ? '' : 's'} of unknown size` : '';
        assert.ok(card.includes(`about ${a.totals.known_tokens} tokens load before you type${plus}`), `${a.agent} total: ${card}`);
        assert.ok(!/: about 0\b/.test(card), `a kind of unknown size reads as about 0: ${card}`);
        const rows = await page.run(`[...document.querySelectorAll('.context-agent.${a.agent} .context-item')].map(r => r.innerText.replace(/\\s+/g, ' '))`);
        assert.equal(rows.length, a.items.length);
        a.items.forEach((item, i) => {
          assert.ok(rows[i].startsWith(`${item.name} `), `row ${i}: ${rows[i]}`);
          if (item.tokens.state === 'estimate') assert.ok(rows[i].includes(`about ${item.tokens.value} tokens`), rows[i]);
          else assert.ok(rows[i].includes('unknown (') && !/\b0 tokens/.test(rows[i]), `unknown read as a number: ${rows[i]}`);
          if (item.triggers?.state === 'count') assert.ok(rows[i].includes(`used ${item.triggers.value} time`), rows[i]);
          if (item.triggers?.state === 'unknown') assert.ok(rows[i].includes('use unknown (') && !/used 0/.test(rows[i]), rows[i]);
          assert.equal(rows[i].includes('on demand'), item.loads === 'on-demand', rows[i]);
        });
      }
      const recs = await page.run(`[...document.querySelectorAll('.context-rec')].map(r => ({ text: r.innerText.replace(/\\s+/g, ' '),
        line: r.querySelector('.context-line')?.textContent ?? null }))`);
      assert.equal(recs.length, report.recommendations.length);
      report.recommendations.forEach((rec, i) => {
        assert.ok(recs[i].text.includes(rec.id) && recs[i].text.includes(`saves about ${rec.tokens_saved} tokens`) && recs[i].text.includes(rec.reason), recs[i].text);
        assert.equal(recs[i].line, FULL_LINES[rec.id] ?? null);
        if (rec.apply.state === 'cant-apply') assert.ok(recs[i].text.includes(`Can't be applied. ${rec.apply.reason}`), recs[i].text);
      });
      if (!report.recommendations.length) assert.match(out, /Nothing to turn off\./);
      assert.deepEqual(page.problems, []);
      await page.close();
    });
  }

  test('a copied line is the exact line; the page sends nothing carrying the report, and only ever loaded itself', async () => {
    const raw = await text(new URL('full.json', FIX));
    const page = await open(browser);
    const loaded = page.log.length;
    await page.paste(raw);
    await page.until(`document.querySelector('.context-rec')`, 'the recommendations');
    await page.run(`[...document.querySelectorAll('.context-rec button')][0].click()`);
    await page.until(`document.querySelector('.context-rec .handoff').innerText.startsWith('Copied.')`, 'the copy');
    assert.equal(await page.run('navigator.clipboard.readText()'), FULL_LINES['ctx-15ad451728095739']);
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.deepEqual(page.log.slice(loaded), [], 'a request after the page loaded');
    assert.ok(page.log.every(r => r.method === 'GET' && r.body === '' && !r.url.includes('synthetic-app')), JSON.stringify(page.log));
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test('a report of another version reads as unknown and draws nothing from it', async () => {
    const page = await open(browser);
    const other = JSON.parse(await text(new URL('full.json', FIX)));
    other.schema = 'openwiz.context-window.v2';
    await page.paste(JSON.stringify(other));
    await page.until(`document.querySelector('.context-out .unknown')`, 'the unknown note');
    const out = await page.out();
    assert.match(out, /^Unknown\. This report is in the format openwiz\.context-window\.v2, and this panel reads only openwiz\.context-window\.v1\./);
    assert.ok(!out.includes('pdf-tools') && !out.includes('tokens'), out);
    await page.close();
  });

  test('a failed read keeps the pasted text and shows nothing from it; the fixed paste and a report file then draw', async () => {
    const raw = await text(new URL('moved.json', FIX));
    const page = await open(browser);
    const cut = raw.slice(0, 200);
    await page.paste(cut);
    await page.until(`document.querySelector('.context-out .unknown')`, 'the failed read');
    assert.match(await page.out(), /^Unknown\. This report couldn't be read \(it is not JSON\), so nothing from it is shown\./);
    assert.equal(await page.run(`document.querySelector('.context-paste').value`), cut);
    await page.paste(raw);
    await page.until(`document.querySelector('.context-agent.codex')`, 'the fixed report');
    const dir = await mkdtemp(join(tmpdir(), 'context-file-'));
    const other = JSON.parse(await text(new URL('full.json', FIX)));
    await writeFile(join(dir, 'report.json'), JSON.stringify(other));
    const { root } = await page.send('DOM.getDocument', {});
    const { nodeId } = await page.send('DOM.querySelector', { nodeId: root.nodeId, selector: '.context-file input' });
    await page.send('DOM.setFileInputFiles', { nodeId, files: [join(dir, 'report.json')] });
    await page.until(`document.querySelectorAll('.context-rec').length === 3`, 'the opened file');
    await rm(dir, { recursive: true, force: true });
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test('phone and desktop widths: nothing runs off the side', async () => {
    const page = await open(browser);
    await page.paste(await text(new URL('full.json', FIX)));
    await page.until(`document.querySelector('.context-rec')`, 'the report');
    for (const [width, mobile] of [[390, true], [1440, false]]) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: mobile ? 2 : 1, mobile });
      await new Promise(resolve => setTimeout(resolve, 300));
      assert.ok(await page.run('document.documentElement.scrollWidth') <= width, `wider than ${width}px`);
      if (process.env.CONTEXT_SHOTS) {
        const height = await page.run('Math.ceil(document.documentElement.scrollHeight)');
        await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
        const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
        await writeFile(join(process.env.CONTEXT_SHOTS, `context-${width}.png`), Buffer.from(data, 'base64'));
      }
    }
    await page.close();
  });
});
