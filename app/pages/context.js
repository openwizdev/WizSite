'use strict';
(() => {
  const OW = window.OW;

  // Reads only openwiz.context-window.v1 reports (OpenWiz contracts/context-window.v1.md and its schema), in the
  // browser. The page never sends the report anywhere and writes nothing: it hands the user a line for their agent.
  const SCHEMA = 'openwiz.context-window.v1';
  const AGENTS = ['claude-code', 'codex'];
  const AGENT_NAMES = { 'claude-code': 'Claude Code', codex: 'Codex' };
  const FAMILY = { 'claude-code': 'claude', codex: 'gpt' };
  const KINDS = [['skill', 'Skills'], ['instruction-file', 'Instruction files'], ['tool-server', 'Tool servers']];
  const KIND_WORD = { skill: 'skill', 'instruction-file': 'instruction file', 'tool-server': 'tool server' };
  const ORIGINS = ['user', 'project', 'plugin', 'openwiz'];
  const ORIGIN_WORD = { user: 'yours', project: 'the project\'s', plugin: 'a plugin\'s', openwiz: 'OpenWiz\'s' };
  const TOKEN_WHY = { 'not-started': 'not started', unreadable: 'unreadable', 'not-read': 'not read' };
  const TRIGGER_WHY = { 'unparseable-log': 'a log couldn\'t be read', unreadable: 'unreadable', 'not-read': 'not read' };
  const AGENT_WHY = { 'not-read': 'this report doesn\'t read its folder', unreadable: 'its folder couldn\'t be read' };
  const SWITCH = { file: '.claude/settings.local.json', key: 'skillOverrides' };

  class Refused extends Error {}
  const refuse = why => { throw new Refused(why); };
  const object = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const closed = (v, keys) => object(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
  const count = v => Number.isSafeInteger(v) && v >= 0;
  const text = (pattern, max) => v => typeof v === 'string' && v.length >= 1 && v.length <= max && pattern.test(v);
  const stamp = text(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/, 20);
  const day = text(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/, 10);
  const skillName = text(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/, 200);
  const itemName = text(/^[A-Za-z0-9._][A-Za-z0-9._:/ -]*$/, 300);
  const folder = text(/^[^/]+$/, 255);
  const recId = text(/^ctx-[0-9a-f]{16}$/, 20);
  const listOf = (v, each) => Array.isArray(v) && v.every(each);

  const margin = m => (closed(m, ['status']) && m.status === 'unmeasured')
    || (closed(m, ['status', 'low_percent', 'high_percent', 'measured_on', 'counter']) && m.status === 'measured'
      && Number.isSafeInteger(m.low_percent) && Number.isSafeInteger(m.high_percent) && day(m.measured_on)
      && typeof m.counter === 'string' && m.counter.length >= 1 && m.counter.length <= 300);
  const tokens = t => (closed(t, ['state', 'value']) && t.state === 'estimate' && count(t.value))
    || (closed(t, ['state', 'reason']) && t.state === 'unknown' && Object.hasOwn(TOKEN_WHY, t.reason));
  const triggers = t => (closed(t, ['state', 'value']) && t.state === 'count' && count(t.value))
    || (closed(t, ['state', 'reason']) && t.state === 'unknown' && Object.hasOwn(TRIGGER_WHY, t.reason));
  const common = i => ORIGINS.includes(i.origin) && ['launch', 'on-demand'].includes(i.loads) && tokens(i.tokens);
  const item = i => (closed(i, ['kind', 'name', 'origin', 'loads', 'tokens', 'triggers']) && i.kind === 'skill'
      && skillName(i.name) && common(i) && triggers(i.triggers))
    || (closed(i, ['kind', 'name', 'origin', 'loads', 'tokens']) && ['instruction-file', 'tool-server'].includes(i.kind)
      && itemName(i.name) && common(i));
  const agent = a => (closed(a, ['agent', 'status', 'config_folder', 'items', 'totals']) && a.status === 'installed'
      && ['default', 'moved'].includes(a.config_folder) && listOf(a.items, item)
      && closed(a.totals, ['known_tokens', 'unknown_items']) && count(a.totals.known_tokens) && count(a.totals.unknown_items))
    || (closed(a, ['agent', 'status']) && a.status === 'not-installed')
    || (closed(a, ['agent', 'status', 'reason']) && a.status === 'unknown' && Object.hasOwn(AGENT_WHY, a.reason));
  const apply = p => (closed(p, ['state', 'setting']) && p.state === 'can-apply' && closed(p.setting, ['file', 'key'])
      && p.setting.file === SWITCH.file && p.setting.key === SWITCH.key)
    || (closed(p, ['state', 'reason']) && p.state === 'cant-apply' && typeof p.reason === 'string'
      && p.reason.length >= 1 && p.reason.length <= 300);
  const recommendation = r => closed(r, ['id', 'agent', 'action', 'skills', 'tokens_saved', 'reason', 'apply'])
    && recId(r.id) && AGENTS.includes(r.agent) && r.action === 'turn-off-for-project'
    && r.skills.length >= 1 && listOf(r.skills, skillName) && count(r.tokens_saved)
    && typeof r.reason === 'string' && r.reason.length >= 1 && r.reason.length <= 300 && apply(r.apply);

  function check(r) {
    if (!closed(r, ['schema', 'kind', 'read_at', 'project', 'window', 'estimate', 'agents', 'recommendations'])) refuse('its fields are not a report\'s');
    if (!stamp(r.read_at)) refuse('its read time is broken');
    if (!closed(r.project, ['folder']) || !folder(r.project.folder)) refuse('its project is broken');
    if (!closed(r.window, ['days', 'from', 'to']) || r.window.days !== 14 || !stamp(r.window.from) || !stamp(r.window.to)) refuse('its window is broken');
    const e = r.estimate;
    if (!closed(e, ['method', 'label', 'margins']) || e.method !== 'utf8-bytes-div-4-ceil' || e.label !== 'estimate'
      || !closed(e.margins, ['claude', 'gpt']) || !margin(e.margins.claude) || !margin(e.margins.gpt)) refuse('its estimate is broken');
    if (!Array.isArray(r.agents) || r.agents.length !== 2 || !r.agents.every((a, i) => object(a) && a.agent === AGENTS[i])) {
      refuse('it does not list Claude Code then Codex');
    }
    r.agents.forEach(a => agent(a) || refuse(`its ${AGENT_NAMES[a.agent]} entry is broken`));
    if (!listOf(r.recommendations, recommendation)) refuse('a recommendation is broken');
    return r;
  }

  // read(text) -> { state: 'report', report } | { state: 'other', schema } | { state: 'unreadable', why }
  function read(input) {
    let doc;
    try { doc = JSON.parse(String(input)); } catch { return { state: 'unreadable', why: 'it is not JSON' }; }
    if (!object(doc)) return { state: 'unreadable', why: 'it is not a JSON object' };
    if (doc.schema !== SCHEMA) {
      const named = typeof doc.schema === 'string' && /^[A-Za-z0-9._-]{1,80}$/.test(doc.schema) ? doc.schema : null;
      return { state: 'other', schema: named };
    }
    if (doc.kind !== 'report') return { state: 'unreadable', why: 'it is an answer, not a report' };
    try { return { state: 'report', report: check(doc) }; } catch (error) {
      if (!(error instanceof Refused)) throw error;
      return { state: 'unreadable', why: error.message };
    }
  }

  const about = n => `about ${n.toLocaleString('en-US')}`;
  const tokensText = t => (t.state === 'estimate' ? `${about(t.value)} tokens` : `unknown (${TOKEN_WHY[t.reason]})`);
  const triggersText = t => (t.state === 'count' ? `used ${t.value} ${t.value === 1 ? 'time' : 'times'} in 14 days` : `use unknown (${TRIGGER_WHY[t.reason]})`);
  const totalText = totals => `${about(totals.known_tokens)} tokens load before you type`
    + (totals.unknown_items ? `, plus ${totals.unknown_items} ${totals.unknown_items === 1 ? 'item' : 'items'} of unknown size` : '');
  const marginText = (m, name) => (m.status === 'measured'
    ? `${name}: the real count is between ${m.low_percent}% and ${m.high_percent}% off this estimate (measured ${m.measured_on} with ${m.counter}).`
    : `${name}: the margin of error is not measured yet.`);
  const when = at => at.replace('T', ' ').replace(/:00Z$|Z$/, '') + ' UTC';
  const list = names => (names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

  // The exact line the user pastes to the agent: it previews first and changes nothing without the user's yes.
  function line(rec) {
    if (rec.apply.state !== 'can-apply') return null;
    return `Run \`openwiz context apply ${rec.id}\` in this project to preview turning off ${list(rec.skills)} for this project in ${AGENT_NAMES[rec.agent]}; `
      + `show me the preview, and apply it with \`openwiz context apply ${rec.id} --yes\` only after I say yes.`;
  }

  OW.context = { read, line, SCHEMA };

  const MAKE = 'Ask your agent to run `openwiz context --json` in your project, then paste what it prints here or open it as a file.';
  const shown = { root: null, out: null, result: null, copied: {} };

  function bar(a) {
    const { h } = OW.ui;
    const launch = a.items.filter(i => i.loads === 'launch');
    const sums = KINDS.map(([kind, word]) => [kind, word, launch.filter(i => i.kind === kind && i.tokens.state === 'estimate')
      .reduce((n, i) => n + i.tokens.value, 0)]);
    const parts = sums.filter(([, , n]) => n > 0);
    const label = parts.length ? parts.map(([, word, n]) => `${word}: ${about(n)} tokens`).join(', ') : 'nothing of known size';
    const el = h('div', { class: `bar context-bar${parts.length ? '' : ' unknown'}`, role: 'img', 'aria-label': label },
      parts.map(([kind, word]) => h('i', { class: `k-${kind}`, title: word })));
    parts.forEach(([, , n], i) => { el.children[i].style.flex = String(n); });
    const key = h('ul', { class: 'context-key' }, sums.map(([kind, word, n]) => {
      const unknown = launch.filter(i => i.kind === kind && i.tokens.state === 'unknown').length;
      const known = launch.some(i => i.kind === kind && i.tokens.state === 'estimate');
      const size = unknown ? `${unknown} of unknown size` : 'none';
      return h('li', { class: `k-${kind}` }, h('span', { class: 'swatch', 'aria-hidden': 'true' }), `${word}: `,
        known ? `${about(n)}${unknown ? ` + ${size}` : ''}` : size);
    }));
    return [el, key];
  }

  function agentCard(a, report) {
    const { h } = OW.ui;
    const name = AGENT_NAMES[a.agent];
    if (a.status === 'not-installed') {
      return h('div', { class: `card context-agent ${a.agent}` }, h('h3', {}, name), h('p', {}, 'Not installed on this computer.'));
    }
    if (a.status === 'unknown') {
      return h('div', { class: `card context-agent ${a.agent}` }, h('h3', {}, name),
        OW.ui.unknown(`What ${name} loads isn't known: ${AGENT_WHY[a.reason]}. It is not empty.`));
    }
    const rows = a.items.map(i => h('li', { class: `context-item ${i.loads}` },
      h('span', { class: 'what' }, h('b', {}, i.name), ` ${KIND_WORD[i.kind]}, ${ORIGIN_WORD[i.origin]}`, i.loads === 'on-demand' ? ', loads on demand' : ''),
      h('span', { class: `tokens${i.tokens.state === 'unknown' ? ' is-unknown' : ''}` }, tokensText(i.tokens)),
      i.triggers ? h('span', { class: `uses${i.triggers.state === 'unknown' ? ' is-unknown' : ''}` }, triggersText(i.triggers)) : null));
    return h('div', { class: `card context-agent ${a.agent}` },
      h('h3', {}, name),
      h('p', { class: 'context-total' }, totalText(a.totals)),
      ...bar(a),
      h('p', { class: 'small' }, a.config_folder === 'moved' ? 'Read from its moved settings folder. ' : '',
        marginText(report.estimate.margins[FAMILY[a.agent]], 'Estimate'), ' Items that load on demand are listed and left out of the total.'),
      a.items.length ? h('ul', { class: 'context-items' }, rows) : h('p', {}, 'Nothing loads before you type.'));
  }

  function recCard(rec, el) {
    const { h } = OW.ui;
    const text = line(rec);
    const copied = shown.copied[rec.id];
    const copy = () => {
      const record = { state: null };
      shown.copied[rec.id] = record;
      Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => true, () => false).then(ok => {
        record.state = ok;
        if (shown.copied[rec.id] === record && shown.out?.isConnected) draw(el);
      });
    };
    return h('div', { class: `card context-rec ${rec.apply.state}` },
      h('h3', {}, `Turn off ${rec.skills.length === 1 ? 'one skill' : `${rec.skills.length} skills`} in ${AGENT_NAMES[rec.agent]} for this project`),
      h('p', {}, h('b', {}, list(rec.skills)), ` saves ${about(rec.tokens_saved)} tokens.`),
      h('p', {}, rec.reason),
      h('div', { class: 'num' }, rec.id),
      text
        ? [h('div', { class: 'handoff notice', role: 'status' }, h('span', {},
            h('b', {}, copied?.state === true ? 'Copied. Paste it to your agent: ' : copied?.state === false ? 'Copy this line for your agent: ' : 'The line for your agent: '),
            h('code', { class: 'context-line' }, text))),
          h('p', { class: 'actions' }, h('button', { class: 'btn', type: 'button', 'data-focus': `context:copy:${rec.id}`, onclick: copy }, 'Copy the line'))]
        : h('div', { class: 'notice slow context-cant' }, h('span', {}, h('b', {}, 'Can\'t be applied. '), rec.apply.reason)));
  }

  function draw(el) {
    const { h } = OW.ui;
    const result = shown.result;
    if (!result) return shown.out.replaceChildren(h('p', { class: 'small' }, MAKE));
    if (result.state === 'other') {
      return shown.out.replaceChildren(OW.ui.unknown(`This report is ${result.schema ? `in the format ${result.schema}` : 'in another format'}, and this panel reads only ${SCHEMA}. Nothing from it is shown.`));
    }
    if (result.state === 'unreadable') {
      return shown.out.replaceChildren(OW.ui.unknown(`This report couldn't be read (${result.why}), so nothing from it is shown. ${MAKE}`));
    }
    const r = result.report;
    const recs = r.recommendations;
    shown.out.replaceChildren(
      h('p', { class: 'context-read' }, h('b', {}, r.project.folder), `: read ${when(r.read_at)}, with skill use counted over the ${r.window.days} days from ${when(r.window.from)} to ${when(r.window.to)}. `
        + 'Every count is an estimate, the text\'s bytes divided by four.'),
      h('div', { class: 'cards context-agents' }, r.agents.map(a => agentCard(a, r))),
      h('h2', {}, 'Recommendations'),
      recs.length ? h('div', { class: 'cards context-recs' }, recs.map(rec => recCard(rec, el))) : h('p', {}, 'Nothing to turn off.'));
  }

  function build(el) {
    const { h } = OW.ui;
    const area = h('textarea', { class: 'context-paste', rows: '4', spellcheck: 'false', 'aria-label': 'The report', placeholder: 'Paste the report here' });
    const take = value => { shown.result = read(value); shown.copied = {}; draw(el); };
    const file = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'Open a report file', onchange: () => {
      const picked = file.files?.[0];
      if (!picked) return;
      picked.text().then(take, () => { shown.result = { state: 'unreadable', why: 'the file couldn\'t be opened' }; draw(el); });
      file.value = '';
    } });
    shown.out = h('div', { class: 'context-out', 'aria-live': 'polite' });
    shown.root = h('div', { class: 'context' },
      h('p', { class: 'small' }, 'See what your agents load before you type. The report stays in this browser: the page reads it here and never uploads it.'),
      h('div', { class: 'context-in' }, area,
        h('p', { class: 'actions' },
          h('button', { class: 'btn primary', type: 'button', 'data-focus': 'context:show', onclick: () => take(area.value) }, 'Show the report'),
          ' ', h('label', { class: 'btn context-file' }, 'Open a file', file))),
      shown.out);
    draw(el);
  }

  OW.page({
    id: 'context',
    title: 'Context',
    icon: 'models',
    feeds: [],
    render(el) {
      if (!shown.root) build(el);
      OW.ui.fill(el, shown.root);
    },
  });
})();
