'use strict';
(() => {
  const { h, icon, time } = OW.ui;
  const logo = () => h('img', { src: '/app/mark.svg', alt: '', width: 28, height: 28 });
  const wiz = () => h('p', {}, h('img', { src: '/app/wiz-reviewer.svg', alt: '', width: 96, height: 105 }));
  const data = OW.data;
  const root = document.getElementById('app');
  const ROUTES = () => OW.pages.map(page => page.id);
  let built = null;
  const INSTALL = 'https://github.com/apps/openwiz-viewer/installations/new';
  const v2 = Boolean(OW.records?.enabled?.());
  const queue = OW.pages.findIndex(page => page.v2);
  if (queue >= 0) {
    const [page] = OW.pages.splice(queue, 1);
    if (v2) OW.pages.unshift(page);
  }
  const home = () => `#/${OW.pages[0].id}`;

  const route = () => {
    const [id, arg] = location.hash.replace(/^#\/?/, '').split('/');
    return (id === 'specs' || id === 'canvas') && /^[1-9]\d*$/.test(arg || '') ? { id, arg } : { id: arg === undefined ? id : '', arg: null };
  };
  const current = () => {
    const { id } = route();
    return OW.pages.find(page => page.id === id) || OW.pages[0];
  };

  function screen(...children) {
    built = null;
    OW.palette.close();
    const view = h('div', { class: 'center' }, h('div', { class: 'panel' }, h('div', { class: 'brand' }, logo(), h('span', {}, 'OpenWiz')), ...children));
    root.replaceChildren(view);
    document.title = 'OpenWiz';
    return view;
  }

  function waitScreen(text) {
    if (!window.WizLoader) return screen(h('h1', {}, text));
    built = null;
    OW.palette.close();
    let box = root.querySelector(':scope > .wiz-loader');
    if (!box) root.replaceChildren(box = window.WizLoader.markup());
    for (const line of box.querySelectorAll('.wiz-loader-line, .wl-sr')) line.textContent = text;
    window.WizLoader.mount(box);
    document.title = 'OpenWiz';
  }

  const githubMark = () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'gh-mark');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('fill', 'currentColor');
    path.setAttribute('d', 'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z');
    svg.append(path);
    return svg;
  };

  function signedOut(note) {
    data.stop();
    const go = h('a', {
      class: 'btn primary signin-btn',
      href: '/api/sign-in/start',
      onclick: () => go.classList.add('is-busy'),
    }, githubMark(), 'Sign in with GitHub');
    screen(
      h('h1', {}, 'See your idea being built'),
      h('p', {}, 'Watch your AI helpers at work: what needs your answer, the plan, and each helper\'s progress. Sign in with GitHub (the free website where your project is kept) to pick your project.'),
      note ? h('div', { class: 'notices' }, h('div', { class: 'notice bad', role: 'alert' }, icon('warn'), h('span', {}, note))) : null,
      h('div', { class: 'signin-actions' }, go, h('a', { class: 'signin-back', href: '/' }, 'Back to openwiz.dev')),
      h('p', { class: 'small' }, v2
        ? 'On the repositories you choose, it posts only the comments you see and confirm. Your sign-in stays in this browser; the app talks only to GitHub.'
        : 'Read-only, on the repositories you choose. Your sign-in stays in this browser; the app talks only to GitHub.'),
    );
  }

  const reading = text => OW.ui.loading(text) || h('p', {}, text);
  const signOutButton = () => h('button', { class: 'btn', type: 'button', onclick: () => { data.auth.signOut(); signedOut(); } }, 'Sign out');

  const OAUTH_ERRORS = {
    access_denied: 'GitHub sign-in was cancelled or denied. Try signing in again when you\'re ready.',
    application_suspended: 'OpenWiz Viewer is temporarily unavailable on GitHub (application_suspended). Please try again later.',
    redirect_uri_mismatch: 'GitHub refused the sign-in callback URL (redirect_uri_mismatch). This is a site configuration issue on openwiz.dev, not your account.',
    incorrect_client_credentials: 'GitHub refused the app credentials (incorrect_client_credentials). This is a site configuration issue on openwiz.dev, not your account.',
  };
  const GITHUB_REFUSALS = {
    bad_verification_code: 'GitHub rejected the sign-in code because it expired or was already used (bad_verification_code). Try signing in again.',
    redirect_uri_mismatch: 'GitHub refused the sign-in callback URL (redirect_uri_mismatch). This is a site configuration issue on openwiz.dev, not your account.',
    incorrect_client_credentials: 'GitHub refused the app credentials (incorrect_client_credentials). This is a site configuration issue on openwiz.dev, not your account.',
    invalid_grant: 'GitHub rejected the sign-in verification (invalid_grant). Try signing in again.',
    application_suspended: 'OpenWiz Viewer is temporarily unavailable on GitHub (application_suspended). Please try again later.',
    access_denied: 'GitHub denied sign-in access (access_denied). Try signing in again.',
    unverified_user_email: 'GitHub requires a verified email address on your account (unverified_user_email). Verify your email on GitHub and try again.',
  };
  const HELPER_ERRORS = {
    bad_state: 'Your sign-in session expired or couldn\'t be verified (bad_state). This happens if login took too long, cookies are blocked, or you switched browsers. Try signing in again.',
    storage_blocked: 'Your browser blocked local storage for openwiz.dev, so sign-in couldn\'t be saved (storage_blocked). Allow site storage for openwiz.dev and try again.',
    not_configured: 'Sign-in isn\'t configured on this site right now (not_configured). Please try again later.',
    bad_origin: 'Sign-in only works from https://openwiz.dev (bad_origin). Open openwiz.dev/app directly and try again.',
    network_error: 'Couldn\'t reach openwiz.dev to finish sign-in (network_error). Check your connection and try again.',
  };
  function oauthErrorMessage(code) {
    return Object.hasOwn(OAUTH_ERRORS, code) ? OAUTH_ERRORS[code] : 'GitHub returned a sign-in error. Try signing in again.';
  }
  function signInErrorMessage(error) {
    if (error instanceof data.SignInError) {
      if (error.code === 'github_refused') {
        return error.reason && Object.hasOwn(GITHUB_REFUSALS, error.reason)
          ? GITHUB_REFUSALS[error.reason]
          : 'GitHub refused to complete sign-in (github_refused). Try again in a moment.';
      }
      if (Object.hasOwn(HELPER_ERRORS, error.code)) return HELPER_ERRORS[error.code];
    }
    return 'Sign-in didn\'t finish. Try again.';
  }

  function pendingApproval() {
    data.stop();
    screen(
      h('h1', {}, 'Waiting for organization approval'),
      wiz(),
      h('div', { class: 'notices' }, h('div', { class: 'notice slow', role: 'status' }, icon('clock'),
        h('span', {}, h('b', {}, 'Install request sent. '), 'An organization owner needs to approve OpenWiz Viewer on GitHub before its repositories appear here.'))),
      h('p', {}, 'Ask an organization owner to approve the request, then check again. You can also install OpenWiz Viewer on a personal account or another organization you own.'),
      h('p', { class: 'actions' },
        h('button', { class: 'btn primary', type: 'button', onclick: picker }, icon('refresh'), 'Check again'),
        h('a', { class: 'btn', href: INSTALL, rel: 'noreferrer' }, 'Choose another account'),
        signOutButton()),
    );
  }

  async function picker() {
    data.stop();
    const session = data.auth.session();
    const view = screen(h('h1', {}, 'Pick a repository'), reading('Reading your repositories from GitHub…'), h('p', { class: 'small' }, signOutButton()));
    let found;
    try {
      found = await data.repositories();
    } catch (error) {
      if (!view.isConnected) return;
      const now = data.auth.session();
      if (now === null && (error instanceof data.SignedOut || error instanceof data.Ended)) return OW.onSignedOut();
      if (now !== session || error instanceof data.Ended) return;
      return screen(h('h1', {}, 'Pick a repository'),
        h('div', { class: 'notices' }, h('div', { class: 'notice bad', role: 'alert' }, icon('warn'),
          h('span', {}, h('b', {}, 'Couldn\'t read your repositories. '), 'GitHub didn\'t answer, so the list is unknown, not empty.'))),
        h('p', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: picker }, icon('refresh'), 'Try again'), ' ', signOutButton()));
    }
    if (data.auth.session() !== session) return;
    const repos = found.repos;
    if (found.complete && found.installations === 0) {
      return screen(
        h('h1', {}, 'Pick a repository'),
        wiz(),
        h('p', {}, 'One more step: let OpenWiz Viewer read your repositories.'),
        h('a', { class: 'btn primary', href: INSTALL, rel: 'noreferrer' }, 'Install OpenWiz Viewer'),
        h('p', { class: 'small' }, 'On GitHub, pick the repositories it may read. GitHub brings you back here.'),
        h('p', { class: 'small' }, signOutButton()),
      );
    }
    const list = h('ul', { class: 'repos' }, repos.map(r => h('li', {},
      h('button', { type: 'button', onclick: () => { data.repo.pick(r.full); location.hash = home(); draw(); } }, r.full),
      h('span', { class: 'tag' }, r.private ? 'Private' : 'Public'))));
    screen(
      h('h1', {}, 'Pick a repository'),
      found.complete ? null : h('div', { class: 'notices' }, h('div', { class: 'notice bad', role: 'alert' }, icon('warn'),
        h('span', {}, h('b', {}, 'Only part of your repositories could be read, '), 'so some may be missing. '),
        h('button', { class: 'btn', type: 'button', onclick: picker }, 'Try again'))),
      !repos.length && found.complete ? wiz() : null,
      h('p', {}, repos.length ? 'The app opens straight to it on this device next time.' : found.complete ? 'The app can\'t see any repository yet.' : 'None could be read.'),
      repos.length ? list : null,
      h('p', { class: 'small' }, 'Missing one? ', h('a', { href: 'https://github.com/settings/installations', rel: 'noreferrer' }, 'Choose repositories on GitHub'), ', then come back.'),
      h('p', { class: 'small' }, signOutButton()),
    );
  }

  function navLinks(kind) {
    return OW.pages.map((page, i) => {
      const badge = h('span', { class: 'badge', hidden: true });
      const link = h('a', { href: `#/${page.id}` }, icon(page.icon), h('span', {}, page.title), badge,
        kind === 'main' ? h('span', { class: 'key', 'aria-hidden': 'true', title: `Press ${i + 1}` }, String(i + 1)) : null);
      return { page, link, badge };
    });
  }

  let listing = null;
  function readRepositories() {
    const session = data.auth.session();
    if (listing?.session !== session) {
      const mine = { session, run: data.repositories() };
      listing = mine;
      mine.run.then(() => {}, () => {}).finally(() => { if (listing === mine) listing = null; });
    }
    return listing.run;
  }
  function switchTo(full) {
    if (full === data.repo.get()?.full) return;
    data.stop();
    data.repo.pick(full);
    if (route().arg) history.replaceState(null, '', `#/${route().id}`);
    const side = document.activeElement?.closest?.('.side, .top')?.classList.contains('top') ? '.top' : '.side';
    built = null;
    buildShell();
    data.start();
    update();
    root.querySelector(`${side} button.repo`)?.focus();
  }
  function repoSwitch(picked) {
    const list = h('div', { class: 'repo-list', hidden: true, id: `repos-${Math.random().toString(36).slice(2)}` });
    const close = () => { list.hidden = true; list.replaceChildren(); button.setAttribute('aria-expanded', 'false'); };
    const fill = async () => {
      const session = data.auth.session();
      list.replaceChildren(reading('Reading your repositories…'));
      let found;
      try {
        found = await readRepositories();
      } catch (error) {
        if (!list.isConnected) return;
        const now = data.auth.session();
        if (now === null && (error instanceof data.SignedOut || error instanceof data.Ended)) return OW.onSignedOut();
        if (now !== session || error instanceof data.Ended) return;
        return list.replaceChildren(h('p', { class: 'bad' }, 'Couldn\'t read your repositories, so the list is unknown, not empty.'),
          h('button', { class: 'btn', type: 'button', onclick: fill }, icon('refresh'), 'Try again'));
      }
      if (data.auth.session() !== session || list.hidden) return;
      list.replaceChildren(...[
        found.complete ? null : h('p', { class: 'bad' }, 'Only part of your repositories could be read, so some may be missing.'),
        h('ul', { class: 'repos' }, found.repos.map(r => h('li', {},
          h('button', { type: 'button', 'aria-current': r.full === picked.full ? 'true' : null, onclick: () => {
            close();
            if (r.full === picked.full) button.focus();
            else switchTo(r.full);
          } }, r.full),
          h('span', { class: 'tag' }, r.private ? 'Private' : 'Public')))),
        h('p', {}, h('a', { href: 'https://github.com/settings/installations', target: '_blank', rel: 'noreferrer' }, 'Choose repositories on GitHub'))].filter(Boolean));
      list.querySelector('button[aria-current]')?.focus();
    };
    const button = h('button', { class: 'repo', type: 'button', 'aria-expanded': 'false', 'aria-controls': list.id,
      'aria-label': `Repository ${picked.full}. Change repository`,
      onclick: () => {
        if (!list.hidden) return close();
        list.hidden = false;
        button.setAttribute('aria-expanded', 'true');
        fill();
      } },
    icon('repo'), h('span', { class: 'name' }, picked.full), icon('chevron'));
    const wrap = h('div', { class: 'repo-switch', onkeydown: event => { if (event.key === 'Escape' && !list.hidden) { event.stopPropagation(); close(); button.focus(); } } }, button, list);
    wrap.addEventListener('focusout', event => { if (!wrap.contains(event.relatedTarget) && event.relatedTarget) close(); });
    return wrap;
  }

  function buildShell() {
    const picked = data.repo.get();
    const repoButton = () => repoSwitch(picked);
    const side = navLinks('main');
    const tabs = navLinks('tabs');
    const reads = h('div', { class: 'reads', 'aria-live': 'polite' });
    const refreshButton = () => h('button', { class: 'btn', type: 'button', onclick: () => data.refreshAll() }, icon('refresh'), 'Refresh now');
    const signOutButton = () => h('button', { class: 'btn', type: 'button', onclick: () => { data.auth.signOut(); signedOut(); } }, 'Sign out');
    const refresh = [refreshButton(), refreshButton()];
    const title = h('h1', { tabindex: '-1' });
    const read = h('p', { class: 'read' });
    const phoneReads = h('p', { class: 'phone-reads' });
    const notices = h('div', { class: 'notices', role: 'status' });
    const body = h('section', { class: 'page-body' });
    root.replaceChildren(
      h('a', { class: 'skip', href: '#content', onclick: event => { event.preventDefault(); title.focus(); } }, 'Skip to the page'),
      h('div', { class: 'shell' },
        h('aside', { class: 'side' },
          h('a', { class: 'brand', href: home() }, logo(), h('span', {}, 'OpenWiz')),
          repoButton(),
          h('nav', { class: 'main', 'aria-label': 'Pages' }, side.map(item => item.link)),
          h('div', { class: 'foot' }, reads, h('div', { class: 'actions' }, refresh[0], signOutButton()))),
        h('header', { class: 'top' }, h('a', { class: 'brand', href: home() }, logo(), h('span', {}, 'OpenWiz')), repoButton()),
        h('main', { id: 'content' }, h('div', { class: 'page-head' }, title, read), phoneReads, notices, body,
          h('div', { class: 'phone-actions' }, refresh[1], signOutButton())),
        h('nav', { class: 'tabs', 'aria-label': 'Pages' }, tabs.map(item => item.link))));
    built = { side, tabs, reads, refresh, title, read, phoneReads, notices, body, page: null };
  }

  function readLine(feed) {
    if (feed.state === 'loading') return [h('span', {}, `${feed.label}: reading…`)];
    if (feed.state === 'waiting') return [h('span', { class: 'bad' }, `${feed.label}: waits for GitHub's limit${data.limit.pausedUntil ? ` (until ${time(data.limit.pausedUntil)})` : ''}`)];
    if (feed.state === 'unknown') return [h('span', { class: 'bad' }, `${feed.label}: unknown (couldn't read at ${time(feed.failedAt)})`)];
    return [h('span', {}, `${feed.label} read `), h('b', {}, time(feed.readAt)), feed.state === 'stale' ? h('span', { class: 'bad' }, ' · last read failed') : null];
  }

  function notice(kind, iconName, strong, text) {
    return h('div', { class: `notice ${kind}` }, icon(iconName), h('span', {}, h('b', {}, strong), ' ', text));
  }

  function update() {
    if (!built) return;
    const page = current();
    const feeds = data.feeds;
    const limit = data.limit;
    for (const { page: p, link, badge } of [...built.side, ...built.tabs]) {
      if (p.id === page.id) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
      const count = p.badge?.(feeds);
      badge.hidden = !count;
      badge.textContent = count ? String(count) : '';
    }
    built.reads.replaceChildren(...Object.values(feeds).flatMap(feed => [h('div', {}, ...readLine(feed))]),
      h('div', {}, limit.remaining === null ? 'GitHub limit: not read yet' : `GitHub limit: ${limit.remaining.toLocaleString()} left`));
    for (const button of built.refresh) button.disabled = data.paused();
    const mine = page.feeds.map(name => feeds[name]);
    const latest = mine.filter(feed => feed.readAt).map(feed => feed.readAt);
    built.read.textContent = latest.length ? `Read ${time(Math.min(...latest))}` : '';
    built.phoneReads.replaceChildren(...mine.flatMap((feed, i) => [i ? ' · ' : '', ...readLine(feed)]).filter(part => part !== null && part !== ''));
    const notes = [];
    if (data.paused()) {
      notes.push(notice('slow', 'pause', 'GitHub\'s hourly read limit for your account is nearly used up', `(${limit.remaining ?? 0} left; your agents on the same GitHub login share it). Reads are paused until ${time(limit.pausedUntil)}, then resume on their own. Until then the app shows its last read, never a guess.`));
    }
    for (const feed of mine) {
      if (feed.state === 'unknown') notes.push(notice('bad', 'warn', `Couldn't read ${feed.label} from GitHub`, `at ${time(feed.failedAt)}. It shows as unknown, not as empty, until a read works.`));
      if (feed.state === 'stale') notes.push(notice('bad', 'warn', `Couldn't read ${feed.label} at ${time(feed.failedAt)}.`, `Showing the read from ${time(feed.readAt)}.`));
      if (feed.state === 'partial') notes.push(notice('bad', 'warn', 'Part of this read failed', `(${feed.label}, ${time(feed.readAt)}). What's missing shows as unknown.`));
    }
    built.notices.replaceChildren(...notes);
    if (mine.every(feed => feed.state === 'unknown')) {
      built.body.replaceChildren(OW.ui.unknown(`${page.title} couldn't be read from GitHub. The app tries again on its own, or press Refresh now.`));
    } else if (mine.some(feed => feed.state === 'loading') && !mine.some(feed => feed.data)) {
      OW.ui.fill(built.body, OW.ui.placeholder('Reading GitHub…'));
    } else {
      page.render(built.body, feeds, route().arg);
    }
    if (built.page !== page.id) {
      built.title.textContent = page.title;
      document.title = `${page.title} · OpenWiz`;
      if (built.page !== null) built.title.focus();
      built.page = page.id;
    }
  }

  function draw() {
    if (!data.auth.signedIn()) return signedOut();
    if (!data.repo.get()) return picker();
    if (!ROUTES().includes(route().id)) history.replaceState(null, '', `#/${OW.pages[0].id}`);
    if (!built) {
      buildShell();
      data.start();
    }
    update();
  }

  data.onChange(update);
  OW.onSignedOut = () => signedOut('Your sign-in ended. Sign in again.');
  window.addEventListener('hashchange', () => (built ? update() : null));
  document.addEventListener('keydown', event => {
    if (!built) return;
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      return OW.palette.toggle();
    }
    if (OW.palette.shown() || event.altKey || event.ctrlKey || event.metaKey || /input|textarea|select/i.test(event.target.tagName)) return;
    if (event.key === '?') {
      event.preventDefault();
      return OW.palette.shortcuts();
    }
    const page = OW.pages[Number(event.key) - 1];
    if (page) location.hash = `#/${page.id}`;
  });

  async function boot() {
    const params = new URLSearchParams(location.search);
    const code = params.get('code');
    const state = params.get('state');
    const oauthError = params.get('error');
    const setupAction = params.get('setup_action');
    if (location.search) history.replaceState(null, '', `${location.pathname}${location.hash}`);
    if (code && state) {
      waitScreen('Signing in…');
      try {
        await data.finishSignIn(code, state);
      } catch (error) {
        return signedOut(signInErrorMessage(error));
      }
    } else if (oauthError) {
      return signedOut(oauthErrorMessage(oauthError));
    }
    if (setupAction === 'request') {
      if (!data.auth.signedIn()) {
        return signedOut('Your request to install OpenWiz Viewer was sent to an organization owner for approval. Once it is approved, sign in with GitHub to pick your repository.');
      }
      return pendingApproval();
    }
    draw();
  }
  boot();
})();
