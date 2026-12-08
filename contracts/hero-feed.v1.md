# Hero feed contract, version 1 (`openwiz.hero-feed.v1`)

UN4 ([openwizdev/OpenWiz#3940](https://github.com/openwizdev/OpenWiz/issues/3940)) of spec [openwizdev/OpenWiz#3923](https://github.com/openwizdev/OpenWiz/issues/3923). This contract fixes what the openwiz.dev landing hero shows: public subscriber requests whose public pull requests have merged, and the [showcase export](showcase.v1.md)'s counters. It also fixes what the hero shows when it can't read them. The page reads GitHub's public API from the visitor's browser, without a token, a cookie or a server of ours; the site's `connect-src` already allows `https://api.github.com`.

Sources: the [showcase export contract](showcase.v1.md) for the counters, the [subscriber requests contract](https://github.com/openwizdev/OpenWiz/blob/main/contracts/subscriber-requests.v1.md) for the `subscriber-request` label, the public scope repositories and the `Requested by @<login>` line, and GitHub's [issue search API](https://docs.github.com/en/rest/search/search#search-issues-and-pull-requests), [closing keywords](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue#linking-a-pull-request-to-an-issue-using-a-keyword) and [rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api).

## The reads

The page runs exactly these two searches, in this order, with `Accept: application/vnd.github+json`:

1. The requests: `https://api.github.com/search/issues?q=org%3Aopenwizdev+is%3Apublic+is%3Aissue+is%3Aclosed+label%3Asubscriber-request&sort=updated&order=desc&per_page=30`
2. The merged pull requests: `https://api.github.com/search/issues?q=org%3Aopenwizdev+is%3Apublic+is%3Apr+is%3Amerged+%22Requested+by%22+in%3Abody&sort=updated&order=desc&per_page=30`

When the first read fails, the page doesn't run the second.

A read is **complete** only when GitHub answers `200` with a JSON body whose `incomplete_results` is `false` and whose `items` is an array. Anything else is a failed read: a network error, a timeout, any other status, a body that isn't JSON or `incomplete_results: true`. A rate-limited read is a `403` or `429`, usually with `x-ratelimit-remaining: 0`.

The counters come only from the showcase export, read from `https://api.github.com/repos/openwizdev/WizSite/contents/showcase/data.json?ref=showcase-data`, the same read the showcase page makes. The hero never computes a counter itself, never derives one from the searches and never counts items.

## Items

An item is one public subscriber request with its merged pull request. It has exactly these fields:

| Field | Value |
| --- | --- |
| `request_url` | The request issue's `html_url`. |
| `request_title` | The request issue's `title`, as GitHub returns it. The page shows it as text, never as markup. |
| `requested_by` | The login from the pull request's `Requested by @<login>` line. |
| `pull_request_url` | The pull request's `pull_request.html_url`. |
| `merged_at` | The pull request's `pull_request.merged_at`, as GitHub returns it. |

A request issue qualifies only when all of these hold:

- Its `repository_url` is `https://api.github.com/repos/openwizdev/<name>`, and `<name>` is `OpenWiz`, `WizSkills` or `WizMarket`, compared without case. Those are the subscriber requests contract's public scope repositories, so no private intake repository qualifies.
- It carries the `subscriber-request` label, has no `pull_request` field, its `state` is `closed` and its `state_reason` is `completed`.
- A qualifying pull request closes it.

A pull request qualifies only when all of these hold:

- Its `repository_url` is `https://api.github.com/repos/openwizdev/<name>` for any public repository the search returned.
- `pull_request.merged_at` is a string. An unmerged pull request has `null` and is dropped.
- Its body has exactly one line that reads `Requested by @<login>` and nothing else (surrounding spaces aside), where `<login>` is a GitHub login: letters, digits and single hyphens, at most 39 characters, starting with a letter or digit. Private requests get no credit line, so they never qualify.
- Its body closes the request with one of GitHub's closing keywords (`close`, `closes`, `closed`, `fix`, `fixes`, `fixed`, `resolve`, `resolves`, `resolved`, any case, an optional colon) followed by `#<number>` in the same repository or `openwizdev/<name>#<number>`.

Selection:

- When more than one qualifying pull request closes one request, the item uses the one with the latest `merged_at`; on a tie, the smallest `pull_request_url`. A pull request returned twice counts once.
- Items are ordered newest `merged_at` first, then by `pull_request_url`. The hero shows at most 6.
- Anything that doesn't qualify is dropped without a trace: no placeholder, no count of what was dropped.

## Counters

| Counter | Shows |
| --- | --- |
| `prs_merged_total` | The export's `prs_merged_total` |
| `prs_merged_7d` | The export's `prs_merged_7d` |
| `requests_merged` | Always `unavailable` in v1: `openwiz.showcase.v1` has no merged-requests count. A later showcase export version adds it. |

The [showcase export contract](showcase.v1.md)'s rules apply unchanged. A `null` count shows `unavailable`. A real zero from a fresh export shows `0`, because zero is a count. When the export's `read_at` is more than two hours ago, or the export can't be read or fails its schema, every counter shows `unavailable`. The hero never shows `0` for a number it doesn't have, and never a guess.

## Cache

The page keeps its last complete read in the browser's `sessionStorage` under the key `openwiz.hero-feed.v1`, as `{ "read_at": <browser time, UTC>, "items": [...] }`, and doesn't read GitHub again for 300 seconds after `read_at`. It sets no cookie and uses no other storage.

- When both searches are complete, the result replaces the cache, even when it has no items.
- A failed read never writes, changes or clears the cache. Nothing partial is ever stored or shown, so a later retry starts from the last complete read.
- After a rate-limited read, the page doesn't read GitHub again before `x-ratelimit-reset` or 300 seconds, whichever is later.

## States and fallbacks

| What happened | State | Hero shows | Cache |
| --- | --- | --- | --- |
| Both searches complete, at least one item | `live` | The items and the counters | Written |
| Both searches complete, no item (empty) | `counters-only` | The counters alone | Written |
| Rate-limited | `counters-only` | The counters alone | Kept |
| Offline or any other failed read | `counters-only` | The counters alone, each `unavailable` when the export can't be read either | Kept |
| Incomplete results | `counters-only` | The counters alone | Kept |

A cached read younger than 300 seconds is shown as if it had just been read; the page doesn't search again.

## Fixtures

The [fixtures](../scripts/hero-fixtures/) are synthetic. Each holds the time `now`, the cache before the read, the showcase export (or `"network-error"`), both GitHub answers (`"network-error"`, or `"not-read"` when the first read failed) and `expect`: the state, the items, the counters and whether the cache is `written` or `kept`. Render tests feed each fixture to the hero and compare with `expect`.

| Fixture | Case |
| --- | --- |
| `live.json` | Two requests qualify, newest first; a request closed by two merged pull requests uses the newest; a repeated result counts once; a title with markup stays text |
| `empty.json` | No results: the counters alone, including a real zero from the export |
| `rate-limited.json` | A `403` rate limit: the counters alone, a `null` count unavailable, the cache kept |
| `offline.json` | No network: every counter unavailable, the cache kept |
| `private-item.json` | Only the public request shows: a private intake repository, a missing credit line, an unmerged pull request, a request closed as not planned and an unlabelled issue are dropped |
| `incomplete.json` | `incomplete_results: true`: nothing partial shown or cached, a stale export shows every counter unavailable |

`node scripts/hero-fixtures/check.mjs` applies this contract's rules to every fixture and fails when a fixture's `expect` disagrees, when a required fixture is missing, or when this contract stops naming a read, the cache time or a fixture.
