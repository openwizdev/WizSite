import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SITE, signIn, start } from './browser.mjs';

const ROOT = new URL('../../', import.meta.url);
const FORMS = new URL('fixtures/forms/', import.meta.url);

test('the app page loads the v2 spec card style and script the queue renders', async () => {
  const page = await readFile(new URL('app/index.html', ROOT), 'utf8');
  assert.match(page, /<link rel="stylesheet" href="\/app\/cards\/spec\.css">/);
  assert.match(page, /<script src="\/app\/cards\/spec\.js" defer><\/script>/);
});
const form = async name => JSON.parse(await readFile(new URL(name, FORMS), 'utf8'));

const GRAPH = {
  tickets: [
    { key: 'acme/factory#42', number: 42, title: 'Synthetic ticket: the list', url: 'https://github.com/acme/factory/issues/42',
      state: 'merged', gap: false, outside: false, blockers: [], missing: 0 },
    { key: 'acme/factory#43', number: 43, title: 'Synthetic ticket: done notes', url: 'https://github.com/acme/factory/issues/43',
      state: 'building', gap: false, outside: false, blockers: ['acme/factory#42'], missing: 0 },
  ],
  unknown: 0,
};

const FAKE = `(() => {
  const calls = window.calls = [];
  const issued = new WeakMap();
  const used = new WeakSet();
  const held = window.held = [];
  const sent = window.sent = [];
  let n = 0;
  const outcomes = window.outcomes = [];
  window.bodies = window.bodies || {};
  const snapshot = preview => JSON.stringify(preview);
  const track = preview => (issued.set(preview, { snapshot: snapshot(preview), confirmed: 0, posted: null }), preview);
  const tracked = preview => {
    const entry = issued.get(preview);
    return entry && entry.snapshot === snapshot(preview) ? entry : null;
  };
  const release = op => { const at = held.findIndex(p => p.op === op); if (at >= 0) held.splice(at, 1); };
  window.restore = preview => { held.push(track(preview)); return true; };
  OW.records = {
    enabled: () => true,
    dryRun: () => false,
    pending: () => held.slice(),
    async compose(action) {
      calls.push({ call: 'compose', action: JSON.parse(JSON.stringify(action)) });
      const body = action.form === 'spec.change' ? action.words : window.bodies[action.form];
      return track({ op: 'op-' + String(++n).padStart(32, '0'), form: action.form, body, repository: action.item.repository,
        subject: action.item.subject, url: action.item.url, visibility: 'repository', confirms: 1, source: null });
    },
    confirm(preview, event) {
      const entry = tracked(preview);
      const trusted = !!event && event.isTrusted === true && event.type === 'click';
      const counted = !!entry && trusted && !used.has(event) && entry.confirmed < preview.confirms;
      if (counted) { used.add(event); entry.confirmed += 1; }
      calls.push({ call: 'confirm', op: preview.op, trusted, issued: !!entry, counted });
      return { confirmed: entry ? entry.confirmed : 0, of: preview.confirms };
    },
    async post(preview) {
      const entry = tracked(preview);
      calls.push({ call: 'post', op: preview.op, body: preview.body, issued: !!entry });
      const refused = reason => ({ outcome: 'refused', op: preview.op, reason });
      if (!entry) return refused('not_composed');
      if (entry.posted) return entry.posted;
      if (entry.confirmed < preview.confirms) return refused('not_confirmed');
      if (held.some(p => p.op !== preview.op && p.repository === preview.repository
        && p.subject.kind === preview.subject.kind && p.subject.number === preview.subject.number)) return refused('pending');
      entry.confirmed = 0;
      const outcome = { op: preview.op, ...(outcomes.shift() || { outcome: 'posted', comment: { id: 9001, url: preview.url + '#issuecomment-9001' } }) };
      sent.push({ op: preview.op, outcome: outcome.outcome });
      if (outcome.outcome === 'unknown') { if (!held.some(p => p.op === preview.op)) held.push(preview); } else release(preview.op);
      if (outcome.outcome === 'posted') entry.posted = outcome;
      return outcome;
    },
  };
})()`;

async function card(run, item, { width = 1280, height = 900, below = false } = {}) {
  await run.page.size(width, height, width < 500);
  await run.page.go(`${SITE}/app/`);
  await run.page.until(`window.OW && OW.ui && window.dagre && typeof OW.cards?.spec === 'function' && document.readyState === 'complete'`, 'the app page, including the spec card');
  await run.page.run(FAKE);
  const bodies = {};
  for (const [name, file] of [['spec.ship', 'spec-ship'], ['spec.not_now', 'spec-not_now']]) bodies[name] = await form(`${file}.body.json`);
  await run.page.run(`window.bodies = ${JSON.stringify(bodies)}`);
  await run.page.run(`(() => {
    const el = document.createElement('section'); el.id = 'under-test';
    const row = document.createElement('div'); row.className = 'queue-item'; row.dataset.key = ${JSON.stringify(item.key)};
    el.append(row);
    const spacer = Object.assign(document.createElement('div'), { style: 'height:2000px' });
    document.body.replaceChildren(...(${below} ? [spacer] : []), el);
    OW.cards.spec(${JSON.stringify(item)}, row);
  })()`);
}

const VIDEO = `(() => {
  const v = document.querySelector('#under-test video');
  return v && { src: v.currentSrc || v.getAttribute('src'), preload: v.getAttribute('preload'), autoplay: v.hasAttribute('autoplay'),
    poster: !!v.getAttribute('poster'), muted: v.muted, playsinline: v.hasAttribute('playsinline'), playing: !v.paused && !v.ended,
    time: v.currentTime };
})()`;
const PLAN = `(() => {
  const plan = document.querySelector('#under-test [data-plan]');
  return plan && plan.getClientRects().length > 0 ? [...plan.querySelectorAll('[data-ticket]')].map(e => e.getAttribute('data-ticket')) : null;
})()`;
const LINK = url => `[...document.querySelectorAll('#under-test a[href]')].some(a => a.href === ${JSON.stringify(url)} && a.offsetParent !== null)`;

async function itemOf(file, extra = {}) {
  return { ...(await form(file)).action.item, ...extra };
}

test('a spec with a same-origin video plays on its card only when pressed, behind a poster', async () => {
  const run = await start();
  try {
    const item = await itemOf('spec-ship.input.json', { graph: GRAPH });
    await card(run, item, { width: 1280, height: 600, below: true });
    const before = await run.page.run(VIDEO);
    assert.ok(before, 'the card shows no video');
    assert.equal(before.src, item.video.url);
    assert.equal(before.preload, 'none');
    assert.equal(before.autoplay, false, 'the video has an autoplay attribute');
    assert.ok(before.poster && before.muted && before.playsinline, 'the video is not poster-first, muted and inline');
    assert.equal(before.playing, false, 'the video plays before it is in view');
    assert.ok(!run.world.log.some(r => r.path === '/art/todo-spec.mp4'), 'the video loads before it is near the view');
    assert.equal(await run.page.run(PLAN), null, 'the plan picture shows beside a playable video');
    assert.ok(await run.page.run(LINK(item.video.url)), 'no plain link to the video');
    await run.page.run(`document.querySelector('#under-test video').scrollIntoView({ block: 'center' }), true`);
    await new Promise(resolve => setTimeout(resolve, 2000));
    assert.equal((await run.page.run(VIDEO)).playing, false, 'in view, the video plays before it is pressed');
    assert.ok(!run.world.log.some(r => r.path === '/art/todo-spec.mp4'), 'in view, the video loads before it is pressed');
    await run.page.run(`document.querySelector('#under-test .spec-card-sound').click(), document.querySelector('#under-test video').click(), true`);
    await new Promise(resolve => setTimeout(resolve, 1000));
    assert.equal((await run.page.run(VIDEO)).playing, false, 'a scripted click, not a press, starts the video');
    const point = await run.page.run(`(() => {
      const rect = document.querySelector('#under-test video').getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    })()`);
    await run.page.pointerClick(point.x, point.y);
    assert.equal((await run.page.run(VIDEO)).playing, false, 'a trusted click on the video surface starts it');
    await run.page.tap('Play with sound');
    await run.page.until(`(${VIDEO}).playing && !(${VIDEO}).muted`, 'the video playing with sound');
    await run.page.run('scrollTo(0, 0), true');
    await run.page.until(`!(${VIDEO}).playing`, 'the off-screen video paused');
    assert.deepEqual(run.world.violations, []);
    assert.deepEqual(run.world.writes(), []);
  } finally {
    await run.close();
  }
});

test('a spec without a video, or with an off-site one, shows its plan picture and never plays', async () => {
  const run = await start();
  try {
    for (const video of [null, { url: 'https://videos.example.com/spec.mp4' }]) {
      const item = await itemOf('spec-ship.input.json', { video, graph: GRAPH });
      await card(run, item, { width: 390, height: 844 });
      assert.equal(await run.page.run(VIDEO), null, `a video element shows for ${JSON.stringify(video)}`);
      assert.deepEqual(await run.page.run(PLAN), ['42', '43'], `no plan picture for ${JSON.stringify(video)}`);
      if (video) assert.ok(await run.page.run(LINK(video.url)), 'the off-site video has no plain link');
      assert.equal(await run.page.run('document.documentElement.scrollWidth > innerWidth'), false, 'the card scrolls sideways on a phone');
    }
    const unread = await itemOf('spec-ship.input.json', { video: null, graph: null });
    await card(run, unread);
    assert.match(await run.page.text(), /plan picture couldn.t be read/i);
    assert.ok(!run.world.log.some(r => /videos\.example\.com/.test(r.url)), 'the off-site video was requested');
    assert.deepEqual(run.world.violations, []);
  } finally {
    await run.close();
  }
});

for (const [button, file] of [['Ship it', 'spec-ship'], ['Not now', 'spec-not_now']]) {
  test(`${button} previews the fixture's exact body and posts only on a separate confirm`, async () => {
    const run = await start();
    try {
      const fixture = await form(`${file}.input.json`);
      const body = await form(`${file}.body.json`);
      await card(run, fixture.action.item);
      await run.page.tap(button);
      await run.page.until(`document.querySelector('#under-test [data-preview]')`, 'the preview');
      const calls = await run.page.run('calls');
      assert.deepEqual(calls, [{ call: 'compose', action: fixture.action }]);
      assert.equal(await run.page.run(`document.querySelector('#under-test [data-preview] [data-body]').textContent`), body);
      const text = await run.page.text();
      assert.match(text, /acme\/factory#41/);
      assert.match(text, /everyone who can read acme\/factory/);
      assert.ok(!/Posted/.test(text), 'the card says posted before any confirm');
      await run.page.tap('Cancel');
      await run.page.until(`!document.querySelector('#under-test [data-preview]')`, 'the preview closing');
      assert.deepEqual((await run.page.run('calls')).map(c => c.call), ['compose'], 'cancel confirmed or posted');
      await run.page.tap(button);
      await run.page.until(`document.querySelector('#under-test [data-preview]')`, 'the second preview');
      await run.page.run(`document.querySelector('#under-test [data-preview] button').click()`);
      assert.equal(await run.page.run(`calls.filter(c => c.call === 'post').length`), 0, 'a scripted click posted the preview');
      assert.equal(await run.page.run(`document.querySelector('#under-test [data-preview] [data-body]')?.textContent`), body);
      await run.page.tap('Post it');
      await run.page.until(`calls.some(c => c.call === 'post')`, 'the post');
      const after = await run.page.run('calls');
      assert.deepEqual(after.map(c => c.call), ['compose', 'compose', 'confirm', 'confirm', 'post']);
      assert.equal(after[2].trusted, false, 'the scripted click was trusted');
      assert.equal(after[2].counted, false, 'the records stand-in counted a scripted click');
      assert.equal(after[3].trusted, true, 'the confirm did not pass the trusted tap');
      assert.equal(after[3].counted, true, 'the records stand-in refused the trusted tap');
      assert.equal(after[3].op, after[4].op);
      assert.ok(after[3].issued && after[4].issued, 'the card passed a copy, not the preview compose returned');
      assert.equal(after[4].body, body);
      await run.page.until(`document.querySelector('#under-test [data-outcome="posted"]')`, 'the posted outcome');
      assert.deepEqual(await run.page.run('sent'), [{ op: after[4].op, outcome: 'posted' }], 'the tap did not post exactly once');
      assert.ok(await run.page.run(LINK('https://github.com/acme/factory/issues/41#issuecomment-9001')), 'no link to the posted comment');
      assert.deepEqual(run.world.writes(), []);
    } finally {
      await run.close();
    }
  });
}

test('Change something keeps every byte typed, and an unknown outcome is never shown as sent', async () => {
  const run = await start();
  try {
    const fixture = await form('spec-change.input.json');
    await card(run, fixture.action.item);
    await run.page.run(`outcomes.push({ outcome: 'unknown', reason: 'network' }, { outcome: 'refused', reason: 'github' })`);
    await run.page.tap('Change something');
    await run.page.until(`document.querySelector('#under-test textarea')`, 'the typed box');
    await run.page.run(`document.querySelector('#under-test textarea').focus()`);
    const typed = `  ${fixture.action.words}\n\t<b>reset</b> &amp; "quotes" é\u{1F600}  \n`;
    await run.page.type(typed);
    await run.page.tap('Preview');
    await run.page.until(`document.querySelector('#under-test [data-preview]')`, 'the preview');
    const [compose] = await run.page.run('calls');
    assert.equal(compose.action.form, 'spec.change');
    assert.equal(compose.action.words, typed, 'the typed words changed on the way to compose');
    assert.deepEqual(Object.keys(compose.action).sort(), ['form', 'item', 'words']);
    assert.equal(await run.page.run(`document.querySelector('#under-test [data-preview] [data-body]').textContent`), typed);
    await run.page.tap('Post it');
    await run.page.until(`document.querySelector('#under-test [data-outcome="unknown"]')`, 'the unknown outcome');
    let text = await run.page.text();
    assert.match(text, /may or may not have posted/i);
    assert.ok(!/\b(Posted|Sent)\b/.test(text), `an unknown outcome reads as sent: ${text}`);
    await run.page.tap('Check again');
    await run.page.until(`document.querySelector('#under-test [data-preview]')`, 'the preview again');
    assert.equal((await run.page.run('calls')).filter(c => c.call === 'post').length, 1, 'check again posted without a confirm');
    await run.page.run(`document.querySelector('#under-test [data-preview] button').click()`);
    assert.equal((await run.page.run('calls')).filter(c => c.call === 'post').length, 1, 'a scripted click posted the unknown steer again');
    assert.equal(await run.page.run(`document.querySelector('#under-test [data-preview] [data-body]').textContent`), typed);
    await run.page.tap('Post it');
    await run.page.until(`document.querySelector('#under-test [data-outcome="refused"]')`, 'the refused outcome');
    const calls = await run.page.run('calls');
    const posts = calls.filter(c => c.call === 'post');
    assert.equal(posts.length, 2);
    assert.equal(posts[0].op, posts[1].op, 'check again composed a new intent');
    assert.deepEqual((await run.page.run('sent')).map(s => s.outcome), ['unknown', 'refused']);
    text = await run.page.text();
    assert.match(text, /Not posted/);
    assert.ok(!/\b(Posted|Sent)\b/.test(text));
    assert.deepEqual(run.world.writes(), []);
  } finally {
    await run.close();
  }
});

test('a refused compose says why and offers no confirm', async () => {
  const run = await start();
  try {
    const fixture = await form('spec-change.input.json');
    await card(run, fixture.action.item);
    await run.page.run(`OW.records.compose = async action => (calls.push({ call: 'compose', action }), { refused: 'refused_form' })`);
    await run.page.tap('Change something');
    await run.page.until(`document.querySelector('#under-test textarea')`, 'the typed box');
    await run.page.run(`document.querySelector('#under-test textarea').focus()`);
    await run.page.type('launch-fleet: start #1');
    await run.page.tap('Preview');
    await run.page.until(`document.querySelector('#under-test [data-outcome="refused"]')`, 'the refusal');
    assert.match(await run.page.text(), /can.t write/i);
    assert.equal(await run.page.run(`[...document.querySelectorAll('#under-test button')].some(b => b.textContent.trim() === 'Post it')`), false);
    assert.equal(await run.page.run(`document.querySelector('#under-test textarea').value`), 'launch-fleet: start #1', 'the typed words were lost');
  } finally {
    await run.close();
  }
});

test('a steer still unknown after a reload shows on its card, and a pending refusal shows that steer to check', async () => {
  const run = await start();
  try {
    const fixture = await form('spec-not_now.input.json');
    const body = await form('spec-not_now.body.json');
    const waiting = { op: 'op-' + 'a'.repeat(32), form: 'spec.not_now', body, repository: 'acme/factory', subject: { kind: 'issue', number: 41 },
      url: fixture.action.item.url, visibility: 'repository', confirms: 1, source: null };
    await card(run, fixture.action.item);
    await run.page.run(`window.waiting = ${JSON.stringify(waiting)}; restore(window.waiting)`);
    await run.page.run(`OW.cards.spec(${JSON.stringify(fixture.action.item)}, document.querySelector('#under-test'))`);
    await run.page.until(`document.querySelector('#under-test [data-outcome="unknown"]')`, 'the restored unknown steer');
    assert.equal(await run.page.run(`document.querySelector('#under-test [data-body]').textContent`), body);
    await run.page.run(`held.length = 0; OW.cards.spec(${JSON.stringify(fixture.action.item)}, document.querySelector('#under-test'))`);
    await run.page.tap('Ship it');
    await run.page.until(`document.querySelector('#under-test [data-preview]')`, 'the preview');
    await run.page.run(`held.push(window.waiting)`);
    await run.page.tap('Post it');
    await run.page.until(`document.querySelector('#under-test [data-outcome="unknown"]')`, 'the waiting steer after a pending refusal');
    assert.match(await run.page.text(), /another steer on this spec still has an unknown outcome/i);
    assert.equal(await run.page.run(`document.querySelector('#under-test [data-body]').textContent`), body, 'the waiting steer is not the one shown');
    await run.page.tap('Check again');
    await run.page.until(`document.querySelector('#under-test [data-preview]')`, 'the waiting steer to confirm again');
    await run.page.run(`document.querySelector('#under-test [data-preview] button').click()`);
    assert.equal(await run.page.run(`calls.filter(c => c.call === 'post').length`), 1, 'a scripted click posted the restored steer');
    await run.page.tap('Post it');
    await run.page.until(`calls.filter(c => c.call === 'post').length === 2`, 'the check again post');
    assert.equal((await run.page.run('calls')).filter(c => c.call === 'post')[1].op, waiting.op, 'check again posted a different intent');
    await run.page.until(`document.querySelector('#under-test [data-outcome="posted"]')`, 'the restored steer posted');
    assert.deepEqual(await run.page.run('sent'), [{ op: waiting.op, outcome: 'posted' }], 'the pending refusal sent the newer steer');
  } finally {
    await run.close();
  }
});

test('checking an earlier pending steer preserves a newer refused typed draft', async () => {
  const run = await start();
  try {
    const item = await itemOf('spec-not_now.input.json', { video: null });
    await card(run, item);
    await run.page.run(`OW.records.compose({ form: 'spec.not_now', item: ${JSON.stringify(item)} }).then(preview => { window.waiting = preview; })`);
    await run.page.tap('Change something');
    const draft = 'Keep this newer draft.';
    await run.page.type(draft);
    await run.page.tap('Preview');
    await run.page.until(`document.querySelector('#under-test [data-preview]')`, 'the typed preview');
    await run.page.run(`held.push(window.waiting)`);
    await run.page.tap('Post it');
    await run.page.until(`document.querySelector('#under-test [data-outcome="unknown"]')`, 'the earlier steer');
    assert.match(await run.page.text(), /another steer on this spec still has an unknown outcome/i);
    assert.equal(await run.page.run(`document.querySelector('#under-test [data-body]').textContent`), await form('spec-not_now.body.json'));
    await run.page.tap('Check again');
    await run.page.tap('Post it');
    await run.page.until(`document.querySelector('#under-test [data-outcome="posted"]')`, 'the earlier steer posted');
    assert.deepEqual(await run.page.run(`calls.filter(c => c.call === 'post').map(c => c.body)`), [draft, await form('spec-not_now.body.json')]);
    assert.deepEqual(await run.page.run('sent.map(s => s.op)'), [await run.page.run('window.waiting.op')], 'the refused typed steer was sent');
    await run.page.tap('Change something');
    assert.equal(await run.page.run(`document.querySelector('#under-test textarea').value`), draft, 'posting the earlier steer erased the newer draft');
    assert.deepEqual(run.world.writes(), []);
  } finally {
    await run.close();
  }
});

const STEER_CONTROLS = `[...document.querySelectorAll('#under-test .spec-card-steer :is(button, textarea)')]
  .map(el => [el.tagName === 'TEXTAREA' ? el.value : el.textContent, el.disabled])`;

test('a held post keeps the exact preview and disables both controls until it settles', async () => {
  const run = await start();
  try {
    const item = await itemOf('spec-ship.input.json', { video: null });
    const body = await form('spec-ship.body.json');
    await card(run, item);
    await run.page.run(`(() => {
      const post = OW.records.post;
      const held = new Promise(resolve => { window.releasePost = resolve; });
      OW.records.post = async preview => {
        const result = post(preview);
        await held;
        return result;
      };
    })()`);
    await run.page.tap('Ship it');
    await run.page.tap('Post it');
    await run.page.until(`calls.filter(c => c.call === 'post').length === 1`, 'the held post');
    assert.equal(await run.page.run(`document.querySelector('#under-test [data-preview] [data-body]').textContent`), body);
    assert.deepEqual(await run.page.run(STEER_CONTROLS), [['Sending…', true], ['Cancel', true]], 'a control stayed enabled while posting');
    await run.page.run(`document.querySelectorAll('#under-test [data-preview] button').forEach(button => button.click())`);
    assert.deepEqual(await run.page.run(STEER_CONTROLS), [['Sending…', true], ['Cancel', true]]);
    assert.equal(await run.page.run(`calls.filter(c => c.call === 'post').length`), 1);
    await run.page.run('releasePost()');
    await run.page.until(`document.querySelector('#under-test [data-outcome="posted"]')`, 'the posted outcome');
    assert.deepEqual(await run.page.run(STEER_CONTROLS), [['Ship it', false], ['Change something', false], ['Not now', false]]);
    assert.equal(await run.page.run(`calls.filter(c => c.call === 'post').length`), 1);
    assert.deepEqual(run.world.writes(), []);
  } finally {
    await run.close();
  }
});

test('a held compose keeps the typed words and disables the editor until it settles', async () => {
  const run = await start();
  try {
    const item = await itemOf('spec-change.input.json', { video: null });
    await card(run, item);
    await run.page.run(`(() => {
      const compose = OW.records.compose;
      const held = new Promise(resolve => { window.releaseCompose = resolve; });
      OW.records.compose = async action => {
        const result = compose(action);
        await held;
        return result;
      };
    })()`);
    await run.page.tap('Change something');
    const draft = 'Keep these typed words.';
    await run.page.type(draft);
    await run.page.tap('Preview');
    await run.page.until(`calls.filter(c => c.call === 'compose').length === 1`, 'the held compose');
    assert.deepEqual(await run.page.run(STEER_CONTROLS), [[draft, true], ['Preview', true], ['Cancel', true]], 'the editor stayed enabled while composing');
    await run.page.run('releaseCompose()');
    await run.page.until(`document.querySelector('#under-test [data-preview]')`, 'the composed preview');
    assert.equal(await run.page.run(`document.querySelector('#under-test [data-body]').textContent`), draft);
    await run.page.tap('Post it');
    await run.page.until(`document.querySelector('#under-test [data-outcome="posted"]')`, 'the typed steer posted');
    await run.page.tap('Change something');
    assert.equal(await run.page.run(`document.querySelector('#under-test textarea').value`), '', 'posting the typed preview left its own draft in the editor');
    assert.deepEqual(run.world.writes(), []);
  } finally {
    await run.close();
  }
});

const TRIAL = JSON.parse(await readFile(new URL('scripts/app-fixtures/trial-specs.json', ROOT), 'utf8'));
const result = (number, extra = {}) => ({ ...structuredClone(TRIAL.items.find(i => i.subject.number === number)), ...extra });
const withClip = (number, url) => { const item = result(number); item.result.url = url; return item; };
const LOG = `JSON.parse(localStorage.getItem('openwiz.app.trial-log') || '[]')`;
const scope = key => `document.querySelector('#under-test .queue-item[data-key=${JSON.stringify(JSON.stringify(key)).slice(1, -1)}]')`;
const CLIP = key => `(() => {
  const v = ${scope(key)}.querySelector('video');
  return v && { src: v.getAttribute('src'), preload: v.getAttribute('preload'), poster: !!v.getAttribute('poster'), muted: v.muted,
    playing: !v.paused && !v.ended };
})()`;
const PROOF = key => `[...${scope(key)}.querySelectorAll('.spec-card-proof li')].map(li => li.textContent)`;
const POSTS = `calls.filter(c => c.call === 'post')`;

async function trialCards(run, items, { trial = 'off', width = 1280, height = 900, before = 0, after = 0 } = {}) {
  await run.page.size(width, height, width < 500);
  await run.page.go(`${SITE}/app/${trial === 'off' ? '' : `?trial=${trial}`}`);
  await run.page.until(`window.OW && OW.ui && window.dagre && typeof OW.cards?.spec === 'function' && document.readyState === 'complete'`, 'the app page, including the spec card');
  await run.page.run(`localStorage.removeItem('openwiz.app.trial-log'), true`);
  await run.page.run(FAKE);
  const bodies = {};
  for (const [name, file] of [['spec.ship', 'spec-ship'], ['spec.not_now', 'spec-not_now']]) bodies[name] = await form(`${file}.body.json`);
  await run.page.run(`window.bodies = ${JSON.stringify(bodies)}`);
  await run.page.run(`(() => {
    const el = document.createElement('section'); el.id = 'under-test';
    const pad = h => Object.assign(document.createElement('div'), { style: 'height:' + h + 'px' });
    document.body.replaceChildren(pad(${before}), el, pad(${after}));
    window.drawCard = (item, first) => {
      const row = document.createElement('div'); row.className = 'queue-item'; row.dataset.key = item.key;
      if (first) el.prepend(row); else el.append(row);
      OW.cards.spec(item, row);
    };
    for (const item of ${JSON.stringify(items)}) drawCard(item);
  })()`);
}

async function tapIn(run, key, text, { scroll = true, press = true } = {}) {
  const box = await run.page.run(`(() => {
    const el = [...${scope(key)}.querySelectorAll('a, button')].find(e => e.offsetParent !== null && e.textContent.replace(/\\s+/g, ' ').trim() === ${JSON.stringify(text)});
    if (!el) throw new Error('no visible control in ' + ${JSON.stringify(key)} + ': ' + ${JSON.stringify(text)});
    if (${scroll}) el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (press) await run.page.pointerClick(box.x, box.y);
  return box;
}

async function steer(run, key, words) {
  await tapIn(run, key, 'Change something');
  await run.page.until(`${scope(key)}.querySelector('textarea')`, 'the typed box');
  await run.page.run(`${scope(key)}.querySelector('textarea').focus()`);
  await run.page.type(words);
  await tapIn(run, key, 'Preview');
  await run.page.until(`${scope(key)}.querySelector('[data-preview]')`, 'the typed preview');
}

for (const arm of ['video', 'card']) {
  test(`trial 1 (${arm} arm): a bad result shows its defect, and Change something posts exactly one comment on that issue`, async () => {
    const run = await start();
    try {
      const good = result(71);
      const bad = result(73);
      await trialCards(run, [good, bad], { trial: arm });
      const kinds = await run.page.run(`[...document.querySelectorAll('#under-test .spec-card-kind')].map(p => p.textContent)`);
      assert.deepEqual(kinds, ['A result to approve or redirect', 'A result to approve or redirect']);
      if (arm === 'card') {
        assert.deepEqual(await run.page.run(PROOF(bad.key)), bad.result.proof, 'the card arm hides the failing check');
        assert.equal(await run.page.run(`${scope(bad.key)}.querySelector('video')`), null, 'the card arm shows a clip');
        assert.ok(await run.page.run(LINK(bad.url)), 'the proof card has no link to GitHub');
      } else {
        assert.equal((await run.page.run(CLIP(bad.key))).src, bad.result.url, 'the video arm does not show the bad result\'s clip');
        assert.deepEqual(await run.page.run(PROOF(bad.key)), [], 'the video arm shows the proof card beside a playable clip');
      }
      await steer(run, bad.key, 'The sort order test fails: fix it before shipping.');
      await tapIn(run, bad.key, 'Post it');
      await run.page.until(`${scope(bad.key)}.querySelector('[data-outcome="posted"]')`, 'the posted redirect');
      const calls = await run.page.run('calls');
      assert.deepEqual(calls.filter(c => c.call === 'compose').map(c => c.action.item.subject.number), [73]);
      assert.equal(calls.filter(c => c.call === 'post').length, 1);
      assert.equal((await run.page.run('sent')).length, 1, 'the redirect did not post exactly once');
      assert.equal(await run.page.run(`${scope(good.key)}.querySelector('[data-outcome], [data-preview], textarea')`), null, 'the other card changed');
      const log = await run.page.run(LOG);
      assert.deepEqual(log.filter(e => e.key === bad.key && e.event !== 'seen').map(e => e.event), ['tap:change', 'tap:post', 'posted']);
      assert.ok(log.every(e => e.arm === arm), 'a log entry names the wrong arm');
      assert.deepEqual(run.world.writes(), []);
      assert.deepEqual(run.world.violations, []);
    } finally {
      await run.close();
    }
  });
}

test('trial 2: failed media (missing file, truncated file) swaps to the proof card, every button still works, and the log says fallback', async () => {
  const run = await start();
  try {
    const whole = await readFile(new URL('art/todo-spec.mp4', ROOT));
    run.world.site['/clips/trial/truncated.mp4'] = () => ({ status: 200, raw: whole.subarray(0, 2048), type: 'mp4' });
    for (const url of ['https://openwiz.dev/clips/trial/missing.mp4', 'https://openwiz.dev/clips/trial/truncated.mp4']) {
      const item = withClip(74, url);
      await trialCards(run, [item], { trial: 'video' });
      assert.equal((await run.page.run(CLIP(item.key))).src, url);
      await tapIn(run, item.key, 'Play with sound');
      await run.page.until(`${scope(item.key)}.querySelector('[data-proof]') && !${scope(item.key)}.querySelector('video')`, `the proof card after ${url} failed`);
      assert.deepEqual(await run.page.run(PROOF(item.key)), item.result.proof);
      await tapIn(run, item.key, 'Not now');
      await run.page.until(`${scope(item.key)}.querySelector('[data-preview]')`, 'the Not now preview');
      await tapIn(run, item.key, 'Cancel');
      await steer(run, item.key, 'Synthetic words.');
      await tapIn(run, item.key, 'Cancel');
      await tapIn(run, item.key, 'Cancel');
      await tapIn(run, item.key, 'Ship it');
      await run.page.until(`${scope(item.key)}.querySelector('[data-preview]')`, 'the Ship it preview');
      await tapIn(run, item.key, 'Post it');
      await run.page.until(`${scope(item.key)}.querySelector('[data-outcome="posted"]')`, 'the posted outcome');
      assert.equal(await run.page.run(`${POSTS}.length`), 1);
      const log = (await run.page.run(LOG)).map(e => e.event);
      assert.equal(log.filter(e => e === 'fallback').length, 1, `the log does not say fallback once: ${log}`);
      assert.ok(!log.includes('play'), 'a failed clip logged play');
    }
    assert.deepEqual(run.world.violations, []);
    assert.deepEqual(run.world.writes(), []);
  } finally {
    await run.close();
  }
});

test('trial 3: a result clip starts muted behind a poster, loads nothing until pressed, and sound needs a trusted tap', async () => {
  const run = await start();
  try {
    const item = result(71);
    await trialCards(run, [item], { trial: 'video', height: 700, before: 1500 });
    const before = await run.page.run(CLIP(item.key));
    assert.deepEqual({ ...before, src: null }, { src: null, preload: 'none', poster: true, muted: true, playing: false });
    await run.page.run(`${scope(item.key)}.scrollIntoView({ block: 'center' }), true`);
    await new Promise(resolve => setTimeout(resolve, 1500));
    assert.ok(!run.world.log.some(r => r.path === '/art/todo-spec.mp4'), 'the clip loaded before it was pressed');
    await run.page.run(`${scope(item.key)}.querySelector('.spec-card-sound').click(), ${scope(item.key)}.querySelector('video').play().catch(() => {}), true`);
    await new Promise(resolve => setTimeout(resolve, 800));
    assert.equal((await run.page.run(CLIP(item.key))).playing, false, 'a scripted click or play() started the clip');
    await tapIn(run, item.key, 'Play with sound');
    await run.page.until(`(${CLIP(item.key)}).playing && !(${CLIP(item.key)}).muted`, 'the clip playing with sound');
    await run.page.until(`${LOG}.some(e => e.event === 'play')`, 'the play event in the trial log');
    assert.deepEqual((await run.page.run(LOG)).map(e => e.event), ['seen', 'play']);
    assert.deepEqual(run.world.violations, []);
  } finally {
    await run.close();
  }
});

test('trial 4: offscreen and hidden pause within 1 s, and a reload resumes nothing', async () => {
  const run = await start();
  try {
    const item = result(71);
    await trialCards(run, [item], { trial: 'video', height: 700, after: 2500 });
    const pausedAfter = act => run.page.run(`new Promise(done => {
      const v = ${scope(item.key)}.querySelector('video');
      const t = performance.now();
      v.addEventListener('pause', () => done(performance.now() - t), { once: true });
      setTimeout(() => done(-1), 5000);
      ${act};
    })`);
    await tapIn(run, item.key, 'Play with sound');
    await run.page.until(`(() => { const v = ${scope(item.key)}.querySelector('video'); return !v.paused && v.currentTime > 0; })()`, 'the clip playing');
    const offscreen = await pausedAfter('scrollTo(0, 2400)');
    assert.ok(offscreen >= 0 && offscreen < 1000, `the offscreen clip paused after ${offscreen} ms`);
    await run.page.run(`${scope(item.key)}.scrollIntoView({ block: 'center' }), ${scope(item.key)}.querySelector('video').play().then(() => true)`);
    await run.page.until(`(${CLIP(item.key)}).playing`, 'the clip playing again in view');
    const hidden = await pausedAfter(`Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }),
      document.dispatchEvent(new Event('visibilitychange'))`);
    assert.ok(hidden >= 0 && hidden < 1000, `the hidden clip paused after ${hidden} ms`);
    await run.page.run(`delete document.visibilityState, true`);
    const mark = run.world.log.length;
    await trialCards(run, [item], { trial: 'video', height: 700 });
    await new Promise(resolve => setTimeout(resolve, 1500));
    assert.equal((await run.page.run(CLIP(item.key))).playing, false, 'the reload resumed the clip');
    assert.ok(!run.world.log.slice(mark).some(r => r.path === '/art/todo-spec.mp4'), 'the reload loaded the clip');
    assert.deepEqual(run.world.violations, []);
  } finally {
    await run.close();
  }
});

test('trial 5: starting a second clip with sound pauses the first, so two never play at once, even on a quick double start', async () => {
  const run = await start();
  try {
    const a = result(71);
    const b = result(72);
    const RUNNING = key => `(() => { const v = ${scope(key)}.querySelector('video'); return !v.paused && !v.muted && v.readyState >= 3 && v.currentTime > 0; })()`;
    await trialCards(run, [a, b], { trial: 'video', height: 1600 });
    await tapIn(run, a.key, 'Play with sound', { scroll: false });
    await run.page.until(RUNNING(a.key), 'clip A playing with sound');
    await run.page.run(`window.most = 0; window.sampler = setInterval(() => {
      window.most = Math.max(window.most, [...document.querySelectorAll('#under-test video')].filter(v => !v.paused && !v.ended && !v.muted && v.readyState >= 3).length);
    }, 5), true`);
    await tapIn(run, b.key, 'Play with sound', { scroll: false });
    await run.page.until(RUNNING(b.key), 'clip B playing with sound');
    await new Promise(resolve => setTimeout(resolve, 500));
    assert.equal((await run.page.run(CLIP(a.key))).playing, false, 'clip A kept playing beside clip B');
    assert.equal(await run.page.run('clearInterval(sampler), window.most'), 1, 'two clips played at once');

    await trialCards(run, [a, b], { trial: 'video', height: 1600 });
    const atA = await tapIn(run, a.key, 'Play with sound', { scroll: false, press: false });
    const atB = await tapIn(run, b.key, 'Play with sound', { scroll: false, press: false });
    await run.page.pointerClick(atA.x, atA.y);
    await run.page.pointerClick(atB.x, atB.y);
    await run.page.until(RUNNING(b.key), 'clip B playing after a quick A-then-B start');
    await new Promise(resolve => setTimeout(resolve, 500));
    assert.equal((await run.page.run(CLIP(a.key))).playing, false, 'a quick double start left clip A playing');
    assert.equal((await run.page.run(CLIP(b.key))).playing, true, 'a quick double start stopped both clips');
    assert.deepEqual(run.world.violations, []);
  } finally {
    await run.close();
  }
});

test('trial 6a: a card inserted above while a preview is open leaves the post on the original subject', async () => {
  const run = await start();
  try {
    const first = result(71);
    const inserted = result(72);
    await trialCards(run, [first], { trial: 'card' });
    await tapIn(run, first.key, 'Ship it');
    await run.page.until(`${scope(first.key)}.querySelector('[data-preview]')`, 'the preview');
    await run.page.run(`drawCard(${JSON.stringify(inserted)}, true)`);
    assert.deepEqual(await run.page.run(`[...document.querySelectorAll('#under-test .queue-item')].map(r => r.dataset.key)`), [inserted.key, first.key]);
    await tapIn(run, first.key, 'Post it');
    await run.page.until(`${scope(first.key)}.querySelector('[data-outcome="posted"]')`, 'the posted outcome');
    const calls = await run.page.run('calls');
    const compose = calls.filter(c => c.call === 'compose');
    assert.deepEqual(compose.map(c => c.action.item.subject.number), [71]);
    assert.deepEqual(calls.filter(c => c.call === 'post').map(c => c.op), [(await run.page.run('sent'))[0].op]);
    assert.equal(await run.page.run(`${scope(inserted.key)}.querySelector('[data-outcome], [data-preview]')`), null, 'the inserted card changed');
    assert.ok(await run.page.run(LINK('https://github.com/acme/factory/issues/71#issuecomment-9001')), 'the post did not land on #71');
  } finally {
    await run.close();
  }
});

test('trial 6b: Post it on a card less than half on screen is refused, posts nothing, and works once the card is in view', async () => {
  const run = await start();
  try {
    const item = result(71);
    await trialCards(run, [item], { trial: 'card', height: 700, after: 3000 });
    await tapIn(run, item.key, 'Ship it');
    await run.page.until(`${scope(item.key)}.querySelector('[data-preview]')`, 'the preview');
    const seen = await run.page.run(`(() => {
      const post = [...${scope(item.key)}.querySelectorAll('button')].find(b => b.textContent === 'Post it');
      scrollBy(0, post.getBoundingClientRect().top - 4);
      const card = ${scope(item.key)}.querySelector('article').getBoundingClientRect();
      return { shown: Math.min(card.bottom, innerHeight) - Math.max(card.top, 0), height: card.height };
    })()`);
    assert.ok(seen.shown < seen.height / 2, `the card is still half on screen: ${JSON.stringify(seen)}`);
    await tapIn(run, item.key, 'Post it', { scroll: false });
    await run.page.until(`${scope(item.key)}.querySelector('[data-outcome="refused"]')`, 'the refusal');
    assert.match(await run.page.run(`${scope(item.key)}.querySelector('[data-outcome]').textContent`), /Scroll this card into view to post\./);
    assert.deepEqual((await run.page.run('calls')).map(c => c.call), ['compose'], 'an offscreen tap confirmed or posted');
    await tapIn(run, item.key, 'Post it', { scroll: false });
    assert.deepEqual((await run.page.run('calls')).map(c => c.call), ['compose'], 'a second offscreen tap confirmed or posted');
    await tapIn(run, item.key, 'Post it');
    await run.page.until(`${scope(item.key)}.querySelector('[data-outcome="posted"]')`, 'the posted outcome');
    assert.deepEqual((await run.page.run('calls')).map(c => c.call), ['compose', 'confirm', 'post']);
    assert.equal((await run.page.run('sent')).length, 1);
    const log = (await run.page.run(LOG)).map(e => e.event);
    assert.deepEqual(log.filter(e => e !== 'seen'), ['tap:ship', 'tap:post', 'refused:offscreen', 'tap:post', 'refused:offscreen', 'tap:post', 'posted']);
    assert.deepEqual(run.world.writes(), []);
  } finally {
    await run.close();
  }
});

test('trial 7: a double tap posts once, a reload mid-send shows unknown, and Check again reuses the same intent', async () => {
  const run = await start();
  try {
    const item = result(73);
    await trialCards(run, [item], { trial: 'card' });
    await run.page.run(`outcomes.push({ outcome: 'unknown', reason: 'network' })`);
    await tapIn(run, item.key, 'Ship it');
    await run.page.until(`${scope(item.key)}.querySelector('[data-preview]')`, 'the preview');
    const at = await tapIn(run, item.key, 'Post it', { press: false });
    await run.page.pointerClick(at.x, at.y);
    await run.page.pointerClick(at.x, at.y);
    await run.page.until(`${scope(item.key)}.querySelector('[data-outcome="unknown"]')`, 'the unknown outcome');
    assert.equal(await run.page.run(`${POSTS}.length`), 1, 'the double tap posted twice');
    assert.ok(!/\bPosted\b/.test(await run.page.text()), 'an unknown outcome reads as posted');
    await run.page.run(`${scope(item.key)}.replaceChildren(), OW.cards.spec(${JSON.stringify(item)}, ${scope(item.key)}), true`);
    await run.page.until(`${scope(item.key)}.querySelector('[data-outcome="unknown"]')`, 'the unknown steer after the reload');
    assert.ok(!/\bPosted\b/.test(await run.page.text()), 'the reload shows the unknown steer as posted');
    await tapIn(run, item.key, 'Check again');
    await tapIn(run, item.key, 'Post it');
    await run.page.until(`${scope(item.key)}.querySelector('[data-outcome="posted"]')`, 'the posted outcome');
    const calls = await run.page.run('calls');
    assert.equal(calls.filter(c => c.call === 'compose').length, 1, 'check again composed a second intent');
    const ops = new Set(calls.filter(c => c.call === 'post').map(c => c.op));
    assert.equal(ops.size, 1, 'the retry posted a different intent');
    assert.deepEqual((await run.page.run('sent')).map(s => s.outcome), ['unknown', 'posted']);
    const log = (await run.page.run(LOG)).map(e => e.event).filter(e => e !== 'seen');
    assert.deepEqual(log, ['tap:ship', 'tap:post', 'unknown', 'tap:post', 'posted']);
  } finally {
    await run.close();
  }
});

test('trial 8: after a redirect posts, its card returns to buttons with Posted and a link, and the next card keeps its draft', async () => {
  const run = await start();
  try {
    const bad = result(73);
    const next = result(74);
    await trialCards(run, [bad, next], { trial: 'card', height: 1400 });
    await steer(run, next.key, 'A draft on the next card.');
    await steer(run, bad.key, 'Redirect: the sort order test fails.');
    await tapIn(run, bad.key, 'Post it');
    await run.page.until(`${scope(bad.key)}.querySelector('[data-outcome="posted"]')`, 'the posted redirect');
    const controls = key => run.page.run(`[...${scope(key)}.querySelectorAll('.spec-card-steer :is(button, textarea)')].map(el => el.tagName === 'TEXTAREA' ? el.value : el.textContent)`);
    assert.deepEqual(await controls(bad.key), ['Ship it', 'Change something', 'Not now']);
    assert.ok(await run.page.run(LINK('https://github.com/acme/factory/issues/73#issuecomment-9001')), 'no link to the posted redirect');
    assert.deepEqual(await controls(next.key), ['Post it', 'Cancel'], 'the next card left its preview');
    assert.equal(await run.page.run(`${scope(next.key)}.querySelector('[data-preview] [data-body]').textContent`), 'A draft on the next card.', 'the next card lost its preview');
    assert.equal(await run.page.run(`${scope(next.key)}.querySelector('[data-outcome]')`), null, 'the next card shows an outcome');
    assert.equal(await run.page.run(`${POSTS}.length`), 1);
  } finally {
    await run.close();
  }
});

test('trial switch: ?trial=video|card is kept and stripped, a bad value is ignored, and off keeps today\'s card with no log', async () => {
  const run = await start();
  try {
    await run.page.go(`${SITE}/app/?trial=card&keep=1#/queue`);
    await run.page.until(`window.OW && OW.data && document.readyState === 'complete'`, 'the app page');
    assert.equal(await run.page.run(`localStorage.getItem('openwiz.app.trial')`), '"card"');
    assert.equal(await run.page.run(`/[?&]trial=/.test(location.href)`), false, 'the trial switch stayed in the URL');
    assert.equal(await run.page.run('OW.data.trial.get()'), 'card');
    await run.page.go(`${SITE}/app/?trial=sideways`);
    await run.page.until(`window.OW && OW.data && document.readyState === 'complete'`, 'the app page');
    assert.equal(await run.page.run('OW.data.trial.get()'), 'card', 'a bad value changed the arm');
    assert.equal(await run.page.run(`/[?&]trial=/.test(location.href)`), false, 'a bad value stayed in the URL');
    await run.page.go(`${SITE}/app/?trial=off`);
    await run.page.until(`window.OW && OW.data && document.readyState === 'complete'`, 'the app page');
    assert.equal(await run.page.run('OW.data.trial.get()'), 'off');
    const item = result(71);
    await trialCards(run, [item]);
    assert.equal(await run.page.run(CLIP(item.key)), null, 'trial off plays a result clip');
    assert.deepEqual(await run.page.run(PROOF(item.key)), [], 'trial off shows the proof card');
    await tapIn(run, item.key, 'Ship it');
    await tapIn(run, item.key, 'Post it');
    await run.page.until(`${scope(item.key)}.querySelector('[data-outcome="posted"]')`, 'the posted outcome');
    assert.deepEqual(await run.page.run(LOG), [], 'trial off wrote a log');
    const offsite = withClip(72, 'https://videos.example.com/result.mp4');
    await trialCards(run, [offsite]);
    assert.deepEqual(await run.page.run(PROOF(offsite.key)), [], 'trial off shows the proof card for an off-site clip');
    assert.equal(await run.page.run(LINK('https://videos.example.com/result.mp4')), false, 'trial off links the result clip');
    assert.ok(!run.world.log.some(r => /videos\.example\.com/.test(r.url)), 'the off-site clip was requested');
    const headers = await readFile(new URL('_headers', ROOT), 'utf8');
    assert.match(headers, /^\/clips\/\*\n  X-Robots-Tag: noindex$/m, 'clips are not noindex');
    assert.deepEqual(run.world.violations, []);
  } finally {
    await run.close();
  }
});

test('trial log: keys, arms, events and times only, capped at 500, and the You page copies and clears it', async () => {
  const run = await start();
  try {
    const item = result(73);
    await trialCards(run, [item], { trial: 'card' });
    await run.page.until(`${LOG}.some(e => e.event === 'seen')`, 'the seen event');
    await run.page.run(`localStorage.setItem('openwiz.app.trial-log', JSON.stringify(Array.from({ length: 499 }, (_, i) => ({ key: 'old', arm: 'card', event: 'seen', t: i })))), true`);
    await steer(run, item.key, 'Typed words stay out of the log.');
    await tapIn(run, item.key, 'Post it');
    await run.page.until(`${scope(item.key)}.querySelector('[data-outcome="posted"]')`, 'the posted outcome');
    const log = await run.page.run(LOG);
    assert.equal(log.length, 500, 'the log is not capped at 500');
    assert.deepEqual(log.slice(-3).map(e => e.event), ['tap:change', 'tap:post', 'posted']);
    assert.ok(log.every(e => JSON.stringify(Object.keys(e)) === '["key","arm","event","t"]' && Number.isFinite(e.t)), 'a log entry holds more than key, arm, event and time');
    const text = JSON.stringify(log);
    for (const words of ['Typed words', ...item.result.proof, item.title]) assert.ok(!text.includes(words), `the log holds content: ${words}`);

    const RATE = { limit: 5000, remaining: 4800, resetAt: '2099-01-01T00:00:00Z' };
    const none = { totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] };
    run.world.github['GET /user'] = () => ({ status: 200, json: { id: 5001, login: 'acme-owner' } });
    run.world.graphql.Specs = async () => ({ status: 200, json: { data: { rateLimit: RATE, specSearch: none,
      repository: { issues: none, youIssues: none, fleet: null } } } });
    run.world.graphql.Agents = async () => ({ status: 200, json: { data: { rateLimit: RATE, repository: { issues: none, fleet: null } } } });
    await run.page.go(`${SITE}/app/`);
    await run.page.until(`document.readyState === 'complete'`, 'the app page');
    await signIn(run.page);
    await run.page.click('acme/factory');
    await run.page.until(`document.querySelector('.trial-tools')`, 'the trial tools on the You page');
    assert.match(await run.page.run(`document.querySelector('.trial-tools h2').textContent`), /Phone trial · card · 500 logged/);
    await run.page.tap('Copy trial log');
    await run.page.until(`/Copied 500 entries/.test(document.querySelector('.trial-tools').innerText)`, 'the copied note');
    assert.deepEqual(JSON.parse(await run.page.clipboard()), log);
    await run.page.tap('Clear');
    assert.equal((await run.page.run(LOG)).length, 500, 'one tap cleared the log');
    await run.page.tap('Yes, clear it');
    assert.deepEqual(await run.page.run(LOG), []);
    await run.page.go(`${SITE}/app/?trial=off`);
    await run.page.until(`document.readyState === 'complete' && OW.data.auth.signedIn()`, 'the app page, signed in');
    await new Promise(resolve => setTimeout(resolve, 1000));
    assert.equal(await run.page.run(`document.querySelector('.trial-tools')`), null, 'trial off shows the trial tools');
    assert.deepEqual(run.world.violations, []);
  } finally {
    await run.close();
  }
});

test('trial R1: with the trial off a result-bearing spec keeps today\'s card, and a visible Post it posts with the card mostly off screen', async () => {
  const run = await start();
  try {
    const withResult = result(71);
    const ordinary = { ...result(72), result: null };
    await trialCards(run, [withResult, ordinary], { height: 700, after: 3000 });
    assert.equal(await run.page.run('OW.data.trial.get()'), 'off');
    const kinds = await run.page.run(`[...document.querySelectorAll('#under-test .spec-card-kind')].map(p => p.textContent)`);
    assert.deepEqual(kinds, ['A spec to watch and steer', 'A spec to watch and steer'], 'trial off changed a card heading');
    for (const item of [withResult, ordinary]) {
      assert.equal(await run.page.run(CLIP(item.key)), null, `trial off shows a result clip on #${item.subject.number}`);
      assert.deepEqual(await run.page.run(PROOF(item.key)), [], `trial off shows proof lines on #${item.subject.number}`);
      assert.match(await run.page.run(`${scope(item.key)}.textContent`), /Its plan picture couldn't be read from GitHub\./);
    }
    for (const item of [withResult, ordinary]) {
      await tapIn(run, item.key, 'Ship it');
      await run.page.until(`${scope(item.key)}.querySelector('[data-preview]')`, 'the preview');
      const seen = await run.page.run(`(() => {
        const post = [...${scope(item.key)}.querySelectorAll('button')].find(b => b.textContent === 'Post it');
        scrollBy(0, post.getBoundingClientRect().top - 4);
        const card = ${scope(item.key)}.querySelector('article').getBoundingClientRect();
        return { shown: Math.min(card.bottom, innerHeight) - Math.max(card.top, 0), height: card.height };
      })()`);
      assert.ok(seen.shown < seen.height / 2, `the card is still half on screen: ${JSON.stringify(seen)}`);
      await tapIn(run, item.key, 'Post it', { scroll: false });
      await run.page.until(`${scope(item.key)}.querySelector('[data-outcome]')`, 'an outcome');
      assert.equal(await run.page.run(`${scope(item.key)}.querySelector('[data-outcome]').dataset.outcome`), 'posted',
        `trial off refused a visible Post it on #${item.subject.number}`);
    }
    assert.equal((await run.page.run('sent')).length, 2);
    assert.deepEqual(await run.page.run(LOG), [], 'trial off wrote a log');
    assert.deepEqual(run.world.writes(), []);
  } finally {
    await run.close();
  }
});

test('trial R3: in the video arm an off-site clip shows the proof card and the log says fallback', async () => {
  const run = await start();
  try {
    const offsite = withClip(72, 'https://videos.example.com/result.mp4');
    await trialCards(run, [offsite], { trial: 'video' });
    assert.equal(await run.page.run(CLIP(offsite.key)), null, 'the video arm shows an off-site clip');
    assert.deepEqual(await run.page.run(PROOF(offsite.key)), offsite.result.proof);
    await run.page.until(`${LOG}.some(e => e.event === 'seen')`, 'the seen event');
    const events = (await run.page.run(LOG)).filter(e => e.key === offsite.key).map(e => e.event);
    assert.deepEqual(events.filter(e => e === 'fallback'), ['fallback'], `the log does not say the proof card was shown: ${JSON.stringify(events)}`);
    assert.ok(!run.world.log.some(r => /videos\.example\.com/.test(r.url)), 'the off-site clip was requested');
  } finally {
    await run.close();
  }
});

test('trial R4: a tall card logs seen as soon as half the screen shows it, between observer steps, after the card grows', async () => {
  const run = await start();
  try {
    const item = result(71);
    await trialCards(run, [item], { trial: 'card', height: 700, before: 1000, after: 3000 });
    await run.page.run(`${scope(item.key)}.querySelector('article').style.minHeight = '960px', true`);
    await run.page.until(`${scope(item.key)}.querySelector('article').getBoundingClientRect().height === 960`, 'the tall card');
    const showing = px => run.page.run(`(() => {
      const card = ${scope(item.key)}.querySelector('article');
      scrollBy(0, card.getBoundingClientRect().top - (innerHeight - ${px}));
      const r = card.getBoundingClientRect();
      return Math.round(Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    })()`);
    assert.equal(await showing(344), 344);
    await new Promise(resolve => setTimeout(resolve, 400));
    assert.deepEqual(await run.page.run(LOG), [], 'seen was logged below half the screen');
    assert.equal(await showing(365), 365);
    await run.page.until(`${LOG}.some(e => e.event === 'seen')`, 'the seen event at 365 of 700 px');
  } finally {
    await run.close();
  }
});

test('trial R5: in the phone layout, Post it on a card mostly scrolled under the header is refused, and posts once in view', async () => {
  const run = await start();
  try {
    const item = result(71);
    await trialCards(run, [item], { trial: 'card', width: 390, height: 700 });
    await run.page.run(`(() => {
      const el = document.getElementById('under-test');
      const shell = Object.assign(document.createElement('div'), { className: 'shell' });
      const top = Object.assign(document.createElement('header'), { className: 'top', textContent: 'OpenWiz' });
      const main = Object.assign(document.createElement('main'), { id: 'content' });
      const tabs = Object.assign(document.createElement('nav'), { className: 'tabs', textContent: 'Pages' });
      main.append(el, Object.assign(document.createElement('div'), { style: 'height:3000px' }));
      shell.append(top, main, tabs);
      document.body.replaceChildren(shell);
    })(), true`);
    await tapIn(run, item.key, 'Ship it');
    await run.page.until(`${scope(item.key)}.querySelector('[data-preview]')`, 'the preview');
    const at = await run.page.run(`(() => {
      const main = document.getElementById('content');
      const card = ${scope(item.key)}.querySelector('article');
      const area = main.getBoundingClientRect();
      const areaTop = area.top + main.clientTop;
      let r = card.getBoundingClientRect();
      const under = r.height / 2 + (areaTop - Math.max(area.top, 0)) / 2 + 8;
      main.scrollTop += r.top - (areaTop - under);
      r = card.getBoundingClientRect();
      const post = [...card.querySelectorAll('button')].find(b => b.textContent === 'Post it').getBoundingClientRect();
      return { height: r.height, inArea: Math.min(r.bottom, areaTop + main.clientHeight) - Math.max(r.top, areaTop),
        inWindow: Math.min(r.bottom, innerHeight) - Math.max(r.top, 0), areaTop, postTop: post.top, postBottom: post.bottom,
        areaBottom: areaTop + main.clientHeight };
    })()`);
    assert.ok(at.areaTop > 0, `no header above the scroll area: ${JSON.stringify(at)}`);
    assert.ok(at.inArea < at.height / 2, `the card is still half inside the scroll area: ${JSON.stringify(at)}`);
    assert.ok(at.inWindow >= at.height / 2, `the card is not half inside the window, so this does not test clipping: ${JSON.stringify(at)}`);
    assert.ok(at.postTop >= at.areaTop && at.postBottom <= at.areaBottom, `Post it is not visible: ${JSON.stringify(at)}`);
    await tapIn(run, item.key, 'Post it', { scroll: false });
    await run.page.until(`${scope(item.key)}.querySelector('[data-outcome]')`, 'an outcome');
    assert.equal(await run.page.run(`${scope(item.key)}.querySelector('[data-outcome]').dataset.outcome`), 'refused',
      'a card mostly under the header accepted Post it');
    assert.deepEqual((await run.page.run('calls')).map(c => c.call), ['compose'], 'a clipped tap confirmed or posted');
    await run.page.run(`${scope(item.key)}.querySelector('article').scrollIntoView({ block: 'start' }), true`);
    await tapIn(run, item.key, 'Post it', { scroll: false });
    await run.page.until(`${scope(item.key)}.querySelector('[data-outcome="posted"]')`, 'the posted outcome');
    assert.equal((await run.page.run('sent')).length, 1);
    assert.deepEqual(run.world.writes(), []);
  } finally {
    await run.close();
  }
});
