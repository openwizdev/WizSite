# Maintaining WizSite

How the site is built, checked and deployed. The [README](../README.md) is the short version.

## Build and check

Use Node.js 24, Python 3.11+ and Git. Install the pinned dependencies with `npm ci` first. The build copies GSAP from the locked `gsap` package, so `npm run build` needs `npm ci` (dev dependencies included) first; the lockfile's integrity hash is its pin.

```sh
npm ci
npm run build
npm run check
npm test
```

`npm run build` copies the public runtime files (pages, fingerprinted styles and scripts, fonts, approved artwork, the two-minute launch video, the sample spec video, vendor licences and the logo files) into `dist/`. The checks require that build first. `npm run check` checks JavaScript syntax, exact build contents, local links and fragments, HTML/CSS resources, font signatures and OFL licences, landing copy, the Changelog (its name, reviewed content and release data), and private markers. `npm test` exercises those gates with synthetic broken links, missing resources and private markers.

To preview locally:

```sh
python3 -m http.server 8800 --bind 127.0.0.1 --directory dist
```

## Search and crawler files

The page registry in `scripts/registry.mjs` supplies page metadata, breadcrumbs, the sitemap, `llms.txt` and `llms-full.txt`. Page generators register their entries using the [discovery contract](../contracts/discovery.v1.md). Each section sitemap lists its pages with their modification dates, and the sitemap index records the newest date in each section. The build takes the FAQ markup from `faq.html` and the crawler summaries from the overview page and FAQ. It also copies `SKILL.md` (a short Agent Skill that hands off to WizSkills' install skill) into `dist/`. It checks the metadata and crawler files before finishing. The sign-in page is marked `noindex`.

Cloudflare Pages serves the root `404.html` for unmatched paths. With the local Python preview, open `/404.html` directly to see that page.

On every push to `main`, [`.github/workflows/indexnow.yml`](../.github/workflows/indexnow.yml) builds the site, polls `https://openwiz.dev/deploy-commit.txt` (the commit SHA marker written by `build.mjs`) for at most 15 minutes until Cloudflare Pages serves that commit, and runs `node scripts/indexnow.mjs` with read-only permissions and no secrets. Cloudflare's Crawler Hints, an owner's dashboard switch, sends the same IndexNow signal and may be on too.

## Cloudflare Pages

Cloudflare Pages deploys from **main**. Configure the repository root as the build root, `npm run build` as the build command, and `dist` as the output directory. Both `/changelog` and `/changelog/` must resolve to `changelog/index.html`.

Changes merge after green CI and one review from the other model family. No per-change maintainer approval is required. This repository contains no deployment credentials or separate deploy workflow; the Pages project owns the Git integration.

## Security and cache headers

`_headers` sets site-wide security headers under `/*` (HSTS, a strict Content-Security-Policy with no `'unsafe-inline'` or `'unsafe-eval'`, `X-Frame-Options: DENY`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin`). Under `/app/*`, `! Content-Security-Policy` and `! Referrer-Policy` detach the site-wide values before setting the stricter app policy so Cloudflare Pages does not comma-join both headers. The two pages that host Ask a Wiz, `/` and `/faq/*`, detach the site-wide CSP the same way and set it again with only `https://challenges.cloudflare.com` added to `script-src` and `frame-src`, for Turnstile; the check refuses that origin anywhere else, `/app/*` included.

For caching, `/*` defaults to `Cache-Control: public, max-age=0, must-revalidate` (keeping HTML and any unhashed `.css`/`.js` revalidated on every visit so a deploy never serves stale HTML pointing at removed hashed files). More-specific rules detach with `! Cache-Control` before setting a single value: fingerprinted and version-pinned styles/scripts (`/*.:hash.css`, `/*.:hash.js`) use `public, max-age=31536000, immutable`; fingerprinted fonts (`/fonts/*.woff2`, named `name.<hash>.woff2` by the build) use `public, max-age=31536000, immutable`; and unhashed images, icons, art, video, and captions (`/art/*`, `/brand/*`, `/drivers/logos/*`, root favicons, `/app/*.svg|png|ico`, `/*.mp4`, `/*.vtt`) use `public, max-age=604800, stale-while-revalidate=2592000`. These rules take effect when the zone's Browser Cache TTL is set to respect existing headers.

The site-wide policy allows exactly two outside origins besides GitHub's API, both for Cloudflare Web Analytics: `script-src` allows `https://static.cloudflareinsights.com`, where the beacon script Cloudflare injects into every HTML page is served from, and `connect-src` allows `https://cloudflareinsights.com`, where the beacon reports (`/cdn-cgi/rum`). The `/app/*` policy does not allow them, because analytics is meant to exclude the app.

`npm run check` also validates `.well-known/security.txt` and fails when its `Expires` timestamp is within 60 days so renewal is enforced.

To verify the effective merged headers locally after `npm run build`:

```sh
npx wrangler pages dev dist --port 8788
curl -sI http://127.0.0.1:8788/
curl -sI http://127.0.0.1:8788/app/
curl -sI http://127.0.0.1:8788/.well-known/security.txt
curl -sI http://127.0.0.1:8788/robots.txt
```

## The current release

`openwiz` in `release.json` is the OpenWiz version the site calls current, and `wizskills` is the WizSkills version in that release's `wizskills.lock`. Pages, `faq.html`, `drivers/drivers.json`, `SKILL.md` and the answers write them as `{{openwiz}}` and `{{wizskills}}`; the build fills every slot in and stops on an unknown one. `scripts/check.py` takes its expected words from the same file and refuses a current version written by hand.

When a new OpenWiz release is published:

1. Read its notes, install guide and `wizskills.lock`, and confirm that each sentence with a slot still holds.
2. Set `openwiz` in `release.json`, and `wizskills` if the lock moved.
3. Add `changelog/releases/<version>.json` (next section). Until its entry is the newest one shown, `npm run check` fails and names the missing file.
4. Run `node scripts/drivers-verify.mjs`, then the checks above.

The answers' source links stay at the tag they were read at, beside their `checked` date. Move both only after reading the sources again.

## The Changelog's releases

`/changelog` lists one short entry per public release, newest first by semver. Each entry is one data file, `changelog/releases/<public name>.json`, which `build.mjs` reads (through `scripts/changelog.mjs`) and writes into the page; nothing is read from the network.

```json
{
  "name": "0.01",
  "semver": "0.1.0",
  "date": "2026-11-21",
  "headline": "Run builders where you choose.",
  "bullets": ["Three drivers: your own computer (Claude Code or Codex), boat.dev and CloudRoom.", "..."],
  "notes": "https://github.com/openwizdev/OpenWiz/releases/tag/v0.1.0"
}
```

- **One entry:** the public name as its heading with the date and semver small beside it ("0.01 · Nov 21, 2026 (0.1.0)"), a one-line headline of what it lets you do, a short list of plain bullets, and one link to the full notes on GitHub.
- **A human-readable number of bullets:** aim for 2 to 5. The check refuses none, more than 6, a bullet over 120 characters, a headline over 80, a notes link that isn't that release's page on GitHub (`.../releases/tag/v<semver>`), a public name that doesn't name its file, or a semver before 0.1.0.
- **Who writes it:** an agent drafts each entry from the release's merged pull requests; Jake approves the words before it publishes.
- **The switch:** the entries sit behind the landing install box's switch (`data-install` in `index.html`). It reads `live` since OpenWiz 0.1.0 published, so the page shows enabled entries followed by a link to the earlier pre-releases on GitHub. In `release.json`, a changelog entry set to `off` stays hidden even when the install box is live. Set the install switch to `coming-soon` to show only the pre-releases link.

The generator's tests (`scripts/test_changelog.py`, run by `npm test`) use the synthetic data in `scripts/changelog-fixtures/`. To see the section either switch state produces, run `node scripts/changelog.mjs --switch live` (or `--switch coming-soon`).

The repository map and the *What exists today* text that used to open the page are in [docs/repos.md](repos.md), with the map as `docs/repo-map.svg`.

## The Drivers page

`/drivers` answers three questions: which hosts and harnesses OpenWiz runs, which passed their live check, and how to start one. Its hero names the three hosts that shipped, each after passing the five-check test on its real host, and gives the one install line with what 0.01 runs where. Under it, one directory lists every host and harness with one state each. Then come boat.dev's five checks, the rule for hosts that need an API key, and **Write your own driver**.

The directory has one source, `drivers/drivers.json`. `build.mjs` renders it through `scripts/drivers.mjs` at the page's `<template data-slot="drivers-directory"></template>` slot, and reads nothing from the network. Each entry is a host or a harness, with one state and the proof that state needs:

| State | Badge | What the entry must link |
| --- | --- | --- |
| `shipped` | Shipped in 0.01 | Its driver's folder at the release tag; a host also its live kit run |
| `live` | Live-checked | Its live-check receipt and its folder on OpenWiz main |
| `merged` | Merged | Its merged pull request and its folder on OpenWiz main |
| `review` | In review | Its open pull request |
| `planned`, `held`, `parked` | Planned, Held, Parked | Its ticket; a held or parked entry also gives its reason |

`read` records the day and the OpenWiz and WizMarket commits the states were read at, and the page shows that day. Folders on main are linked at that OpenWiz commit, so a link still works after a driver moves. `scripts/check.py` refuses a state without its proof, a link outside the public OpenWiz repository, a logo the owner's terms keep off the page ([drivers-logos.md](drivers-logos.md)), and a row that says more than its data. The shipped and live-checked entries are also pinned in `check.py` (`DRIVER_SHIPPED`, `DRIVER_LIVE`), so a new release claim changes both files.

To refresh the states, edit the data, then run `node scripts/drivers-verify.mjs` with a signed-in `gh`. It reads every pull request, ticket and linked folder from GitHub, and prints each row that no longer matches. CI makes no network calls, so it never runs there.

With `site.js`, the directory filters by kind, by state and by name. Without it, every row and every count still shows, and the controls stay disabled.

## The landing's "Bring any agent" section

The landing's `section.agent-row` is generated at build time from two pinned snapshots, with no network calls during `npm run build`: `landing/reach.json` (agents and hosts on OpenWiz `main`, plus open OpenWiz pull requests adding new harness rows or drivers) and `market/registry.json` (the live WizMarket listing count).

To refresh `landing/reach.json` from a local `openwizdev/OpenWiz` checkout on `main` and OpenWiz's open pull requests:

```sh
gh pr list -R openwizdev/OpenWiz --state open --limit 300 --json number,title,url,headRefName,files > /tmp/openwiz-prs.json
node scripts/landing-sync.mjs /path/to/OpenWiz /tmp/openwiz-prs.json
```

Only adapters with a `driver` file on `main` count as **Today** hosts (README-only placeholders such as Sprites or Codespaces stay under **Coming** until their driver merges). Any harness or driver already on `main` is never listed as **Coming**. Display names and `/drivers/logos/*.svg` mappings live in `scripts/reach.mjs`.

## Site assets

WizSite owns `tokens.css`. Every site page uses it with `site.css`; the Changelog and Market keep their own styles in `changelog/changelog.css` and `market/market.css`, so the landing never loads them and no page uses inline `<style>` blocks. The landing also loads `site.js`, which loads the GSAP 3.15.1 core only after the page's `load` event (the build copies it from the locked `gsap` npm dependency, `node_modules/gsap/dist/gsap.min.js`, and the check pins its bytes by hash): each page names the fingerprinted file in `site.js`'s `data-gsap` attribute, and `site.js` adds it as a same-origin `<script src>`, so GSAP never competes with the hero image, styles or fonts. No page loads GSAP from its `<head>` or preloads it; `scripts/check.py` refuses both. Until GSAP arrives (or if it never does) the page shows the same still as with reduced motion. The build fingerprints these styles and scripts so new HTML gets the matching assets. The GreenSock Standard No Charge licence and the agent icon notices ship in `vendor/`.

The landing page opens on an Ember-style OpenWiz window that walks through one to-do build. Right under the hero (its headline, install box and demo window), above everything else, sits the two-minute launch video (`art/launch-video.mp4`, a 1280×666 web copy of the launch film with its 40 px black bars cropped: H.264 high profile at about 1.1 Mbps with 128 kbps AAC and `+faststart`) on a wide player: its poster (`art/launch-poster.webp`, the ship at sunset) and one **Watch OpenWiz in two minutes** button. It loads nothing until that button is pressed (`preload="none"`, never autoplay), then plays from the start with sound, native controls and captions on offer (`art/launch-video.vtt`, the narrator's lines, without the spell shouts). Without scripts it keeps the video's native controls. A two-sentence text alternative describes it to screen readers, and one small **See the launch post** link under it opens the launch post on X. Painted WebP costume and crew sprites sit alongside HTML ticket states and an SVG working pulse. Below it are the supported agent logos and three product moments. The spec card plays the real narrated spec video of the to-do app an OpenWiz fleet built (openwizdev/todo-demo, J267); the grill and ship cards link that run's grill questions and the live app. The spec video rests on its poster and loads nothing until a visitor presses Play with sound, which starts it with sound and captions. The launch and spec videos pause when they leave view or the page is hidden. It never autoplays, and a plain link offers the file. The footer's twelve waving Wizes look toward the pointer. The demo pauses off screen and keeps a readable still when reduced motion is on or either script is unavailable; reduced motion is how a visitor stops it, so it offers no Pause control. A pointer on the big Wiz holds the demo while he turns to look at it, works for a moment in his costume (a waiting ticket moves to Building) and looks back; a tap makes him look and wave once. The install box shows the one line, `Install OpenWiz from github.com/openwizdev/OpenWiz`, with **Paste this into your AI helper** and a **Copy** button. While the box's `data-install` switch in `index.html` reads `coming-soon`, the button ships disabled as **Copy · coming soon**; once it reads `live` (since OpenWiz 0.1.0) the page ships **Copy**, `site.js` enables it, and a click copies the line with the Clipboard API, falling back to selecting the line and `document.execCommand('copy')`, then to leaving the line selected (**Line selected: copy it**). Sign in and the phone home-screen instructions lead to the existing app.

`/team` is the **team page**, and its one job is a booked call. Its hero says who it is for, what happens on the call, **Book a call**, what to bring, and the landing's two-minute launch film (the same click-to-play player: nothing loads until clicked, sound and captions on click, never autoplay). *On the call* walks through Connect, Decide and Ship. *What you’re setting up* holds four true lines and links to `/drivers/` for which drivers passed, rather than restating counts that go stale; then a closing **Book a call**. It shows no price, no Questions and no timeline, and `scripts/check.py` pins its exact words and refuses prices, customers, results, guarantees, driver counts or a CloudRoom claim. Every site page except the app carries one buy button, **Get it for your team** (**For teams** on phones), in its top bar: `/`, `/what-is-openwiz/`, `/guides/run-many-coding-agents/`, `/drivers/`, `/changelog/`, `/market/`, `/faq/`, `/team/`, `/pricing/` and the 404 page. One snippet, `header-cta.html`, which the build adds to each page's top bar, so no page keeps its own copy. The app has no site top bar. The booking link has one value: the `href` of the two `data-book` links in `team/index.html`, the hero's and the closing one (Jake's Cal.com booking page). The check accepts only an `https://` URL or the in-page placeholder `#book`, and refuses a booking link on another page, a third one, two that differ, or a price in the team page's own copy.

`/pricing` lists Free (Apache-2.0) and three monthly supporter tiers. Apprentice ($0.99), Wizard ($9.99) and Archmage ($99.99) are monthly supporter tiers. Each tier supports the project and includes the same software as Free. Model and machine providers bill users directly. The build reads one payment link per tier from [`pricing/checkout.json`](../pricing/checkout.json), keyed by `apprentice`, `wizard` and `archmage`. An empty value shows a disabled **Coming soon** button for that tier. An HTTPS URL without credentials produces a **Subscribe** link with `rel="noreferrer"`. The site checker verifies each control against its configured value and rejects payment forms. After Stripe returns a visitor with `?subscribed=<tier>`, `site.js` shows that tier’s thank-you line. The top bar links to Pricing from 800px up, and the footer links to it at every width.

Every site page shares one **footer**, `footer.html`, which the build adds at each page's `<template data-slot="footer"></template>` slot, so no page keeps its own copy: two link groups (Product: What is OpenWiz?, Guide, Drivers, Market, Changelog, Pricing, Docs, FAQ, The app, Report a problem; Company: For teams, GitHub with its star count, X @openwiz), the line "Apache-2.0. Owned by no one.", the line on how the site counts visits and clicks, the wordmark shown whole and the twelve Wizes. Short pages pin it to the bottom of the window. Every site page loads `site.js` for it, and `site.js` loads GSAP after the page's `load` event (the Wizes' wave, pointer-following eyes and reactions run on it), `/drivers` included, so the star count and the Wizes behave the same everywhere; `/drivers` itself still reads completely without them. The check refuses a page without it or with a second footer; the browser check refuses a clipped wordmark, a painted gap of more than 16 px between its ink and the Wizes, or a footer that ends above the window's bottom. Off GitHub, the check allows only these links: the X account, once on every page in the footer and once more in the overview’s Links section; the launch post on X; the landing install box’s CloudRoom, Claude Code, Codex and setup-call links; the team page’s booking links, the configured supporter checkout links and the Market’s listing links. That launch post is the landing's one **See the launch post** link, under the launch video; the check refuses it anywhere else.

`/faq` is the **Questions** page. The FAQ has one source, `faq.html`: a *Questions* heading with its line, then ten flat rows, each a question on a button that opens its answer. The build adds it at the landing's `<template data-slot="faq"></template>` slot and at `/faq`'s `<template data-slot="faq-h1"></template>` slot, where its title becomes the page's h1 and each question an h2. The team page has no Questions section. The page ships every answer open and every row's button disabled, so the answers read even if `faq.js` never loads; `faq.js` enables the buttons, closes the answers, then opens and closes them, at once with reduced motion. Its footer link sits in the Product group. The check refuses a page that has the slot without the snippet, a second copy, a changed or missing question, a row that is not a button naming its answer, an answer linking off the site except to the install guide, and any form or input in `faq.html`. When `/api/ask` says Ask a Wiz is on, `site.js` appends one **Ask a Wiz...** row as the last row of each Questions list. With it off, the ten rows stand alone.

`/changelog` is the **Changelog**: its title, one line, then one short entry per public release, newest first; see *The Changelog's releases* above. Its main holds no version number or date of its own, and never names a private repository.

**Images load in priority order.** The landing's hero painting is the page's largest paint: a `<picture>` that gives phones up to 480 px a centred 940 px square (the part `object-position` shows there) and wider screens 800, 1200 or 1672 px widths, each in AVIF with a WebP fallback, with `sizes` matching how wide it is drawn under `object-fit: cover`. Its AVIF sets are preloaded in `<head>` at high priority, and it is never lazy. Every other landing image has `loading="lazy" decoding="async"`. The demo's sprite sheets (`hero-*-frames.webp`, `fleet-frames.webp`) wait for the `load` event and for the demo to come within 400 px of the viewport; the still Wiz shows until they are ready, and with reduced motion they never load. The drivers paintings use the same `<picture>` pattern. Copies are named `art/<painting>-<width>.avif|webp` (`-sq-<width>` for the phone crop); `scripts/check.py` requires each to be smaller than its original and offered by a page, the hero's AVIF sets to be preloaded, and sprite-sheet backgrounds to apply only under `.is-playing`.

The logo files are the favicons (`favicon.ico` with 16, 32 and 48 px images, `favicon.svg`, `apple-touch-icon.png`), the header lockup `brand/openwiz-lockup.svg` and the 1200×630 social card `brand/og.png` (the lockup on the site ground, rendered from the SVG). The lockup's wordmark is converted to outlines: the SVG has no text and no font reference, and the check refuses one that does, so the wordmark font never ships.

The Geist (Version 1.802) and Geist Mono (Version 1.802) variable fonts ship subsetted with `fonts/OFL.txt`. Keep the OFL licence in source and the static export. The build does not fetch fonts from an external service, fingerprints both `.woff2` files (`fonts/Geist-var.<hash>.woff2` and `fonts/GeistMono-var.<hash>.woff2`), rewrites `url()` in CSS and `<link rel="preload">` in HTML, and `_headers` caches `/fonts/*.woff2` for one year (`public, max-age=31536000, immutable`). Both `@font-face` rules declare `unicode-range` so characters outside the subset fall back to the system font, and `tokens.css` keeps `font-display: optional`.

To inspect the site's character set run `python3 scripts/font_chars.py`; `npm run check` fails if any built page, CSS `content:`, JS string, changelog or market entry uses a character outside the subset. To re-subset from upstream Geist 1.802 / Geist Mono 1.802 variable `.woff2` files (keeping the `wght` axis and `kern,liga,tnum,ccmp,locl,mark,mkmk` layout features):

```sh
UNICODES='U+0020-007E,U+00A0-00FF,U+0100-017F,U+2000-206F,U+20A0-20CF,U+2190-21FF,U+2212'
pyftsubset Geist-var.woff2 --output-file=fonts/Geist-var.woff2 --flavor=woff2 --unicodes="$UNICODES" --layout-features='kern,liga,tnum,ccmp,locl,mark,mkmk'
pyftsubset GeistMono-var.woff2 --output-file=fonts/GeistMono-var.woff2 --flavor=woff2 --unicodes="$UNICODES" --layout-features='kern,liga,tnum,ccmp,locl,mark,mkmk'
```

## Ask a Wiz: Turnstile

`/api/ask` spends money on a model call, so besides its origin check and its per-visitor and daily caps it can require a free Cloudflare Turnstile check. Two Cloudflare Pages environment variables (Settings > Variables and Secrets, Production and Preview) turn it on:

| Name | Kind | Holds |
| --- | --- | --- |
| `TURNSTILE_SITE_KEY` | Variable (public) | The widget's site key. `GET /api/ask` hands it to the page as `turnstile_site_key` |
| `TURNSTILE_SECRET_KEY` | Secret (encrypted) | The widget's secret key. Only the function reads it, to call siteverify |

To create the widget: Cloudflare dashboard > **Turnstile** > **Add widget**, name it, add the hostname `openwiz.dev` (and any preview hostname you want to test on, such as the Pages project's `*.pages.dev` host), choose **Managed** mode, then copy the site key and secret key into the two variables. Variables apply on the next deploy: redeploy (or push to main) after setting them.

With `TURNSTILE_SECRET_KEY` unset, Ask a Wiz works exactly as before: no widget, no check. Once it is set, `TURNSTILE_SITE_KEY` must be valid too, or every question is `unavailable`. Each question then carries a fresh single-use token in the `CF-Turnstile-Response` header; the function checks it with siteverify (5 s timeout) before any counter write or model call and refuses anything but a pass for action `ask` on the request's own hostname with `403 not_human`, a network error included. The page loads `https://challenges.cloudflare.com/turnstile/v0/api.js` only after the probe names a site key and the visitor first focuses or uses the Ask box, and renders it invisible (`interaction-only`) unless Cloudflare needs a click. To test locally, put Cloudflare's test keys in an untracked `.dev.vars` for `wrangler pages dev`: site `1x00000000000000000000AA` with secret `1x0000000000000000000000000000000AA` always passes, secret `2x0000000000000000000000000000000AA` always fails.

## Privacy and verification limits

CI uses only Node.js, Python's standard library, Git and the checkout/setup Actions, plus `npm ci` for the pinned dependencies below; it builds the landing from the checked-in licence files and the locked npm packages.

**npm dependencies** (exact versions in `package.json`, locked in `package-lock.json`; small, maintained and licence-checked, under J187):

| Package | Version | Licence | Size | Why |
| --- | --- | --- | --- | --- |
| `@dagrejs/dagre` (with `@dagrejs/graphlib` 4.0.6, bundled in its file) | 3.1.3 | MIT | 49 KB minified | Lays out a spec's ticket graph in the app: layered, with fewer crossings and routed arrows. The build copies `dist/dagre.min.js` and its `LICENSE` into `dist/app/vendor/`; it makes no network calls |
| `gsap` (dev dependency: only the build reads it) | 3.15.1 | GreenSock Standard No Charge (`vendor/GSAP-LICENSE.txt`) | 72 KB minified | Runs the landing's and footer's motion. The build fingerprints `dist/gsap.min.js` as `dist/vendor/gsap-3.15.1.min.<hash>.js`, and `scripts/check.py` pins its SHA-256 in `VENDOR_HASHES` |

`scripts/check.py` documents a small case-insensitive denylist of generic private-repository names, owner-home paths, private evidence/decision paths and thread identifiers. It scans tracked and non-ignored source paths and UTF-8 contents, plus the export. Only the denylist declaration itself is exempt from matching its own literals. Bundled font binaries and licences are pinned by hash; each `art/*.webp` must be plain WebP with no EXIF or XMP chunks and each `art/*.avif` a plain AVIF with image items only and no embedded colour profile; the pinned artwork and spec video share a 2 MB budget, counting each painting's original once (its sized and AVIF copies are each smaller and only one is fetched); screenshots under `docs/evidence/` remain pinned by hash and must be plain PNGs with no text, EXIF or profile chunks; the launch video, its poster and captions have their own 24 MB budget, since Cloudflare Pages refuses any single file over 25 MiB; the PNG and ICO logo files are pinned by hash; other binary content and symlinks require review. Personal literal lists and private policy/history tooling are deliberately not copied into this public repository.

This denylist is a tripwire, not comprehensive detection of private names or secrets. Independent review must also assess privacy and unsettled claims. External link destinations are constrained to OpenWiz's public repositories on GitHub and the few outside links named under *Site assets*; CI does not make network availability checks or validate remote fragments.

**CI coverage and remaining gaps:** CI, in `.github/workflows/site.yml`, runs the comment check on every pull request (`python3 -I tools/comment-check/check.py diff --base HEAD^1` on the merge checkout; locally `npm run test:comments` checks against `origin/main`) and checks that the carried comment checker matches its pinned OpenWiz source (`python3 -I tools/comment-check/drift.py`, pull requests only), then `npm ci`, `npm run build`, `npm run check`, `npm test`, `npm run test:functions`, `npm run test:app`, `npm run test:v2` and the models-page suite (`node --test tests/models-page.test.mjs`, also `npm run test:models`). `npm test` discovers the unit checkers (including `scripts/test_contrast.py` for CSS token contrast ratios) and two headless-Chrome landing suites: `scripts/test_landing.py` (`scripts/landing-check.mjs`), which checks landing layout, horizontal overflow, reduced-motion, no-GSAP and no-JS fallbacks, the top bar, footer, FAQ and team film across widths from 320 px to 1440 px, and `scripts/test_spec_video.py` (`scripts/spec-video-check.mjs`), which checks the video players including an emulated mobile in-app browser. The remaining suites cover the functions and the app, including keyboard paths in the app browser checks. Real touch devices, non-Chromium browsers and rendered pixel contrast across every browser state are still not tested in CI.

## Sign-in

openwiz.dev/app signs in through the [OpenWiz Viewer](https://github.com/apps/openwiz-viewer) GitHub App (`docs/github-app-manifest.json`: metadata and pull requests read, issues write, so that with the v2 switch on the app can post the answer and steer comments you confirm; nothing else). Its client ID and secret live only in the Cloudflare Pages project settings. Each sign-in attempt uses PKCE (`S256`), binding a per-attempt `code_verifier` to its `__Host-` state cookie.
