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
