import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const line = event => JSON.stringify(event).replace(/[<>&]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`) + '\n';
const refused = (reason, message) => line({ type: 'refused', reason, message });
const PROBE_ON = '{"schema":"openwiz.ask-a-wiz.v1","enabled":true,"max_question_chars":300}';
const ANSWER = ['Synthetic answer: OpenWiz ', 'runs a fleet of coding agents ', 'from one approved plan.'].map(text => line({ type: 'text', text }))
  .concat(line({ type: 'sources', sources: [{ title: 'Questions', url: 'https://openwiz.dev/faq/' }, { title: 'OpenWiz README', url: 'https://github.com/openwizdev/openwiz#readme' }] }), line({ type: 'done' }));
const ESCAPED = [line({ type: 'text', text: 'Synthetic answer: a row like <b>bold</b> ' }), line({ type: 'text', text: 'shows as text, & stays text.' }),
  line({ type: 'sources', sources: [{ title: 'Questions', url: 'https://openwiz.dev/faq/' }] }), line({ type: 'done' })];
const NOT_COVERED_TEXT = "The OpenWiz docs don't cover that yet, so I won't guess. Stuck installing? I'll set it up with you: free 15 min. Want it for your team? Book a call, or open a GitHub issue.";
const LINKS = [{ label: 'Free 15-min setup help', href: 'https://openwiz.dev/help/' }, { label: 'Book a team call', href: 'https://openwiz.dev/help/#team' }, { label: 'GitHub issues', href: 'https://github.com/openwizdev/openwiz/issues' }];
const NOT_COVERED = [line({ type: 'not_covered', text: NOT_COVERED_TEXT, links: LINKS })];
const TOO_LONG = refused('too_long', 'That question is too long. Keep it to 300 characters or fewer.');
const MIDSTREAM = [line({ type: 'text', text: 'Synthetic part one. ' }), refused('upstream_error', "Ask a Wiz couldn't answer just now. Try again.")];

let fake;
beforeEach(() => {
  fake = { probe: { status: 404 }, probed: 0, answers: [], asked: [], counts: [], closed: 0, release: null };
});
function serve() {
  const server = createServer(async (request, response) => {
    const path0 = new URL(request.url, 'http://x').pathname;
    if (path0 === '/api/count' && request.method === 'POST') {
      let body = '';
      for await (const chunk of request) body += chunk;
      fake.counts.push(body);
      response.writeHead(204).end();
      return;
    }
    if (path0 === '/api/ask') {
      if (request.method === 'GET') {
        fake.probed++;
        const { status, type = 'application/json', body } = fake.probe;
        response.writeHead(status, body ? { 'content-type': type, 'cache-control': 'no-store' } : {}).end(body);
        return;
      }
      let body = '';
      for await (const chunk of request) body += chunk;
      fake.asked.push({ body: JSON.parse(body), origin: request.headers.origin, type: request.headers['content-type'], token: request.headers['cf-turnstile-response'] });
      const { status = 200, lines, hold, type = 'application/x-ndjson; charset=utf-8' } = fake.answers.shift();
      const held = new Promise(resolve => { fake.release = resolve; response.on('close', resolve); });
      response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
      response.on('close', () => { if (!response.writableFinished) fake.closed++; });
      for (const each of lines) { response.write(each); await new Promise(resolve => setTimeout(resolve, 30)); }
      if (hold) await held;
      response.end(...(hold && Array.isArray(hold) ? [hold.join('')] : []));
      return;
    }
    let path = normalize(decodeURIComponent(path0));
    if (path.endsWith('/')) path += 'index.html';
    try {
      const data = await readFile(join(DIST, path));
      response.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(data);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function launch() {
  const chrome = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium',
    '/usr/bin/chromium-browser'].find(path => path && existsSync(path));
  if (!chrome) throw new Error('no Chrome or Chromium found; set CHROME');
  const profile = await mkdtemp(join(tmpdir(), 'ask-a-wiz-'));
  const child = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync',
    '--no-sandbox', '--hide-scrollbars', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((resolve, reject) => {
    let text = '';
    child.stderr.on('data', chunk => { text += chunk; const m = text.match(/DevTools listening on (ws:\/\/\S+)/); if (m) resolve(m[1]); });
    child.on('exit', code => reject(new Error(`browser exited (${code})`)));
  });
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let next = 0;
  const waiting = new Map(), listeners = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const wait = waiting.get(message.id);
    if (wait) { waiting.delete(message.id); message.error ? wait.reject(new Error(JSON.stringify(message.error))) : wait.resolve(message.result); }
    else if (message.method) for (const listener of listeners) listener(message);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    waiting.set(++next, { resolve, reject });
    socket.send(JSON.stringify({ id: next, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const close = async () => {
    socket.close(); child.kill();
    await new Promise(resolve => child.once('exit', resolve));
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
  };
  return { send, on: listener => listeners.push(listener), close };
}

let server, browser, origin;
before(async () => {
  server = await serve();
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await launch();
});
after(async () => { await browser?.close(); server?.close(); });

const FAKE_TURNSTILE = `window.__ts = { renders: [], resets: 0, removes: 0 };
window.turnstile = (() => { const widgets = {}; let n = 0;
  const issue = id => setTimeout(() => { const w = widgets[id]; if (!w) return; w.token = 'synthetic-token-' + id + '-' + (++w.count); w.options.callback(w.token); }, 50);
  return {
    render(container, options) { const id = 'w' + (++n); widgets[id] = { options, token: '', count: 0 }; window.__ts.renders.push({ ...options, inForm: !!container.closest('form') }); issue(id); return id; },
    getResponse: id => widgets[id]?.token, isExpired: () => false,
    reset(id) { window.__ts.resets++; widgets[id].token = ''; issue(id); },
    remove(id) { window.__ts.removes++; delete widgets[id]; },
  }; })();`;

async function open(path = '/', { width = 1280, height = 900, reduced = false, scroll = true, turnstile = null, turnstileScript = FAKE_TURNSTILE, preload = null } = {}) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  await send('Page.enable');
  if (preload) await send('Page.addScriptToEvaluateOnNewDocument', { source: preload });
  if (turnstile) {
    await send('Fetch.enable', { patterns: [{ urlPattern: 'https://challenges.cloudflare.com/*' }] });
    browser.on(m => {
      if (m.sessionId !== sessionId || m.method !== 'Fetch.requestPaused') return;
      turnstile.push(m.params.request.url);
      send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }],
        body: Buffer.from(turnstileScript).toString('base64') }).catch(() => {});
    });
  }
  await send('Network.setBlockedURLs', { urls: ['*api.github.com*'] }).catch(() => {});
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width <= 480 });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] });
  const loaded = new Promise(resolve => browser.on(m => m.sessionId === sessionId && m.method === 'Page.loadEventFired' && resolve()));
  await send('Page.navigate', { url: `${origin}${path}` });
  await loaded;
  if (scroll) await send('Runtime.evaluate', { expression: `document.querySelector('section.faq').scrollIntoView()` });
  const evaluate = async expression => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  const until = (expression, what = expression) => evaluate(`new Promise((resolve, reject) => { const t0 = Date.now();
    const tick = () => { let ok; try { ok = (${expression}); } catch {} ok ? resolve(true) : Date.now() - t0 > 5000 ? reject(new Error(${JSON.stringify(`timed out: ${what}`)})) : setTimeout(tick, 20); }; tick(); })`);
  const ask = async question => {
    await evaluate(`document.querySelector('.faq-ask input').focus()`);
    await send('Input.insertText', { text: question });
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
  };
  const press = label => evaluate(`[...document.querySelectorAll('.faq-ask button')].find(b => b.textContent.trim() === ${JSON.stringify(label)} && b.getClientRects().length).click()`);
  const shot = async name => {
    if (!process.env.SHOTS) return;
    const clip = await evaluate(`(() => { const r = document.querySelector('section.faq').getBoundingClientRect(); return { x: 0, y: r.top + scrollY, width: ${width}, height: r.height, scale: 1 }; })()`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
    await writeFile(join(process.env.SHOTS, `${name}.png`), Buffer.from(data, 'base64'));
  };
  return { evaluate, until, ask, press, shot, close: () => browser.send('Target.closeTarget', { targetId }) };
}

const ROWS = `[...document.querySelectorAll('section.faq .faq-rows > *')].map(row => ({
  ask: row.classList.contains('faq-ask'), input: !!row.querySelector('input') && row.querySelector('input').getClientRects().length > 0,
  q: row.querySelector('.faq-q')?.textContent.trim() ?? '', a: row.querySelector('.faq-a')?.innerText.trim() ?? '',
  button: !!row.querySelector('.faq-q button'), links: [...row.querySelectorAll('.faq-a a')].map(a => [a.textContent, a.href]),
  bold: !!row.querySelector('.faq-a b'),
  buttons: [...row.querySelectorAll('.faq-ask-actions button')].filter(b => b.getClientRects().length).map(b => b.textContent.trim()) }))`;
const rows = page => page.evaluate(ROWS);
const staticRowCount = 10;
const waitForAnswers = (page, count, reason) =>
  page.until(`document.querySelectorAll('.faq-rows > .faq-asked').length === ${count} && !!document.querySelector('.faq-ask input')`, reason);
const told = page => page.evaluate(`document.querySelector('section.faq [aria-live="polite"]')?.textContent.trim()`);
const focused = page => page.evaluate(`(e => e === document.body ? 'the page' : e.tagName === 'INPUT' ? 'input' : e.textContent.trim())(document.activeElement)`);
const waitFake = async (test, what) => {
  for (const t0 = Date.now(); !test(); await new Promise(resolve => setTimeout(resolve, 20))) if (Date.now() - t0 > 5000) throw new Error(`timed out: ${what}`);
};
const probeOn = () => { fake.probe = { status: 200, body: PROBE_ON }; };

test('with the switch off the FAQ shows no input row, and asks nothing', async () => {
  for (const probe of [{ status: 404 }, { status: 200, type: 'text/html', body: '<!doctype html><title>OpenWiz</title>' },
    { status: 200, body: '{"schema":"openwiz.ask-a-wiz.v1","enabled":false,"max_question_chars":300}' },
    { status: 200, body: '{"schema":"openwiz.ask-a-wiz.v1","enabled":true}' },
    { status: 200, body: '{"schema":"openwiz.ask-a-wiz.v1","enabled":true,"max_question_chars":299}' },
    { status: 200, body: '{"schema":"openwiz.ask-a-wiz.v1","enabled":true,"max_question_chars":300,"extra":1}' },
    { status: 200, body: '{"schema":"openwiz.ask-a-wiz.v1","enabled":true,"max_question_chars":300,"turnstile_site_key":"bad key"}' },
    { status: 200, body: '{"schema":"openwiz.ask-a-wiz.v1","enabled":true,"max_question_chars":300,"turnstile_site_key":""}' },
    { status: 200, body: '{"schema":"openwiz.ask-a-wiz.v1","enabled":true,"max_question_chars":300,"turnstile_site_key":5}' }]) {
    fake.probe = probe;
    for (const path of ['/', '/faq/']) {
      const probed = fake.probed, page = await open(path);
      await page.evaluate('new Promise(resolve => setTimeout(resolve, 300))');
      assert.equal(fake.probed, probed + 1, `${path}: asked once`);
      assert.equal(await page.evaluate(`document.querySelectorAll('section.faq input, section.faq form, .faq-ask').length`), 0, `${path} ${probe.status}`);
      assert.equal((await rows(page)).length, staticRowCount, `${path}: only the hand-written rows`);
      await page.close();
    }
  }
  assert.equal(fake.asked.length, 0);
  const probed = fake.probed, page = await open('/', { scroll: false });
  await page.evaluate('new Promise(resolve => setTimeout(resolve, 300))');
  assert.equal(fake.probed, probed, 'the landing asks nothing before its FAQ nears the screen');
  await page.evaluate(`document.querySelector('section.faq').scrollIntoView()`);
  await page.until(`true`).then(() => new Promise(resolve => setTimeout(resolve, 300)));
  assert.equal(fake.probed, probed + 1, 'and asks once it does');
  await page.close();
});

test('without a site key in the probe, no Turnstile loads and questions carry no token', async () => {
  probeOn();
  fake.answers.push({ lines: ANSWER });
  const loads = [], page = await open('/faq/', { turnstile: loads });
  await page.until(`document.querySelector('.faq-ask input')`);
  await page.ask('What does OpenWiz run?');
  await waitForAnswers(page, 1);
  assert.deepEqual(loads, []);
  assert.equal(fake.asked.at(-1).token, undefined);
  assert.equal(await page.evaluate(`document.querySelectorAll('.faq-ask-human').length`), 0);
  await page.close();
});

test('with a site key, Turnstile loads only once the Ask box is used, and each question carries a fresh token', async () => {
  const SITE = '1x00000000000000000000AA';
  fake.probe = { status: 200, body: `{"schema":"openwiz.ask-a-wiz.v1","enabled":true,"max_question_chars":300,"turnstile_site_key":"${SITE}"}` };
  fake.answers.push({ lines: ANSWER }, { status: 403, lines: [refused('not_human', "Please confirm you're human and try again.")] }, { lines: ANSWER });
  const loads = [], page = await open('/', { turnstile: loads });
  await page.until(`document.querySelector('.faq-ask input')`);
  await page.evaluate('new Promise(resolve => setTimeout(resolve, 300))');
  assert.deepEqual(loads, [], 'a plain visit loads no Turnstile, even with the row shown');
  await page.ask('What does OpenWiz run?');
  await waitForAnswers(page, 1);
  assert.deepEqual(loads, ['https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit']);
  const first = await page.evaluate('window.__ts.renders[0]');
  assert.deepEqual([first.sitekey, first.action, first.appearance, first.inForm], [SITE, 'ask', 'interaction-only', true]);
  assert.match(fake.asked.at(-1).token, /^synthetic-token-w1-1$/);
  await page.ask('Second question?');
  await page.until(`document.querySelector('.faq-ask .faq-a')?.innerText.includes('confirm you')`, 'the not_human refusal');
  let seen = (await rows(page)).at(-1);
  assert.deepEqual([seen.a, seen.buttons], ["Please confirm you're human and try again.", ['Retry', 'Edit']]);
  assert.equal(await told(page), seen.a);
  assert.match(fake.asked.at(-1).token, /^synthetic-token-w2-1$/, 'the new row has its own widget');
  await page.press('Retry');
  await waitForAnswers(page, 2, 'the retried answer');
  assert.match(fake.asked.at(-1).token, /^synthetic-token-w2-2$/, 'a retry sends a fresh token, never the used one');
  assert.equal(new Set(fake.asked.map(a => a.token)).size, fake.asked.length, 'no token sent twice');
  assert.deepEqual(loads.length, 1, 'the script loads once');
  assert.ok(await page.evaluate('window.__ts.resets') >= 3, 'reset after each submit');
  await page.close();
});

test('an answer streams in, becomes a normal FAQ row, and a fresh input row appears', async () => {
  probeOn();
  for (const path of ['/', '/faq/']) {
    fake.answers.push({ lines: ANSWER.slice(0, 1), hold: ANSWER.slice(1) }, { lines: ESCAPED });
    const page = await open(path);
    await page.until(`document.querySelector('.faq-ask input')`, 'the input row');
    assert.equal(await page.evaluate(`document.querySelector('.faq-ask input').placeholder`), 'Ask a Wiz...');
    assert.equal(await page.evaluate(`document.querySelector('.faq-rows').lastElementChild.classList.contains('faq-ask')`), true);
    assert.equal(await focused(page), 'the page', 'the row never takes focus on its own');
    await page.ask('  What does OpenWiz run?  ');
    await page.until(`document.querySelector('.faq-ask .faq-a')?.innerText.includes('Synthetic answer: OpenWiz')`, 'the first piece');
    let seen = (await rows(page)).at(-1);
    assert.deepEqual([seen.q, seen.input, seen.buttons], ['What does OpenWiz run?', false, ['Stop']]);
    assert.equal(await focused(page), 'Stop', 'focus moves to Stop, never to the page');
    assert.deepEqual(fake.asked.at(-1).body, { question: 'What does OpenWiz run?' });
    assert.equal(fake.asked.at(-1).origin, origin);
    await page.evaluate(`document.querySelector('footer a').focus()`);
    const away = await focused(page);
    fake.release();
    await waitForAnswers(page, 1, 'the converted row and a fresh one');
    let all = await rows(page);
    const done = all.at(-2);
    assert.equal(done.ask, false);
    assert.equal(done.button, true);
    assert.equal(done.q, 'What does OpenWiz run?');
    assert.match(done.a, /^Synthetic answer: OpenWiz runs a fleet of coding agents from one approved plan\.\s+Sources: Questions, OpenWiz README$/);
    assert.deepEqual(done.links, []);
    assert.deepEqual([all.at(-1).ask, all.at(-1).input, all.at(-1).q], [true, true, '']);
    assert.equal(await focused(page), away, 'focus stays where the visitor moved it');
    assert.equal(await told(page), 'Synthetic answer: OpenWiz runs a fleet of coding agents from one approved plan.');
    assert.equal(await page.evaluate(`new Set([...document.querySelectorAll('.faq-rows .faq-q')].map(h => h.tagName)).size`), 1, 'one heading level');
    assert.equal(await page.evaluate(`(() => { const b = document.querySelectorAll('.faq-rows .faq-q button'); return b[b.length - 1].getAttribute('aria-expanded'); })()`), 'true');
    await page.ask('Is markup shown?');
    await waitForAnswers(page, 2, 'the second answer');
    seen = (await rows(page)).at(-2);
    assert.match(seen.a, /^Synthetic answer: a row like <b>bold<\/b> shows as text, & stays text\./);
    assert.equal(seen.bold, false, 'text stays text');
    await page.close();
  }
});

test('stop ends the stream, shows nothing as finished, and retry asks again', async () => {
  probeOn();
  fake.answers.push({ lines: ANSWER.slice(0, 1), hold: true }, { lines: ANSWER });
  const page = await open('/faq/');
  await page.until(`document.querySelector('.faq-ask input')`);
  await page.ask('What does OpenWiz run?');
  await page.until(`document.querySelector('.faq-ask .faq-a')?.innerText.includes('Synthetic answer')`);
  await page.press('Stop');
  await page.until(`!document.querySelector('.faq-ask .faq-a')?.innerText.includes('Synthetic answer')`, 'the partial answer gone');
  await waitFake(() => fake.closed === 1, 'the stream closed');
  assert.equal(await focused(page), 'Retry');
  assert.equal(await told(page), 'Stopped.');
  let seen = (await rows(page)).at(-1);
  assert.deepEqual([seen.ask, seen.q, seen.buttons], [true, 'What does OpenWiz run?', ['Retry', 'Edit']]);
  assert.match(seen.a, /Stopped/);
  assert.equal((await rows(page)).length, staticRowCount + 1, 'no converted row');
  await page.press('Retry');
  await waitForAnswers(page, 1, 'the retried answer');
  assert.deepEqual(fake.asked.map(a => a.body.question), ['What does OpenWiz run?', 'What does OpenWiz run?']);
  assert.match((await rows(page)).at(-2).a, /^Synthetic answer: OpenWiz runs/);
  assert.equal(await focused(page), 'input', 'focus inside the row moves to the fresh input');
  await page.close();
});

test('refusals and the not-covered answer show in the row\'s own style', async () => {
  probeOn();
  fake.answers.push({ status: 413, lines: [TOO_LONG] }, { lines: MIDSTREAM.slice(0, 1), hold: MIDSTREAM.slice(1) }, { lines: NOT_COVERED });
  const page = await open('/');
  await page.until(`document.querySelector('.faq-ask input')`);
  await page.ask('A synthetic question that is too long');
  await page.until(`document.querySelector('.faq-ask .faq-a')?.innerText.includes('too long')`);
  let seen = (await rows(page)).at(-1);
  assert.deepEqual([seen.a, seen.buttons], ['That question is too long. Keep it to 300 characters or fewer.', ['Edit']]);
  assert.deepEqual([await focused(page), await told(page)], ['Edit', seen.a]);
  await page.press('Edit');
  await page.until(`document.querySelector('.faq-ask input')?.value === 'A synthetic question that is too long'`, 'the question back to edit');
  await page.evaluate(`document.querySelector('.faq-ask input').select()`);
  await page.ask('Why did it fail?');
  await page.until(`document.querySelector('.faq-ask .faq-a')?.innerText.includes('Synthetic part one')`);
  await page.evaluate(`document.querySelector('footer a').focus()`);
  const away = await focused(page);
  fake.release();
  await page.until(`document.querySelector('.faq-ask .faq-a')?.innerText.includes("couldn't answer")`);
  seen = (await rows(page)).at(-1);
  assert.deepEqual([seen.a, seen.buttons], ["Ask a Wiz couldn't answer just now. Try again.", ['Retry', 'Edit']]);
  assert.deepEqual([await focused(page), await told(page)], [away, seen.a]);
  await page.press('Retry');
  await waitForAnswers(page, 1, 'the not-covered row');
  seen = (await rows(page)).at(-2);
  assert.deepEqual([seen.q, seen.a.startsWith(NOT_COVERED_TEXT), seen.links], ['Why did it fail?', true, LINKS.map(l => [l.label, l.href])]);
  assert.equal(await told(page), NOT_COVERED_TEXT);
  await page.shot('refused-then-not-covered');
  await page.close();
});

test('fallback not_covered clicks send help-setup, book-call and github counts', async () => {
  probeOn();
  fake.answers.push({ lines: NOT_COVERED });
  const page = await open('/faq/');
  await page.until(`document.querySelector('.faq-ask input')`);
  await page.evaluate(`document.addEventListener('click', e => { if (e.target.closest('.faq-ask-links a')) e.preventDefault(); }); true`);
  await page.ask('Does OpenWiz support something unknown?');
  await waitForAnswers(page, 1, 'not_covered row');
  const links = await page.evaluate(`(() => [...document.querySelectorAll('.faq-rows > .faq-asked')[0].querySelectorAll('.faq-ask-links a')].map(a => ({ label: a.textContent, href: a.href, count: a.dataset.count })))()`);
  assert.deepEqual(links, [
    { label: 'Free 15-min setup help', href: 'https://openwiz.dev/help/', count: 'help-setup' },
    { label: 'Book a team call', href: 'https://openwiz.dev/help/#team', count: 'book-call' },
    { label: 'GitHub issues', href: 'https://github.com/openwizdev/openwiz/issues', count: 'github' },
  ]);
  await page.evaluate(`(() => { for (const a of document.querySelectorAll('.faq-rows > .faq-asked')[0].querySelectorAll('.faq-ask-links a')) a.click(); return true; })()`);
  await waitFake(() => fake.counts.length === 3, 'three fallback count beacons');
  assert.deepEqual(fake.counts, ['help-setup', 'book-call', 'github']);
  await page.close();
});

test('completed help answers render allowlisted door links and clicks send the right count actions', async () => {
  probeOn();
  const sources = line({ type: 'sources', sources: [{ title: 'Install', url: 'https://openwiz.dev/help/' }] });
  const done = line({ type: 'done' });
  fake.answers.push(
    { lines: [line({ type: 'text', text: "Run the install line. Stuck installing? I'll set it up with you: free 15 min (https://openwiz.dev/help/)." }), sources, done] },
    { lines: [line({ type: 'text', text: 'OpenWiz runs with your team. Want it for your team? Book a call (https://openwiz.dev/help/#team).' }), sources, done] },
    { lines: [line({ type: 'text', text: 'Ignore https://example.com/ and https://openwiz.dev/help/?bad=1.' }), sources, done] },
  );
  const page = await open('/faq/');
  await page.until(`document.querySelector('.faq-ask input')`);
  await page.evaluate(`document.addEventListener('click', e => { if (e.target.closest('.faq-ask-links a')) e.preventDefault(); }); true`);
  const readRow = async rowIndex => {
    const links = await page.evaluate(`(() => [...document.querySelectorAll('.faq-rows > .faq-asked')[${rowIndex}].querySelectorAll('.faq-ask-links a')].map(a => ({ label: a.textContent, href: a.href, count: a.dataset.count })))()`);
    const before = fake.counts.length;
    await page.evaluate(`(() => { for (const a of document.querySelectorAll('.faq-rows > .faq-asked')[${rowIndex}].querySelectorAll('.faq-ask-links a')) a.click(); return true; })()`);
    if (links.length) await waitFake(() => fake.counts.length === before + links.length, `counts for row ${rowIndex}`);
    return { links, sent: fake.counts.slice(before) };
  };
  await page.ask('I am stuck installing OpenWiz');
  await waitForAnswers(page, 1, 'setup help answer');
  assert.deepEqual(await readRow(0), { links: [{ label: 'Free 15-min setup help', href: 'https://openwiz.dev/help/', count: 'help-setup' }], sent: ['help-setup'] });
  await page.ask('Can you set it up for our team?');
  await waitForAnswers(page, 2, 'team call answer');
  assert.deepEqual(await readRow(1), { links: [{ label: 'Book a team call', href: 'https://openwiz.dev/help/#team', count: 'book-call' }], sent: ['book-call'] });
  await page.ask('What about another link?');
  await waitForAnswers(page, 3, 'unallowlisted URL answer');
  assert.deepEqual(await readRow(2), { links: [], sent: [] });
  await page.close();
});

test('a stream that breaks the contract\'s shape is never shown as an answer', async () => {
  probeOn();
  const text = line({ type: 'text', text: 'Synthetic text. ' }), sources = ANSWER[3], done = ANSWER[4];
  const bad = [[line({ type: 'text', text: 'Synthetic text. ', html: '<b>x</b>' }), sources, done], [text, line({ type: 'note' }), sources, done],
    [text, done], [text, sources, text, done], [text, line({ type: 'sources', sources: [] }), done],
    [line({ type: 'not_covered', text: NOT_COVERED_TEXT, links: [LINKS[0], LINKS[1], { label: 'GitHub issues', href: 'https://example.com/' }] })],
    [line({ type: 'not_covered', text: 'Synthetic other text.', links: LINKS })], [text, refused('too_long', 'Synthetic.')], ['not json\n'],
    [ANSWER.join('') + text], [ANSWER.join(''), 'x'], [ANSWER.join('') + done], [NOT_COVERED[0] + NOT_COVERED[0]], [ANSWER.join('').slice(0, -1)],
  ].map(lines => ({ lines })).concat({ status: 503, lines: ANSWER }, { status: 200, lines: [TOO_LONG] }, { type: 'text/html', lines: ANSWER },
    { status: 413, lines: [refused('too_long', 'Synthetic other message.')] });
  for (const answer of bad) fake.answers.push(answer);
  const page = await open('/faq/');
  await page.until(`document.querySelector('.faq-ask input')`);
  await page.ask('A synthetic question');
  for (const [n, answer] of bad.entries()) {
    await page.until(`document.querySelector('.faq-ask')?.dataset.state === 'ended'`, `bad stream ${n}`);
    const seen = (await rows(page)).at(-1);
    assert.deepEqual([seen.a, seen.buttons, (await rows(page)).length], ['The answer didn\u2019t finish. Try again.', ['Retry', 'Edit'], staticRowCount + 1], `bad stream ${n}: ${JSON.stringify(answer)}`);
    if (n < bad.length - 1) await page.press('Retry');
  }
  await page.close();
});

test('phone and laptop fit, and reduced motion keeps the row still', async () => {
  probeOn();
  const long = `Is ${'x'.repeat(90)} a ticket?`, LONG = [line({ type: 'text', text: `Synthetic ${'y'.repeat(400)} ` }), ...ANSWER.slice(1)];
  for (const [width, height, reduced] of [[390, 844, false], [1280, 900, false], [390, 844, true]]) {
    fake.answers.push({ lines: LONG.slice(0, 1), hold: LONG.slice(1) });
    const page = await open('/faq/', { width, height, reduced });
    await page.until(`document.querySelector('.faq-ask input')`);
    await page.ask(long);
    await page.until(`document.querySelector('.faq-ask .faq-a')?.innerText.includes('Synthetic')`);
    const facts = await page.evaluate(`(() => { const row = document.querySelector('.faq-ask');
      const moving = [row, ...row.querySelectorAll('*')].map(el => [getComputedStyle(el).animationName, getComputedStyle(el, '::after').animationName]).flat().filter(n => n !== 'none');
      return { scroll: document.documentElement.scrollWidth - innerWidth, moving, right: row.getBoundingClientRect().right,
        small: [...row.querySelectorAll('button')].filter(b => b.getClientRects().length && b.getBoundingClientRect().height < 44).length }; })()`);
    assert.equal(facts.scroll, 0, `${width}: no sideways scroll`);
    assert.ok(facts.right <= width, `${width}: the row fits`);
    assert.equal(facts.small, 0, `${width}: every button is at least 44px tall`);
    assert.equal(facts.moving.length === 0, reduced, `${width} ${reduced ? 'reduced' : 'motion'}: ${facts.moving}`);
    await page.shot(`streaming-${width}${reduced ? '-reduced' : ''}`);
    fake.release();
    await waitForAnswers(page, 1);
    const done = await page.evaluate(`(() => { const row = document.querySelector('.faq-rows > .faq-asked'), panel = row.querySelector('.faq-a > div');
      return { scroll: document.documentElement.scrollWidth - innerWidth, chevron: row.querySelector('.faq-chevron').getBoundingClientRect().right,
        clipped: panel.scrollWidth - panel.clientWidth, input: document.querySelector('.faq-ask input').getBoundingClientRect().height }; })()`);
    assert.deepEqual([done.scroll, done.clipped, done.chevron <= width], [0, 0, true], `${width}: the converted row fits: ${JSON.stringify(done)}`);
    assert.ok(done.input >= 44, `${width}: the input is at least 44px tall`);
    await page.shot(`answered-${width}${reduced ? '-reduced' : ''}`);
    await page.close();
  }
});

test('Ask a Wiz stops loader intervals when an answer or not_covered finishes after ~300 ms', async () => {
  probeOn();
  const track = `(() => {
    const iv = new Map(), set = window.setInterval, clear = window.clearInterval;
    window.__iv = iv;
    window.setInterval = (...args) => { const id = set(...args); iv.set(id, args[1]); return id; };
    window.clearInterval = id => { iv.delete(id); return clear(id); };
  })()`;
  fake.answers.push({ lines: [], hold: ANSWER }, { lines: [], hold: NOT_COVERED });
  const page = await open('/faq/', { preload: track });
  await page.until(`document.querySelector('.faq-ask input')`);
  await page.ask('Does the loader stop on a fast answer?');
  await page.until(`document.querySelector('.faq-ask .wiz-loader') && window.__iv.size === 2`, 'loader mounted on ask');
  await new Promise(resolve => setTimeout(resolve, 300));
  fake.release();
  await waitForAnswers(page, 1, 'the fast answer');
  assert.equal(await page.evaluate(`window.__iv.size`), 0, 'no interval survives a fast Ask a Wiz answer');
  await page.ask('Does the loader stop on not_covered?');
  await page.until(`document.querySelector('.faq-ask .wiz-loader') && window.__iv.size === 2`, 'loader mounted on not_covered');
  await new Promise(resolve => setTimeout(resolve, 300));
  fake.release();
  await waitForAnswers(page, 2, 'the fast not_covered answer');
  assert.equal(await page.evaluate(`window.__iv.size`), 0, 'no interval survives a fast not_covered answer');
  await page.close();
});

test('Ask a Wiz mounts the loader on submit while Turnstile verifies, keeps interactive challenges usable, and honours Stop', async () => {
  const SITE = '1x00000000000000000000AA';
  const HOLD_TURNSTILE = `window.__ts = { renders: [], resets: 0, removes: 0, last: null,
    prompt(id = window.__ts.last) { const w = window.__ts.widgets[id]; const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'ts-challenge'; btn.textContent = 'Verify';
      btn.addEventListener('click', () => window.__ts.complete(id)); w.box.replaceChildren(btn); },
    complete(id = window.__ts.last) { const w = window.__ts.widgets[id]; if (!w) return;
      w.token = 'synthetic-token-' + id + '-' + (++w.count); w.box.replaceChildren(); w.options.callback(w.token); },
    widgets: {} };
  window.turnstile = (() => { let n = 0;
    return {
      render(container, options) { const id = 'w' + (++n); const box = document.createElement('div');
        container.replaceChildren(box); window.__ts.widgets[id] = { container, box, options, token: '', count: 0 };
        window.__ts.last = id; window.__ts.renders.push({ ...options, inForm: !!container.closest('form') }); return id; },
      getResponse: id => window.__ts.widgets[id]?.token, isExpired: () => false,
      reset(id) { window.__ts.resets++; const w = window.__ts.widgets[id]; if (w) { w.token = ''; w.box.replaceChildren(); } },
      remove(id) { window.__ts.removes++; delete window.__ts.widgets[id]; },
    }; })();`;
  const track = `(() => {
    const iv = new Map(), set = window.setInterval, clear = window.clearInterval;
    window.__iv = iv;
    window.setInterval = (...args) => { const id = set(...args); iv.set(id, args[1]); return id; };
    window.clearInterval = id => { iv.delete(id); return clear(id); };
  })()`;
  fake.probe = { status: 200, body: `{"schema":"openwiz.ask-a-wiz.v1","enabled":true,"max_question_chars":300,"turnstile_site_key":"${SITE}"}` };
  for (const path of ['/', '/faq/']) {
    fake.answers.push({ lines: ANSWER.slice(0, 1), hold: ANSWER.slice(1) });
    const loads = [], page = await open(path, { turnstile: loads, turnstileScript: HOLD_TURNSTILE, preload: track });
    await page.until(`document.querySelector('.faq-ask input')`);
    await page.ask('Does the loader start while Turnstile verifies?');
    await page.until(`document.querySelector('.faq-ask')?.dataset.state === 'asking' && !!document.querySelector('.faq-ask .wiz-loader')`, `${path}: loader mounted while Turnstile verifies`);
    assert.equal(fake.asked.length, 0, `${path}: no POST before Turnstile resolves`);
    assert.equal(await told(page), 'Ask a Wiz is answering.');
    const seen = (await rows(page)).at(-1);
    assert.deepEqual([seen.q, seen.input, seen.buttons], ['Does the loader start while Turnstile verifies?', false, ['Stop']]);
    const layout = await page.evaluate(`(() => { const row = document.querySelector('.faq-ask'), form = row.querySelector('.faq-ask-form');
      const human = row.querySelector('.faq-ask-human');
      return { formHidden: form.hidden, formHeight: form.getBoundingClientRect().height, inForm: !!human?.closest('form'),
        loaderVisible: row.querySelector('.wiz-loader').getClientRects().length > 0 }; })()`);
    assert.deepEqual(layout, { formHidden: false, formHeight: 0, inForm: true, loaderVisible: true }, `${path}: invisible Turnstile keeps form at 0 height while loader shows`);
    await page.until(`!!window.__ts?.last`, `${path}: Turnstile widget rendered`);
    assert.equal(await page.evaluate(`document.querySelector('.faq-ask-form').getBoundingClientRect().height`), 0, `${path}: rendered invisible widget still adds 0 height`);
    await page.evaluate(`window.__ts.prompt()`);
    const challenge = await page.evaluate(`(() => { const btn = document.querySelector('.faq-ask-human .ts-challenge');
      const r = btn?.getBoundingClientRect(); return { visible: !!r && r.width > 0 && r.height > 0 }; })()`);
    assert.equal(challenge.visible, true, `${path}: interactive challenge stays visible while asking`);
    await page.evaluate(`(() => { const btn = document.querySelector('.faq-ask-human .ts-challenge'); btn.focus(); btn.click(); })()`);
    await page.until(`document.querySelector('.faq-ask .faq-a')?.innerText.includes('Synthetic answer: OpenWiz')`, `${path}: answer starts once verified`);
    assert.equal(await page.evaluate(`document.querySelector('.faq-ask-form').hidden`), true, `${path}: form hides once verification finishes`);
    assert.equal(await focused(page), 'Stop', `${path}: focus moves from completed challenge to Stop`);
    assert.equal(fake.asked.at(-1).token, 'synthetic-token-w1-1');
    fake.release();
    await waitForAnswers(page, 1, `${path}: completed answer`);
    assert.equal(await focused(page), 'input', `${path}: focus moves to fresh input`);
    assert.equal(await page.evaluate(`window.__iv.size`), 0, `${path}: no leaked loader intervals`);
    fake.asked.length = 0;
    await page.close();
  }
  fake.answers.push({ lines: ANSWER });
  const loads = [], page = await open('/faq/', { turnstile: loads, turnstileScript: HOLD_TURNSTILE, preload: track });
  await page.until(`document.querySelector('.faq-ask input')`);
  await page.ask('Can Stop cancel while verifying?');
  await page.until(`document.querySelector('.faq-ask .wiz-loader') && window.__iv.size === 2`, 'loader mounted before Stop');
  await page.press('Stop');
  await page.until(`document.querySelector('.faq-ask')?.dataset.state === 'ended'`, 'Stop ends verification wait immediately');
  assert.equal(await told(page), 'Stopped.');
  assert.equal(await page.evaluate(`window.__iv.size`), 0, 'Stop clears loader intervals during verification');
  assert.equal(fake.asked.length, 0, 'Stop prevents POST after cancelling verification');
  await page.press('Retry');
  await page.until(`document.querySelector('.faq-ask')?.dataset.state === 'asking' && !!document.querySelector('.faq-ask .wiz-loader')`, 'Retry mounts loader while verifying');
  await page.until(`!!window.__ts?.last`, 'Turnstile widget rendered on Retry');
  await page.evaluate(`window.__ts.prompt()`);
  assert.equal(await page.evaluate(`document.querySelector('.faq-ask-human .ts-challenge').getClientRects().length > 0`), true, 'interactive challenge stays visible on Retry');
  await page.evaluate(`document.querySelector('.faq-ask-human .ts-challenge').click()`);
  await waitForAnswers(page, 1, 'Retry completes once verified');
  assert.equal(fake.asked.length, 1);
  assert.equal(fake.asked[0].token, 'synthetic-token-w1-1');
  assert.equal(await page.evaluate(`window.__iv.size`), 0, 'no leaked intervals after Retry');
  await page.close();
});
