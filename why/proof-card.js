const refused = "this isn't a redacted card";
const reasons = new Set([
  'the --limit was reached',
  'a later page could not be read',
  'the time budget was spent',
  'a pull request has more comments than one read',
  'a pull request closes more tickets than one read',
  'a ticket has more comments than one read',
  'no record authors in the fleet settings',
]);

export function parseRedactedCard(text) {
  if (typeof text !== 'string' || text.length > 6 * 122) return refused;
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  if (lines.length !== 6 || lines.some(line => line.length > 120)) return refused;

  const [header, tally, read, strength, install, start] = lines;
  if (header !== 'OpenWiz proof v1 (redacted)') return refused;
  const exact = /^fleet merges: (0|[1-9]\d*)$/.exec(tally);
  const partial = /^fleet merges: (?:unknown|at least ([1-9]\d*)) \((.+)\)$/.exec(tally);
  if (partial) {
    const list = partial[2].split('; ');
    if (new Set(list).size !== list.length || !list.every(reason => reasons.has(reason))) return refused;
    if (read !== 'read: incomplete') return refused;
  } else if (!exact || read !== 'read: complete') return refused;

  const count = exact?.[1] ?? partial[1];
  const level = !count ? 'unknown' : count === '0' ? 'none' : Number(count) >= 5 ? 'strong' : 'started';
  if (strength !== 'strength: ' + (partial && count ? 'at least ' : '') + level) return refused;

  const days = exact && count !== '0' ? /^(unknown|0|[1-9]\d*)$/ : /^unknown$/;
  function validDays(line, prefix) {
    return line.startsWith(prefix) && days.test(line.slice(prefix.length));
  }
  if (!validDays(install, 'days from install to first merge: ') ||
      !validDays(start, 'days from first start to first merge: ')) return refused;
  return text;
}

function fields(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

const missing = new Set([
  'unknown: missing task',
  'unknown: no paired attempts',
  'unknown: missing or invalid attempts',
]);
const countArm = /^(?:\d+|unknown: missing or invalid (?:result|tokens))$/;
const timeArm = /^(?:\d+(?:\.\d+)?(?:e[+-]\d+)?|unknown: missing or invalid wall_minutes)$/;

function metric(value, arm) {
  if (missing.has(value)) return true;
  if (typeof value !== 'string') return false;
  const pair = /^single: (.+) · fleet: (.+)$/.exec(value);
  return pair && arm.test(pair[1]) && arm.test(pair[2]);
}

export function parseHeadToHead(json) {
  if (!fields(json, ['schema', 'hash', 'results_commit', 'link', 'method', 'metrics'])) return null;
  const { schema, hash, results_commit, link, method, metrics } = json;
  if (schema !== 'openwiz.head-to-head.v1' ||
      typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash) ||
      typeof results_commit !== 'string' || !/^[0-9a-f]{40}$/.test(results_commit) ||
      method !== 'Paired attempts under identical caps. Count passes, take median wall minutes and sum tokens and attempts.') return null;
  if (typeof link !== 'string' || !/^https:\/\/[^/\s@?#]+\/[^\s?#]+$/.test(link) ||
      /[\\\x00-\x1f]|saved|cheaper|faster/i.test(link)) return null;
  try {
    new URL(link);
  } catch {
    return null;
  }
  if (!fields(metrics, ['passes', 'wall_minutes', 'tokens', 'attempts']) ||
      !metric(metrics.wall_minutes, timeArm) || !metric(metrics.passes, countArm) ||
      !metric(metrics.tokens, countArm) || !metric(metrics.attempts, countArm)) return null;
  return json;
}
