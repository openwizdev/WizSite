import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SITE, World, launch, open } from './v2/browser.mjs';

const DIST_INDEX = new URL('../dist/index.html', import.meta.url);

async function withHome(world, fn, { reducedMotion = false, size = null } = {}) {
  const browser = await launch();
  try {
    const page = await open(browser, world);
    try {
      if (reducedMotion) await page.media([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      if (size) await page.size(...size);
      await page.go(`${SITE}/`);
      await page.until('document.readyState === "complete" && !!document.querySelector("h1")', 'homepage load');
      await fn(page, world);
    } finally {
      await page.close().catch(() => {});
    }
  } finally {
    await browser.close();
  }
}

test('factory has six focusable Wiz buttons with matching hover/tap/focus, Guard copy, no terminal and no parallax — catches: missing Wiz buttons, floating terminal, or factory parallax', async () => {
  const world = new World();
  world.github['GET /repos/openwizdev/OpenWiz'] = () => ({ status: 200, json: { stargazers_count: 123 } });
  await withHome(world, async page => {
    const state = await page.run(`(() => {
      const buttons = [...document.querySelectorAll('.product-stage[data-factory] button.wiz-station[type="button"]')];
      const stage = document.querySelector('.product-stage[data-factory]');
      const plate = document.querySelector('img.factory-plate');
      return {
        count: buttons.length,
        hasTerminal: !!document.querySelector('.product-window'),
        plateSrc: plate?.getAttribute('src'),
        stageTransformBefore: stage ? getComputedStyle(stage).transform : null,
        plateTransformBefore: plate ? getComputedStyle(plate).transform : null,
        allHaveParts: buttons.every(b => b.querySelector('.wiz-spotlight') && b.querySelector('.wiz-sparkle') && b.getAttribute('aria-controls')),
        ids: buttons.map(b => b.dataset.wiz),
      };
    })()`);
    assert.equal(state.count, 6, 'catches: fewer than six Wiz buttons in the factory');
    assert.equal(state.hasTerminal, false, 'catches: floating terminal rendered over the Wizzes');
    assert.equal(state.plateSrc, 'art/factory-hero.webp', 'catches: hero plate not using relative art/factory-hero.webp');
    assert.equal(state.allHaveParts, true, 'catches: Wiz button missing spotlight, sparkle or bubble control');

    const activate = async (wiz, mode) => page.run(`(() => {
      const btn = document.querySelector('button.wiz-station[data-wiz="${wiz}"]');
      if (${JSON.stringify(mode)} === 'focus') btn.focus();
      else if (${JSON.stringify(mode)} === 'hover') btn.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', bubbles: false }));
      else btn.click();
      const bubble = document.getElementById(btn.getAttribute('aria-controls'));
      return {
        expanded: btn.getAttribute('aria-expanded'),
        active: btn.classList.contains('is-active'),
        bubbleHidden: bubble?.hidden,
        bubbleText: bubble?.textContent.replace(/\\s+/g, ' ').trim(),
      };
    })()`);

    for (const mode of ['hover', 'click', 'focus']) {
      const guard = await activate('guard', mode);
      assert.equal(guard.expanded, 'true', `catches: Guard Wiz ${mode} does not expand`);
      assert.equal(guard.active, true, `catches: Guard Wiz ${mode} does not activate spotlight`);
      assert.equal(guard.bubbleHidden, false, `catches: Guard Wiz ${mode} keeps bubble hidden`);
      assert.ok(guard.bubbleText.includes('Tracks usage, holds locks, and uses your existing local logins'), `catches: Guard Wiz ${mode} missing required copy`);
      assert.ok(guard.bubbleText.toLowerCase().includes('example run'), `catches: Guard Wiz ${mode} missing example run label`);
    }

    const kernel = await activate('kernel', 'click');
    assert.ok(kernel.bubbleText.includes('openwiz receipt 412'), 'catches: example run missing real openwiz receipt 412 syntax');

    const afterMove = await page.run(`(() => {
      const stage = document.querySelector('.product-stage[data-factory]');
      const plate = document.querySelector('img.factory-plate');
      stage.dispatchEvent(new PointerEvent('pointermove', { clientX: 250, clientY: 180, pointerType: 'mouse', bubbles: true }));
      return { stage: getComputedStyle(stage).transform, plate: getComputedStyle(plate).transform };
    })()`);
    assert.equal(afterMove.stage, 'none', 'catches: whole-factory parallax applied to stage');
    assert.equal(afterMove.plate, 'none', 'catches: whole-factory parallax applied to hero plate');
    assert.deepEqual(world.violations, [], 'catches: CSP or runtime exception on homepage');
  });
});

test('install pill defaults to Agent prompt above the fold at 390px and switches to CLI guide — catches: broken install tabs or phone fold overflow', async () => {
  const world = new World();
  await withHome(world, async page => {
    const before = await page.run(`(() => {
      const agentTab = document.querySelector('[data-install-tab="agent"]');
      const cliTab = document.querySelector('[data-install-tab="cli"]');
      const agentPanel = document.getElementById('panel-agent');
      const cliPanel = document.getElementById('panel-cli');
      const row = document.querySelector('.install-row');
      const strip = document.querySelector('.compat-strip')?.textContent.replace(/\\s+/g, ' ').trim();
      return {
        agentSelected: agentTab?.getAttribute('aria-selected'),
        cliSelected: cliTab?.getAttribute('aria-selected'),
        agentHidden: agentPanel?.hidden,
        cliHidden: cliPanel?.hidden,
        line: document.querySelector('.install-line')?.textContent,
        rowBottom: row?.getBoundingClientRect().bottom,
        viewportHeight: window.innerHeight,
        strip,
      };
    })()`);
    assert.equal(before.agentSelected, 'true', 'catches: Agent prompt is not the default tab');
    assert.equal(before.cliSelected, 'false', 'catches: CLI tab starts selected');
    assert.equal(before.agentHidden, false, 'catches: Agent prompt panel starts hidden');
    assert.equal(before.cliHidden, true, 'catches: CLI panel starts visible');
    assert.equal(before.line, 'Install OpenWiz', 'catches: install prompt line altered');
    assert.ok(before.rowBottom > 0 && before.rowBottom <= before.viewportHeight, `catches: install pill below the fold at 390px (${before.rowBottom} > ${before.viewportHeight})`);
    assert.equal(before.strip, 'Claude Code · Codex · Cursor · or another coding agent', 'catches: compatible strip copy mismatch');

    const afterCli = await page.run(`(() => {
      document.querySelector('[data-install-tab="cli"]').click();
      const cliPanel = document.getElementById('panel-cli');
      const link = cliPanel?.querySelector('a');
      return {
        agentHidden: document.getElementById('panel-agent')?.hidden,
        cliHidden: cliPanel?.hidden,
        href: link?.getAttribute('href'),
        noteHref: [...document.querySelectorAll('.install-note a')].at(-1)?.getAttribute('href'),
        text: cliPanel?.textContent.replace(/\\s+/g, ' ').trim(),
      };
    })()`);
    assert.equal(afterCli.agentHidden, true, 'catches: Agent panel stays visible on CLI tab');
    assert.equal(afterCli.cliHidden, false, 'catches: CLI panel fails to show');
    assert.match(afterCli.href, /^https:\/\/github\.com\/openwizdev\/OpenWiz\/blob\/v\d+\.\d+\.\d+\/docs\/install\.md$/, 'catches: CLI tab misses macOS & Linux install guide link');
    assert.equal(afterCli.href, afterCli.noteHref, 'catches: CLI tab links a different release than the install note');
    assert.ok(afterCli.text.includes('macOS & Linux'), 'catches: CLI tab missing macOS & Linux wording');
  }, { size: [390, 844, true] });
});

test('reduced motion stops all animations while keeping Wiz selection working — catches: motion leaking under prefers-reduced-motion: reduce', async () => {
  const world = new World();
  await withHome(world, async page => {
    await page.until('!!window.gsap', 'GSAP loaded');
    const motion = await page.run(`(() => {
      const btn = document.querySelector('button.wiz-station[data-wiz="builder"]');
      if (!btn) return { found: false };
      btn.click();
      const running = document.getAnimations().filter(a => a.playState === 'running').length;
      const tweens = window.gsap ? window.gsap.globalTimeline.getChildren(true, true, false).length : 0;
      return { found: true, running, tweens, expanded: btn.getAttribute('aria-expanded') };
    })()`);
    assert.equal(motion.found, true, 'catches: Builder Wiz button missing under reduced motion');
    assert.equal(motion.running, 0, 'catches: CSS or Web animation running under reduced motion');
    assert.equal(motion.tweens, 0, 'catches: GSAP tween active under reduced motion');
    assert.equal(motion.expanded, 'true', 'catches: reduced motion breaks Wiz story button');
  }, { reducedMotion: true });
});

test('blocked GitHub API hides stars and failing registry hides teaser count while keeping verified rows — catches: 0 stars or broken teaser on fetch failure', async () => {
  const world = new World();
  world.github['GET /repos/openwizdev/OpenWiz'] = () => ({ abort: true });
  world.site['/market/registry.json'] = () => ({ status: 500, json: { error: 'unavailable' } });
  await withHome(world, async page => {
    await page.run('new Promise(resolve => setTimeout(resolve, 400))');
    const state = await page.run(`(() => {
      const stars = [...document.querySelectorAll('[data-stars]')].map(el => ({ hidden: el.hidden, text: el.textContent.trim() }));
      const count = document.querySelector('[data-market-count]');
      const verified = [...document.querySelectorAll('.market-teaser [data-status="verified"]')];
      const sprites = [...document.querySelectorAll('.market-teaser img')].map(img => img.getAttribute('src'));
      return {
        stars,
        countHidden: count?.hidden,
        verifiedCount: verified.length,
        sprites,
      };
    })()`);
    assert.ok(state.stars.length >= 1, 'catches: missing data-stars element');
    for (const star of state.stars) {
      assert.equal(star.hidden, true, 'catches: star badge shown when GitHub API fails');
      assert.equal(star.text, '', 'catches: 0 or fallback star count shown on error');
    }
    assert.equal(state.countHidden, true, 'catches: market teaser count shown when registry fails');
    assert.ok(state.verifiedCount >= 1, 'catches: verified rows disappeared when registry failed');
    assert.ok(state.sprites.every(src => src.startsWith('art/wiz/') && src.endsWith('.webp')), 'catches: teaser sprite not using relative art/wiz/ WebP');
  });
});

test('live market teaser shows receipt-only Verified badges and dynamic listing count — catches: Verified badge on unreceipted listing or missing live count', async () => {
  const world = new World();
  world.site['/market/featured.json'] = () => ({ status: 200, json: ['local', 'wizskills-build-ticket', 'wizloops-fleet-check'] });
  world.site['/market/registry.json'] = () => ({
    status: 200,
    json: {
      listings: [
        { id: 'local', name: 'Your own computer or VPS', status: 'verified', summary: 'Runs locally with your existing logins.', proof: { receipt: { date: '2026-11-20', path: 'receipts/local/2026-11-20-857d107ecdc5.txt', url: 'https://github.com/openwizdev/WizMarket/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/receipts/local/2026-11-20-857d107ecdc5.txt' } } },
        { id: 'wizskills-build-ticket', name: 'Build ticket', status: 'verified', summary: 'Skill checked without host receipt.', proof: { skill: { source: 'openwizdev/WizSkills@' + 'a'.repeat(40), check: 'ok', url: 'https://github.com/openwizdev/WizSkills/tree/' + 'a'.repeat(40) } } },
        { id: 'wizloops-fleet-check', name: 'Fleet check', status: 'listed', summary: 'Loop catalog entry.' },
      ],
    },
  });
  await withHome(world, async page => {
    const hasCount = await page.run('!!document.querySelector("[data-market-count]")');
    assert.equal(hasCount, true, 'catches: missing market teaser count element');
    await page.until('!document.querySelector("[data-market-count]").hidden', 'live market teaser count');
    const state = await page.run(`(() => {
      const countText = document.querySelector('[data-market-count]').textContent.trim();
      const cards = [...document.querySelectorAll('.market-teaser .teaser-card')].map(card => ({
        id: card.dataset.listing,
        status: card.dataset.status,
        badge: card.querySelector('.teaser-badge')?.textContent.trim(),
      }));
      return { countText, cards };
    })()`);
    assert.ok(state.countText.includes('3'), `catches: live registry count not reflected (${state.countText})`);
    assert.deepEqual(state.cards, [
      { id: 'local', status: 'verified', badge: 'Verified' },
      { id: 'wizskills-build-ticket', status: 'listed', badge: 'Listed' },
      { id: 'wizloops-fleet-check', status: 'listed', badge: 'Listed' },
    ], 'catches: Verified badge granted to a listing without a receipt');
  });
});

test('built homepage has honest kernel cards, steps 1 to 5 and relative WebP assets — catches: missing below-the-fold sections or PNG/absolute asset leak', async () => {
  const html = await readFile(DIST_INDEX, 'utf8');
  assert.ok(html.includes('Why the kernel'), 'catches: missing Why the kernel section');
  assert.ok(html.includes('Uses your existing logins'), 'catches: missing honest login wording');
  assert.ok(/verifiable run receipts/i.test(html), 'catches: missing verifiable run receipts wording');
  const steps = html.match(/<li class="factory-step">/g) || [];
  assert.equal(steps.length, 5, 'catches: steps 1 to 5 missing from homepage');
  assert.doesNotMatch(html, /art\/(?:factory|wiz\/)[^"]*\.(?:png|jpe?g)/i, 'catches: PNG or JPG hero/wiz asset leaked');
});

test('catches: invented commands in factory stories', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const runs = [...html.matchAll(/class="wiz-example-tag">example run<\/span><code>([^<]+)<\/code>/g)];
  assert.equal(runs.length, 6);
  for (const [, command] of runs) {
    assert.match(command, /^openwiz (?:help --agent|fleet 412|models --json|receipt 412|usage --json|fleets --json)$/);
  }
});

test('catches: homepage guards accepting planted claims, fixed stars or listing totals', async () => {
  const { execFileSync } = await import('node:child_process');
  execFileSync('python3', ['-B', '-c', `
from pathlib import Path
from check import check_homepage_guards
root = Path('../dist')
html = (root / 'index.html').read_text()
script, = root.glob('site.*.js')
def validate(text):
    check_homepage_guards(root, text, None, script.read_text(), {'site.js': script.name})
validate(html)
for old, new, reason in [
    ('<span data-stars hidden></span>', '<span data-stars>42</span>', 'never hard-coded'),
    ('data-market-count hidden>', 'data-market-count>1030 listings', 'hard-coded listing count'),
    ('Uses your existing logins', 'Zero-login agent factory', 'banned homepage claim'),
    ('verifiable run receipts', 'signed run receipts', 'banned homepage claim'),
    ('verifiable run receipts', 'saves money vs Claude, 50% cheaper ($0)', 'banned homepage claim'),
]:
    assert old in html, old
    try:
        validate(html.replace(old, new, 1))
    except AssertionError as error:
        assert reason in str(error), error
    else:
        raise AssertionError(new)
validate(html)
`], { cwd: new URL('../scripts/', import.meta.url), timeout: 30000 });
});

test('catches: calc() sums without spaces, which browsers drop', async () => {
  const css = await readFile(new URL('../site.css', import.meta.url), 'utf8');
  const unspaced = /[\w)%][+-](?=[\d.(]|(?:calc|min|max|clamp)\()/;
  const sums = text => [...text.matchAll(/(?:calc|min|max|clamp)\([^;{}]*/g)]
    .map(([value]) => value.replace(/var\(--[\w-]+\)/g, '1px'))
    .filter(value => unspaced.test(value));
  assert.equal(sums('a{height:calc(56.25cqw+max(9.375cqw,36px));margin:calc(-1 * var(--m)+8px);width:calc(100%-20px)}').length, 3);
  assert.deepEqual(sums(css), []);
});

for (const [width, height, mobile, bleed] of [[390, 844, true, true], [1440, 900, false, false]]) {
  test(`catches: video controls covering the spec picture, or a clipped moments strip, at ${width}px`, async () => {
    await withHome(new World(), async page => {
      const got = await page.run(`(() => {
        const frame = document.querySelector('.spec-frame');
        const video = frame.querySelector('.spec-video');
        frame.classList.remove('is-resting');
        video.controls = true;
        return {
          room: video.getBoundingClientRect().height - frame.clientWidth * 9 / 16,
          margin: parseFloat(getComputedStyle(document.querySelector('.moment-stage')).marginLeft),
        };
      })()`);
      assert.ok(got.room >= 35.5, `controls have ${got.room}px below the picture`);
      assert.equal(got.margin < 0, bleed, `moments strip margin is ${got.margin}px`);
    }, { size: [width, height, mobile] });
  });

  test(`catches: a tap on one Wiz opening its neighbour at ${width}px`, async () => {
    await withHome(new World(), async page => {
      const hits = await page.run(`(() => {
        document.querySelector('.factory-canvas').scrollIntoView({ block: 'center', behavior: 'instant' });
        const stations = [...document.querySelectorAll('.wiz-station')];
        return stations.flatMap(active => {
          active.click();
          return stations.map(station => {
            const box = station.getBoundingClientRect();
            const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
            return [station.dataset.wiz, hit?.closest('.wiz-station')?.dataset.wiz];
          });
        });
      })()`);
      assert.equal(hits.length, 36);
      for (const [wiz, hit] of hits) assert.equal(hit, wiz);
    }, { size: [width, height, mobile] });
  });
}

test('catches: copy promising that merges wait for the user, or that OpenWiz runs Cursor', async () => {
  const html = await readFile(DIST_INDEX, 'utf8');
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.equal(text.match(/merging stays your call|your own merge button/i)?.[0], undefined);
  assert.equal(text.match(/\b(?:runs|drives)\b[^.]*\bCursor\b/i)?.[0], undefined);
  assert.ok(text.includes('merge under the plan you approved'));
});
