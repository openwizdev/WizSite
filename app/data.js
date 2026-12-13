'use strict';
(() => {
  const OW = (window.OW = window.OW || {});
  const API = 'https://api.github.com';
  const AUTH_KEY = 'openwiz.app.auth';
  const REPO_KEY = 'openwiz.app.repo';
  const V2_KEY = 'openwiz.app.v2';
  const V2_VALUES = ['on', 'dry-run', 'off'];
  const TRIAL_KEY = 'openwiz.app.trial';
  const TRIAL_VALUES = ['video', 'card', 'off'];
  const TRIAL_LOG_KEY = 'openwiz.app.trial-log';
  const TRIAL_LOG_MAX = 500;
  const LOW = 100;
  const PAUSE_DEFAULT = 5 * 60 * 1000;
  const scriptOf = (() => {
    try { return Object.getOwnPropertyDescriptor(Document.prototype, 'currentScript')?.get ?? null; } catch { return null; }
  })();
  const recordsScript = (() => {
    const next = scriptOf?.call(document)?.nextElementSibling;
    return next?.tagName === 'SCRIPT' && /^\/app\/records(?:\.[0-9a-f]{10})?\.js$/.test(next.getAttribute('src') || '') ? next : null;
  })();
  const positive = n => Number.isSafeInteger(n) && n > 0;
  const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);

  const memory = new Map();
  const store = {
    get(key) {
      try {
        const raw = localStorage.getItem(key);
        if (raw !== null) return JSON.parse(raw);
      } catch {
        return memory.has(key) ? memory.get(key) : null;
      }
      return memory.has(key) ? memory.get(key) : null;
    },
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        memory.delete(key);
        return true;
      } catch {
        memory.set(key, value);
        return false;
      }
    },
    drop(key) {
      memory.delete(key);
      try { localStorage.removeItem(key); } catch {}
    },
  };
  const auth = {
    get: () => store.get(AUTH_KEY),
    session: () => store.get(AUTH_KEY)?.session ?? null,
    signedIn: () => Boolean(store.get(AUTH_KEY)?.token),
    account() {
      const kept = store.get(AUTH_KEY);
      return kept?.token && positive(kept.account) ? kept.account : null;
    },
    keep(grant, session) {
      const now = Date.now();
      const prior = store.get(AUTH_KEY);
      return store.set(AUTH_KEY, {
        session,
        account: prior?.session === session && positive(prior.account) ? prior.account : null,
        token: grant.access_token,
        expiresAt: grant.expires_in ? now + grant.expires_in * 1000 : null,
        refresh: grant.refresh_token || null,
        refreshExpiresAt: grant.refresh_token_expires_in ? now + grant.refresh_token_expires_in * 1000 : null,
      });
    },
    signOut() {
      store.drop(AUTH_KEY);
      store.drop(REPO_KEY);
      listed.clear();
      refreshing = null;
      stop();
      Object.assign(limit, { remaining: null, limit: null, pausedUntil: null });
    },
  };
  const listed = new Map();
  const repo = {
    get: () => store.get(REPO_KEY),
    pick(full) {
      const [owner, name] = full.split('/');
      store.set(REPO_KEY, { owner, name, full, ...(listed.has(full) ? { private: listed.get(full) } : {}) });
    },
    forget: () => store.drop(REPO_KEY),
  };
  const v2 = {
    get() {
      const value = store.get(V2_KEY);
      return value === 'on' || value === 'dry-run' ? value : 'off';
    },
  };
  const trial = {
    get() {
      const value = store.get(TRIAL_KEY);
      return value === 'video' || value === 'card' ? value : 'off';
    },
    entries() {
      const kept = store.get(TRIAL_LOG_KEY);
      return Array.isArray(kept) ? kept : [];
    },
    note(key, event) {
      const arm = trial.get();
      if (arm === 'off' || typeof key !== 'string' || typeof event !== 'string') return;
      store.set(TRIAL_LOG_KEY, [...trial.entries(), { key, arm, event, t: Date.now() }].slice(-TRIAL_LOG_MAX));
    },
    clear: () => store.drop(TRIAL_LOG_KEY),
  };
  {
    const params = new URLSearchParams(location.search);
    let changed = false;
    for (const [name, key, values] of [['v2', V2_KEY, V2_VALUES], ['trial', TRIAL_KEY, TRIAL_VALUES]]) {
      if (!params.has(name)) continue;
      if (values.includes(params.get(name))) store.set(key, params.get(name));
      params.delete(name);
      changed = true;
    }
    if (changed) {
      const rest = params.toString();
      history.replaceState(null, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
    }
  }


  class Refused extends Error {}
  const WRITE = Symbol('the records layer');
  const OWNER_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
  const REPO_NAME = /^(?!\.\.?$)[A-Za-z0-9._-]{1,100}$/;
  function oneComment(url, body) {
    const picked = repo.get();
    if (!picked || !OWNER_NAME.test(picked.owner) || !REPO_NAME.test(picked.name) || v2.get() !== 'on') return false;
    const base = `${API}/repos/${picked.owner}/${picked.name}/issues/`;
    return url.startsWith(base) && /^[1-9][0-9]{0,9}\/comments$/.test(url.slice(base.length))
      && Object.keys(body).length === 1 && typeof body.body === 'string';
  }
  const readQuery = body => Object.keys(body).every(key => key === 'query' || key === 'variables') && typeof body.query === 'string'
    && /^\s*query\s/.test(body.query) && !/\b(mutation|subscription)\b/i.test(body.query) && (body.variables === undefined || object(body.variables));
  function allowed(method, url, text, key) {
    let body;
    try { body = text === undefined ? undefined : JSON.parse(text); } catch { return false; }
    if (url.startsWith(`${API}/`)) {
      if (method === 'GET') return body === undefined;
      if (method !== 'POST' || !object(body)) return false;
      if (key === WRITE && oneComment(url, body)) return true;
      return url === `${API}/graphql` && readQuery(body);
    }
    return method === 'POST' && object(body) && (url === '/api/sign-in/token' || url === '/api/sign-in/refresh');
  }
  async function ask(method, url, body, headers = {}, key, redirect = 'follow') {
    const text = body === undefined ? undefined : JSON.stringify(body);
    if (!allowed(method, url, text, key)) throw new Refused(`the app never sends ${method} ${url}`);
    return fetch(url, {
      method,
      headers: { ...(text !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: text,
      credentials: url.startsWith('/') ? 'same-origin' : 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect,
    });
  }


  class SignInError extends Error {
    constructor(code, reason = null) {
      super(code);
      this.code = code;
      this.reason = reason;
    }
  }

  async function finishSignIn(code, state) {
    let response;
    try {
      response = await ask('POST', '/api/sign-in/token', { code, state });
    } catch {
      throw new SignInError('network_error');
    }
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const codeName = typeof body?.error === 'string' ? body.error : 'sign_in_failed';
      const reason = typeof body?.reason === 'string' ? body.reason : null;
      throw new SignInError(codeName, reason);
    }
    if (!body?.access_token) throw new SignInError('github_refused');
    if (!auth.keep(body, crypto.randomUUID())) {
      auth.signOut();
      throw new SignInError('storage_blocked');
    }
    await resolveAccount();
  }
  let refreshing = null;
  function refresh(session) {
    if (refreshing?.session !== session) {
      const run = (async () => {
        const kept = auth.get();
        if (kept?.session !== session || !kept.refresh || (kept.refreshExpiresAt && kept.refreshExpiresAt < Date.now())) return false;
        const response = await ask('POST', '/api/sign-in/refresh', { refresh_token: kept.refresh });
        const grant = response.ok ? await response.json() : null;
        if (auth.session() !== session || !grant?.access_token) return false;
        auth.keep(grant, session);
        return true;
      })().catch(() => false).finally(() => { if (refreshing?.run === run) refreshing = null; });
      refreshing = { session, run };
    }
    return refreshing.run;
  }

  class Ended extends Error {}
  class SignedOut extends Error {}

  async function github(method, path, body) {
    const session = auth.session();
    if (!session) throw new Ended();
    const still = () => { if (auth.session() !== session) throw new Ended(); };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const kept = auth.get();
      if (kept.expiresAt && kept.expiresAt < Date.now() + 60_000 && attempt === 0) {
        const renewed = await refresh(session);
        still();
        if (!renewed) {
          auth.signOut();
          throw new SignedOut();
        }
      }
      const response = await ask(method, `${API}${path}`, body, {
        Authorization: `Bearer ${auth.get().token}`,
        Accept: 'application/vnd.github+json',
      });
      still();
      if (response.status !== 401) return response;
      const renewed = attempt === 0 && (await refresh(session));
      still();
      if (renewed) continue;
      auth.signOut();
      throw new SignedOut();
    }
    throw new SignedOut();
  }


  const MAX_PAGES = 50;
  function nextPage(response, path) {
    const link = (response.headers.get('Link') || '').split(',').map(part => part.match(/^\s*<([^>]*)>\s*;\s*rel="next"\s*$/)).find(Boolean);
    if (!link) return { done: true };
    let url;
    try { url = new URL(link[1]); } catch { return { done: false }; }
    const keys = [...url.searchParams.keys()];
    const fine = url.origin === API && url.pathname === path && !url.hash && !url.username && !url.password
      && keys.every(key => key === 'per_page' || key === 'page') && /^\d+$/.test(url.searchParams.get('page') || '');
    return fine ? { next: `${url.pathname}${url.search}` } : { done: false };
  }
  async function every(path, field) {
    const items = [];
    let at = `${path}?per_page=100`;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const response = await github('GET', at);
      if (!response.ok) {
        if (!page) throw new Error(`GitHub answered ${response.status}`);
        return { items, complete: false };
      }
      const body = await response.json().catch(() => null);
      if (!Array.isArray(body?.[field])) {
        if (!page) throw new Error('GitHub answered an unreadable list');
        return { items, complete: false };
      }
      items.push(...body[field]);
      const next = nextPage(response, path);
      if (!next.next) return { items, complete: next.done };
      at = next.next;
    }
    return { items, complete: false };
  }

  async function repositories() {
    const installs = await every('/user/installations', 'installations');
    let complete = installs.complete;
    const repos = [];
    for (const install of installs.items) {
      if (!Number.isSafeInteger(install?.id)) { complete = false; continue; }
      try {
        const page = await every(`/user/installations/${install.id}/repositories`, 'repositories');
        complete &&= page.complete;
        for (const r of page.items) {
          if (typeof r?.full_name !== 'string') continue;
          repos.push({ full: r.full_name, private: Boolean(r.private) });
          listed.set(r.full_name, Boolean(r.private));
        }
      } catch (error) {
        if (error instanceof Ended || error instanceof SignedOut) throw error;
        complete = false;
      }
    }
    const picked = repo.get();
    if (picked && listed.has(picked.full) && picked.private !== listed.get(picked.full)) store.set(REPO_KEY, { ...picked, private: listed.get(picked.full) });
    return { repos: repos.sort((a, b) => a.full.localeCompare(b.full)), complete, installations: installs.items.length };
  }


  const SPECS = `query Specs($owner: String!, $name: String!, $specs: String!) {
  rateLimit { limit remaining resetAt }
  specSearch: search(query: $specs, type: ISSUE_ADVANCED, first: 100) {
    totalCount: issueCount
    nodes { ... on Issue { number title url updatedAt labels(first: 20) { nodes { name } } subIssuesSummary { total completed } } }
  }
  repository(owner: $owner, name: $name) {
    issues(first: 100, states: OPEN, orderBy: {field: UPDATED_AT, direction: DESC}) {
      totalCount
      nodes { number title url updatedAt labels(first: 20) { nodes { name } } subIssuesSummary { total completed } }
    }
    youIssues: issues(first: 50, states: OPEN, labels: ["needs-info"], orderBy: {field: UPDATED_AT, direction: DESC}) {
      totalCount
      nodes { number title url updatedAt labels(first: 20) { nodes { name } } issueDependenciesSummary { blockedBy } }
    }
    peopleIssues: issues(first: 50, states: OPEN, labels: ["ready-for-human"], orderBy: {field: UPDATED_AT, direction: DESC}) {
      totalCount
      nodes { number title url updatedAt labels(first: 20) { nodes { name } } issueDependenciesSummary { blockedBy } }
    }
    fleet: object(expression: "HEAD:docs/agents/fleet.md") { ... on Blob { text } }
  }
}`;
  const SPEC_DETAILS = 60;
  const RECENT = 'orderBy: {field: UPDATED_AT, direction: DESC}';
  const TICKET = 'number title url state stateReason repository { nameWithOwner }';
  const SPEC_CHUNK = 6;
  const STALE_MAX = 60 * 60 * 1000;
  const CHUNK_TICKETS = 60;
  function specNumbers(repository) {
    return (repository.specIssues?.nodes || []).filter(issue => Number.isSafeInteger(issue?.number)).slice(0, SPEC_DETAILS)
      .map(issue => ({ n: issue.number, tickets: Math.min(50, issue.subIssuesSummary?.total ?? 50) }));
  }
  function chunksOf(specs) {
    const out = [];
    let chunk = [];
    let tickets = 0;
    for (const spec of specs) {
      if (chunk.length && (chunk.length >= SPEC_CHUNK || tickets + spec.tickets > CHUNK_TICKETS)) { out.push(chunk); chunk = []; tickets = 0; }
      chunk.push(spec.n);
      tickets += spec.tickets;
    }
    if (chunk.length) out.push(chunk);
    return out;
  }
  const whole = detail => Boolean(detail?.subIssues && detail.comments && (detail.subIssues.nodes || []).every(Boolean));
  function specTickets(numbers) {
    return `query SpecTickets($owner: String!, $name: String!) {
  rateLimit { limit remaining resetAt }
  repository(owner: $owner, name: $name) {${numbers.map(n => `
    s${n}: issue(number: ${n}) { number
      comments(first: 50, ${RECENT}) { totalCount nodes { databaseId body url createdAt updatedAt author { login } } }
      subIssues(first: 50) { totalCount nodes { ${TICKET} labels(first: 20) { nodes { name } }
        blockedBy(first: 10) { totalCount nodes { ${TICKET} } }
        closedByPullRequestsReferences(first: 5) { totalCount nodes { url state isDraft reviewDecision
          commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } } }
        comments(first: 20, ${RECENT}) { totalCount nodes { databaseId body createdAt updatedAt author { login } } } } } }`).join('')}
  }
}`;
  }
  const limited = answer => Array.isArray(answer?.errors) && answer.errors.some(e => e?.type === 'RATE_LIMIT');
  const PULLS = `closedByPullRequestsReferences(first: 5, includeClosedPrs: true) { totalCount nodes { url state isDraft reviewDecision
          commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } } }`;
  const AGENTS = `query Agents($owner: String!, $name: String!, $since: DateTime!, $after: String) {
  rateLimit { limit remaining resetAt }
  repository(owner: $owner, name: $name) {
    issues(first: 50, after: $after, filterBy: {since: $since}, orderBy: {field: UPDATED_AT, direction: DESC}) {
      totalCount pageInfo { hasNextPage endCursor }
      nodes { number title url state updatedAt
        comments(first: 20, orderBy: {field: UPDATED_AT, direction: DESC}) { totalCount nodes { databaseId body createdAt updatedAt author { login } } }
        ${PULLS} }
    }
    fleet: object(expression: "HEAD:docs/agents/fleet.md") { ... on Blob { text } }
  }
}`;
  const PULL_REFRESH = 50;
  const DAY = 24 * 60 * 60 * 1000;
  const SKEW = 5 * 60 * 1000;
  const FULL_EVERY = 30 * 60 * 1000;
  const AGENT_PAGES = 40;
  const RESERVE = 500;
  const SPEC_TITLE = /(^|\s)spec:\s/i;
  const SPEC_SEARCH = full => `repo:${full} is:issue state:open (has:sub-issue OR label:spec OR in:title spec) -label:wayfind:map sort:updated-desc`;
  function specsOf(search) {
    if (!search || !Array.isArray(search.nodes)) return null;
    const given = search.nodes.filter(issue => Number.isSafeInteger(issue?.number));
    const labels = issue => (issue.labels?.nodes || []).map(label => label?.name);
    const nodes = given.filter(issue => !labels(issue).includes('wayfind:map')
      && (issue.subIssuesSummary?.total > 0 || labels(issue).includes('spec') || SPEC_TITLE.test(issue.title || '')));
    return { totalCount: nodes.length + Math.max(0, (search.totalCount ?? 0) - given.length), nodes };
  }
  const MODELS = `query Models($owner: String!, $name: String!) {
  rateLimit { limit remaining resetAt }
  repository(owner: $owner, name: $name) {
    fleet: object(expression: "HEAD:docs/agents/fleet.md") { ... on Blob { text } }
    offered: object(expression: "HEAD:docs/agents/models-offered.json") { ... on Blob { text } }
  }
}`;
  const feeds = {
    specs: { label: 'Specs', every: 10 * 60 * 1000, query: SPECS, more: specNumbers,
      variables: picked => ({ specs: SPEC_SEARCH(picked.full) }),
      shape: (data, answer) => { data.specIssues = specsOf(answer.specSearch); } },
    agents: { label: 'Agents', every: 2 * 60 * 1000, run: agentsRead },
    models: { label: 'Models', every: 10 * 60 * 1000, query: MODELS },
  };
  for (const feed of Object.values(feeds)) Object.assign(feed, { state: 'loading', data: null, readAt: null, failedAt: null, timer: null, busy: false });


  function place(errors, nodes) {
    const loose = [];
    for (const error of Array.isArray(errors) ? errors : []) {
      const path = Array.isArray(error?.path) ? error.path : [];
      const at = path[0] === 'repository' && path[1] === 'issues' && path[2] === 'nodes' && Number.isSafeInteger(path[3]) ? path[3] : -1;
      const issue = at >= 0 ? nodes[at] : undefined;
      if (issue === null) continue;
      if (issue && path.length > 4) (issue.errors ||= []).push(path.slice(4));
      else loose.push(error);
    }
    return loose;
  }
  function placeSpec(errors, repository, chunk) {
    const loose = [];
    const asked = new Set(chunk.map(n => `s${n}`));
    for (const error of Array.isArray(errors) ? errors : []) {
      const path = Array.isArray(error?.path) ? error.path : [];
      const key = path[0] === 'repository' && asked.has(path[1]) ? path[1] : null;
      const detail = key ? repository[key] : undefined;
      const nodes = Array.isArray(detail?.subIssues?.nodes) ? detail.subIssues.nodes : null;
      const at = nodes && path[2] === 'subIssues' && path[3] === 'nodes' && Number.isSafeInteger(path[4]) ? path[4] : -1;
      const issue = at >= 0 ? nodes[at] : undefined;
      if (issue === null) continue;
      if (object(issue) && path.length > 5) (issue.errors ||= []).push(path.slice(5));
      else if (key && (!detail || !detail.subIssues || !detail.comments)) continue;
      else loose.push(error);
    }
    return loose;
  }
  async function agentsRead(feed, picked, mine) {
    const now = Date.now();
    const kept = feed.kept?.repo === picked.full ? feed.kept : null;
    const full = !kept || !kept.complete || feed.forceFull || now - kept.fullAt >= FULL_EVERY;
    feed.forceFull = false;
    const since = new Date(full ? now - DAY - SKEW : kept.startedAt - SKEW).toISOString();
    const issues = full ? new Map() : new Map(kept.issues);
    const unread = [];
    const fetched = new Set();
    const errors = [];
    let after = null;
    let total = null;
    let read = 0;
    let fleet;
    let complete = false;
    let stop = null;
    for (let page = 0; page < AGENT_PAGES; page += 1) {
      if (page && (paused() || (limit.remaining !== null && limit.remaining < RESERVE))) { stop = 'limit'; break; }
      let response;
      let answer;
      try {
        response = await github('POST', '/graphql', { query: AGENTS, variables: { owner: picked.owner, name: picked.name, since, after } });
        answer = await response.json().catch(() => null);
      } catch (error) {
        if (!page || error instanceof Ended || error instanceof SignedOut) throw error;
        errors.push({ message: 'a page of the read failed' });
        stop = 'failed';
        break;
      }
      if (mine !== generation) return null;
      noteLimit(answer?.data?.rateLimit, response);
      const list = answer?.data?.repository?.issues;
      if (!response.ok || !Array.isArray(list?.nodes)) {
        if (!page) throw new Error(`GitHub answered ${response.status}`);
        errors.push({ message: `GitHub answered ${response.status}` });
        stop = 'failed';
        break;
      }
      if (!page) {
        fleet = answer.data.repository.fleet;
        total = list.totalCount ?? null;
      }
      errors.push(...place(answer.errors, list.nodes));
      for (const issue of list.nodes) {
        read += 1;
        if (issue && Number.isSafeInteger(issue.number)) { issues.set(issue.number, issue); fetched.add(issue.number); }
        else unread.push(null);
      }
      if (!list.pageInfo) { complete = (list.totalCount ?? read) <= read; if (!complete) stop = 'failed'; break; }
      if (!list.pageInfo.hasNextPage) { complete = true; break; }
      if (typeof list.pageInfo.endCursor !== 'string') { stop = 'failed'; break; }
      after = list.pageInfo.endCursor;
      if (!feed.data || feed.data.issues?.reading) {
        feed.data = { issues: { totalCount: total, nodes: [...issues.values()], reading: true }, fleet };
        changed();
      }
    }
    if (!complete && !stop) stop = 'limit';
    for (const number of fetched) {
      if (issues.get(number).closedByPullRequestsReferences == null) errors.push({ message: `#${number}'s pull requests couldn't be read` });
    }
    if (!full && !stop) {
      const stale = [...issues.values()].filter(issue => !fetched.has(issue.number)
        && (issue.closedByPullRequestsReferences?.nodes || []).some(pr => pr?.state === 'OPEN')).slice(0, PULL_REFRESH);
      if (stale.length && !paused()) {
        const ok = await pullsRead(stale, picked, mine, errors);
        if (ok === null) return null;
      }
    }
    for (const [number, issue] of issues) if (Date.parse(issue.updatedAt) < now - DAY - SKEW) issues.delete(number);
    const nodes = [...issues.values()].sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
    feed.kept = { repo: picked.full, issues, startedAt: now, fullAt: full ? now : kept.fullAt, complete: complete && !errors.length };
    const count = nodes.length + unread.length;
    const short = complete ? null : { why: stop, read, total: Math.max(read + 1, total ?? 0), scope: full ? 'day' : 'since' };
    return {
      data: { issues: { totalCount: short ? count + short.total - short.read : count, nodes: [...nodes, ...unread], short }, fleet },
      errors,
    };
  }

  async function pullsRead(stale, picked, mine, errors) {
    const query = `query AgentPulls($owner: String!, $name: String!) {
  rateLimit { limit remaining resetAt }
  repository(owner: $owner, name: $name) {${stale.map(issue => `
    i${issue.number}: issue(number: ${issue.number}) { ${PULLS} }`).join('')}
  }
}`;
    try {
      const response = await github('POST', '/graphql', { query, variables: { owner: picked.owner, name: picked.name } });
      const answer = await response.json().catch(() => null);
      if (mine !== generation) return null;
      noteLimit(answer?.data?.rateLimit, response);
      const repository = answer?.data?.repository;
      if (!response.ok || !repository) {
        for (const issue of stale) issue.closedByPullRequestsReferences = null;
        errors.push({ message: `GitHub answered ${response.status}` });
        return false;
      }
      for (const issue of stale) {
        const got = repository[`i${issue.number}`];
        const placed = (answer.errors || []).filter(e => Array.isArray(e?.path) && e.path[1] === `i${issue.number}`).map(e => e.path.slice(2));
        if (!got?.closedByPullRequestsReferences) {
          issue.closedByPullRequestsReferences = null;
          errors.push({ message: `#${issue.number}'s pull requests couldn't be read` });
          continue;
        }
        issue.closedByPullRequestsReferences = got.closedByPullRequestsReferences;
        issue.errors = [...(issue.errors || []).filter(path => path[0] !== 'closedByPullRequestsReferences'), ...placed];
      }
      errors.push(...(answer.errors || []).filter(e => !(Array.isArray(e?.path) && /^i\d+$/.test(e.path[1] || ''))));
      return true;
    } catch (error) {
      if (error instanceof Ended || error instanceof SignedOut) throw error;
      if (mine !== generation) return null;
      for (const issue of stale) issue.closedByPullRequestsReferences = null;
      errors.push({ message: 'the pull request read failed' });
      return false;
    }
  }

  async function issueComments(picked, number) {
    const items = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const response = await github('GET', `/repos/${encodeURIComponent(picked.owner)}/${encodeURIComponent(picked.name)}/issues/${number}/comments?per_page=100&page=${page}`);
      const body = response.ok ? await response.json().catch(() => null) : null;
      if (!Array.isArray(body)) return { items, complete: false };
      items.push(...body);
      if (!/rel="next"/.test(response.headers.get('Link') || '')) return { items, complete: true };
    }
    return { items, complete: false };
  }
  async function moreComments(specs, picked) {
    for (const [key, detail] of Object.entries(specs || {})) {
      const list = detail?.comments;
      if (!list || !Number.isSafeInteger(detail.number) || (list.totalCount ?? 0) <= (list.nodes || []).length || paused()) continue;
      try {
        const got = await issueComments(picked, detail.number);
        if (!got.complete) continue;
        const nodes = got.items.filter(c => Number.isSafeInteger(c?.id)).map(c => ({ databaseId: c.id, body: c.body ?? '', url: c.html_url,
          createdAt: c.created_at, updatedAt: c.updated_at, author: typeof c.user?.login === 'string' ? { login: c.user.login } : null }));
        specs[key] = { ...detail, comments: { totalCount: got.items.length, nodes } };
      } catch (error) {
        if (error instanceof Ended || error instanceof SignedOut) throw error;
      }
    }
  }

  const limit = { remaining: null, limit: null, pausedUntil: null };
  let generation = 0;
  const listeners = new Set();
  const changed = () => listeners.forEach(listener => listener());
  const paused = () => limit.pausedUntil !== null && limit.pausedUntil > Date.now();

  function noteLimit(rate, response) {
    const resource = response.headers.get('x-ratelimit-resource');
    if (!rate && resource && resource !== 'graphql' && response.status !== 429 && response.status !== 403) return;
    const remaining = rate?.remaining ?? Number(response.headers.get('x-ratelimit-remaining') ?? NaN);
    const reset = rate?.resetAt ? Date.parse(rate.resetAt) : Number(response.headers.get('x-ratelimit-reset') ?? NaN) * 1000;
    if (Number.isFinite(remaining)) {
      limit.remaining = remaining;
      limit.limit = rate?.limit ?? limit.limit;
      if (remaining < LOW) limit.pausedUntil = Number.isFinite(reset) ? reset : Date.now() + PAUSE_DEFAULT;
    }
    const retry = Number(response.headers.get('retry-after') ?? NaN);
    if (response.status === 429 || (response.status === 403 && (remaining === 0 || Number.isFinite(retry)))) {
      limit.pausedUntil = Number.isFinite(retry) ? Date.now() + retry * 1000 : Number.isFinite(reset) ? reset : Date.now() + PAUSE_DEFAULT;
    }
  }

  async function read(name) {
    const feed = feeds[name];
    const picked = repo.get();
    if (!picked || feed.busy) return;
    if (paused()) {
      if (feed.state === 'loading') { feed.state = 'waiting'; changed(); }
      return;
    }
    const mine = generation;
    feed.busy = true;
    try {
      if (feed.run) {
        const done = await feed.run(feed, picked, mine);
        if (!done || mine !== generation) return;
        feed.data = done.data;
        feed.state = done.errors.length ? 'partial' : 'ok';
        feed.errors = done.errors;
        feed.readAt = Date.now();
        feed.failedAt = null;
        return;
      }
      const response = await github('POST', '/graphql', { query: feed.query, variables: { owner: picked.owner, name: picked.name, ...feed.variables?.(picked) } });
      const answer = await response.json().catch(() => null);
      if (mine !== generation) return;
      noteLimit(answer?.data?.rateLimit, response);
      if (limited(answer)) feed.why = 'limit';
      if (!response.ok || !answer?.data?.repository) throw new Error(`GitHub answered ${response.status}`);
      feed.why = null;
      const data = answer.data.repository;
      feed.shape?.(data, answer.data);
      const errors = [...(answer.errors || [])];
      const more = feed.more?.(data);
      if (more?.length) {
        const kept = feed.details?.repo === picked.full ? feed.details.specs : new Map();
        for (const [n, k] of kept) if (Date.now() - k.at > STALE_MAX) kept.delete(n);
        const fresh = new Map();
        const missed = new Set();
        let why = null;
        const queue = chunksOf(more);
        while (queue.length) {
          const chunk = queue.shift();
          if (paused()) { chunk.forEach(n => missed.add(n)); why ||= 'limit'; continue; }
          try {
            const second = await github('POST', '/graphql', { query: specTickets(chunk), variables: { owner: picked.owner, name: picked.name } });
            const extra = await second.json().catch(() => null);
            if (mine !== generation) return;
            noteLimit(extra?.data?.rateLimit, second);
            const got = second.ok && object(extra?.data?.repository) ? extra.data.repository : null;
            if (limited(extra)) { why = 'limit'; if (!paused()) limit.pausedUntil = Date.now() + PAUSE_DEFAULT; }
            const heavy = (extra?.errors || []).some(e => e?.type === 'RESOURCE_LIMITS_EXCEEDED');
            if (heavy && chunk.length > 1) { queue.unshift(...chunk.map(n => [n])); continue; }
            if (got) errors.push(...placeSpec(extra?.errors, got, chunk));
            for (const n of chunk) {
              const detail = got?.[`s${n}`];
              if (whole(detail)) fresh.set(n, detail);
              else if (detail && !kept.has(n)) { fresh.set(n, detail); missed.add(n); } else missed.add(n);
            }
            if (!got) why ||= 'failed';
          } catch (error) {
            if (error instanceof Ended || error instanceof SignedOut) throw error;
            if (mine !== generation) return;
            chunk.forEach(n => missed.add(n));
            why ||= 'failed';
          }
        }
        if (mine !== generation) return;
        const specs = {};
        const stale = {};
        for (const { n } of more) {
          if (fresh.has(n) && !missed.has(n)) { specs[`s${n}`] = fresh.get(n); kept.set(n, { detail: fresh.get(n), at: Date.now() }); } else if (kept.has(n)) {
            specs[`s${n}`] = kept.get(n).detail;
            stale[`s${n}`] = kept.get(n).at;
          } else if (fresh.has(n)) specs[`s${n}`] = fresh.get(n);
        }
        feed.details = { repo: picked.full, specs: kept };
        data.specs = specs;
        data.specsStale = stale;
        data.specsMissed = [...missed];
        data.specsWhy = missed.size ? why || 'partial' : null;
        if (missed.size) errors.push({ message: why === 'limit' ? 'GitHub\'s hourly limit ran out before every spec\'s tickets were read' : 'part of the spec tickets read failed' });
        if (mine !== generation) return;
        await moreComments(specs, picked);
        if (mine !== generation) return;
      }
      feed.data = data;
      feed.state = errors.length ? 'partial' : 'ok';
      feed.errors = errors;
      feed.readAt = Date.now();
      feed.failedAt = null;
    } catch (error) {
      if (error instanceof Ended) return;
      if (error instanceof SignedOut) {
        OW.onSignedOut?.();
        return;
      }
      if (mine !== generation) return;
      feed.failedAt = Date.now();
      feed.state = feed.data ? 'stale' : 'unknown';
    } finally {
      if (mine === generation) {
        feed.busy = false;
        changed();
      }
    }
  }

  function schedule(name) {
    const feed = feeds[name];
    clearTimeout(feed.timer);
    feed.timer = setTimeout(async () => {
      if (!document.hidden) await read(name);
      schedule(name);
    }, feed.every);
  }
  function start() {
    for (const name of Object.keys(feeds)) {
      read(name);
      schedule(name);
    }
  }
  function stop() {
    generation += 1;
    for (const feed of Object.values(feeds)) {
      clearTimeout(feed.timer);
      Object.assign(feed, { state: 'loading', data: null, readAt: null, failedAt: null, busy: false, kept: null, details: null, why: null });
    }
  }
  function refreshAll() {
    if (paused()) return;
    feeds.agents.forceFull = true;
    for (const name of Object.keys(feeds)) {
      read(name);
      schedule(name);
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !repo.get() || !auth.signedIn()) return;
    for (const [name, feed] of Object.entries(feeds)) {
      if (!feed.readAt || Date.now() - feed.readAt >= feed.every) read(name);
    }
  });

  let resolving = null;
  function resolveAccount() {
    const kept = auth.get();
    if (!kept?.token || positive(kept.account) || v2.get() === 'off') return Promise.resolve();
    if (resolving?.session !== kept.session) {
      const session = kept.session;
      const run = github('GET', '/user').then(response => (response.ok ? response.json() : null)).then(user => {
        const now = auth.get();
        if (!positive(user?.id) || now?.session !== session || positive(now.account)) return;
        store.set(AUTH_KEY, { ...now, account: user.id });
        changed();
      }).catch(() => {}).finally(() => { if (resolving?.run === run) resolving = null; });
      resolving = { session, run };
    }
    return resolving.run;
  }

  function pinOk(pin, write) {
    return object(pin) && typeof pin.session === 'string' && positive(pin.account) && OWNER_NAME.test(pin.owner) && REPO_NAME.test(pin.name)
      && pin.full === `${pin.owner}/${pin.name}` && (!write || (positive(pin.number) && pin.number <= 9_999_999_999));
  }
  function held(pin, write) {
    const kept = auth.get();
    const picked = repo.get();
    return Boolean(kept?.token) && kept.session === pin.session && kept.account === pin.account && picked?.owner === pin.owner
      && picked?.name === pin.name && picked?.full === pin.full && (!write || v2.get() === 'on');
  }
  async function pinned(pin, method, path, body, write) {
    if (!pinOk(pin, write)) throw new Refused('an unreadable operation context');
    const repoPath = `/repos/${pin.owner}/${pin.name}`;
    const url = `${API}${repoPath}${path}`;
    let parsed;
    try { parsed = new URL(url); } catch { throw new Refused(`the app never sends ${method} ${url}`); }
    if (parsed.href !== url || parsed.origin !== API || (path !== '' && !parsed.pathname.startsWith(`${repoPath}/`))) {
      throw new Refused(`the app never sends ${method} ${url}`);
    }
    if (!held(pin, write)) throw new Ended();
    const kept = auth.get();
    if (kept.expiresAt && kept.expiresAt < Date.now() + 60_000) {
      const renewed = await refresh(pin.session);
      if (!renewed) {
        if (auth.session() === pin.session) auth.signOut();
        throw new SignedOut();
      }
      if (!held(pin, write)) throw new Ended();
    }
    return ask(method, url, body, { Authorization: `Bearer ${auth.get().token}`, Accept: 'application/vnd.github+json' },
      write ? WRITE : undefined, 'manual');
  }
  let claimed = false;
  function claim() {
    if (claimed || !scriptOf || !recordsScript || scriptOf.call(document) !== recordsScript) return null;
    claimed = true;
    return Object.freeze({
      read: (pin, path) => pinned(pin, 'GET', path),
      comment: (pin, body) => pinned(pin, 'POST', `/issues/${pin.number}/comments`, { body }, true),
    });
  }

  OW.data = Object.freeze({
    auth, repo, v2, trial, feeds, limit, paused, finishSignIn, repositories, start, stop, refreshAll, SignedOut, Ended, Refused, SignInError, noteLimit, claim,
    github: (method, path, body) => github(method, path, body),
    onChange: listener => listeners.add(listener),
  });
  if (auth.signedIn()) resolveAccount();
})();
