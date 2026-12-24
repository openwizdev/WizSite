import { execFileSync } from 'node:child_process';
import { fill } from './release.mjs';

const root = new URL('../', import.meta.url);
const escape = text => text.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

export function readAnswers(base = root) {
  return JSON.parse(fill(execFileSync('python3', ['-B', '-c', `
import json
import sys
from pathlib import Path
sys.path.insert(0, 'scripts')
from test_answers import check_page

def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('duplicate JSON key')
        result[key] = value
    return result

pages = []
for path in sorted(Path('answers').iterdir()):
    if path.suffix != '.json':
        continue
    try:
        page = json.loads(path.read_text(encoding='utf-8'), object_pairs_hook=unique_object)
        check_page(page, path.name)
    except (ValueError, OSError) as error:
        sys.exit(f'{path.name}: {error}')
    pages.append(page)
print(json.dumps(pages))
`], { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })));
}

export function answerPath({ slug, kind }) {
  return `/${kind === 'compare' ? 'compare' : 'guides'}/${slug}/`;
}

function safeHref(url) {
  if (/^\/(?![/\\])[^\\]*$/.test(url)) return escape(url);
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('Answer links must use public HTTP(S) or a site path');
  }
  return escape(parsed.href);
}

const inlinePattern = /`([^`]+)`|\[([^\]]+)\]\(([^\s()]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
const unformat = text => text.replace(inlinePattern, (_, code, label, _url, strong, emphasis) =>
  code ?? unformat(label ?? strong ?? emphasis));
const visibleText = text => unformat(text).replace(/\s+/g, ' ').trim();

function inline(text) {
  let rendered = '';
  let offset = 0;
  for (const match of text.matchAll(inlinePattern)) {
    const [whole, code, label, url, strong, emphasis] = match;
    const { index } = match;
    rendered += escape(text.slice(offset, index));
    if (code !== undefined) rendered += `<code>${escape(code)}</code>`;
    else if (label !== undefined) rendered += `<a rel="noreferrer" href="${safeHref(url)}">${inline(label)}</a>`;
    else if (strong !== undefined) rendered += `<strong>${inline(strong)}</strong>`;
    else rendered += `<em>${inline(emphasis)}</em>`;
    offset = index + whole.length;
  }
  return rendered + escape(text.slice(offset));
}

const cells = row => row.trim().slice(1, -1).split(/(?<!\\)\|/).map(cell => cell.trim().replaceAll('\\|', '|'));

function table(lines, slug) {
  const [header, divider, ...rows] = lines.map(cells);
  if (header.length < 2 || !divider?.every(cell => /^:?-{3,}:?$/.test(cell)) ||
      divider.length !== header.length || !rows.length || rows.some(row => row.length !== header.length) ||
      lines.some(row => !row.trim().startsWith('|') || !row.trim().endsWith('|'))) {
    throw new Error(`${slug}: invalid answer table`);
  }
  if (header[0] !== '') {
    return tableHeading(header) + '<tbody>' + rows.map(row => `<tr>${tableCells(row)}</tr>`).join('\n') + '</tbody></table>';
  }
  return tableHeading(header.slice(1)) + rows.map(([label, ...values]) =>
    `<tbody><tr><th scope="rowgroup" colspan="${values.length}">${inline(label)}</th></tr><tr>${tableCells(values)}</tr></tbody>`
  ).join('\n') + '</table>';
}

function tableHeading(labels) {
  return '<table><thead><tr>' + labels.map(label => `<th scope="col">${inline(label)}</th>`).join('') + '</tr></thead>';
}

function tableCells(values) {
  return values.map(cell => `<td>${inline(cell)}</td>`).join('');
}

function markdown(body, slug) {
  return body.trim().split(/\r?\n\s*\r?\n/).map(block => {
    const lines = block.split(/\r?\n/);
    if (lines[0].trim().startsWith('|')) return table(lines, slug);
    const marker = lines.every(line => /^[-*] /.test(line)) ? 'ul' :
      lines.every(line => /^\d+\. /.test(line)) ? 'ol' : null;
    if (marker) return `<${marker}>` + lines.map(line => `<li>${inline(line.slice(line.indexOf(' ') + 1))}</li>`).join('') + `</${marker}>`;
    return `<p>${inline(lines.join(' '))}</p>`;
  }).join('\n  ');
}

function date(checked) {
  return `Checked <time datetime="${checked}">${checked}</time>`;
}

export function renderAnswer(template, answer, site) {
  const { query, sections, steps = [], faq, sources, checked, other, better_fit: betterFit, slug } = answer;
  const url = new URL(answerPath(answer), site).href;
  const about = { '@id': new URL('#software', site).href };
  const graph = [];
  const body = [`<h1>${escape(query)}</h1>`, `<p>${inline(answer.answer)}</p>`];
  const otherHeading = other && `Where ${other.name} fits better`;
  const fit = other && `<p>${inline(betterFit)} <a rel="noreferrer" href="${safeHref(other.homepage)}">${escape(other.name)} website</a></p>`;
  let fitShown = false;
  for (const { heading, body: prose } of sections) {
    const matchesFit = otherHeading && heading.toLowerCase() === otherHeading.toLowerCase();
    body.push(`<h2>${escape(heading)}</h2>`, markdown(prose, slug));
    if (matchesFit && !fitShown) {
      body.push(fit);
      fitShown = true;
    }
  }
  if (other && !body.some(block => block.includes('<table>'))) {
    const link = (label, href) => `<a rel="noreferrer" href="${safeHref(href)}">${escape(label)}</a>`;
    body.push('<h2>Websites</h2>', tableHeading(['OpenWiz', other.name]) +
      `<tbody><tr><td>${link('OpenWiz website', site)}</td><td>${link(other.name + ' website', other.homepage)}</td></tr></tbody></table>`);
  }
  if (other && !fitShown) body.push(`<h2>${escape(otherHeading)}</h2>`, fit);

  if (steps.length) {
    body.push('<h2>Steps</h2>', '<ol class="answer-steps">\n' + steps.map(({ name, text }) =>
      `    <li><strong>${inline(name)}</strong><p>${inline(text)}</p></li>`).join('\n') + '\n  </ol>');
    graph.push({ '@type': 'HowTo', url, about, name: query.replace(/\s+/g, ' ').trim(), step: steps.map(({ name, text }, index) => ({
      '@type': 'HowToStep', position: index + 1, name: visibleText(name), text: visibleText(text),
    })) });
  }
  if (faq.length) {
    body.push('<h2>Questions and answers</h2>', '<dl class="answer-faq">\n' + faq.map(({ question, answer: text }) =>
      `    <dt>${inline(question)}</dt><dd>${inline(text)}</dd>`).join('\n') + '\n  </dl>');
    graph.push({ '@type': 'FAQPage', url, about, mainEntity: faq.map(({ question, answer: text }) => ({
      '@type': 'Question', name: visibleText(question), acceptedAnswer: { '@type': 'Answer', text: visibleText(text) },
    })) });
  }
  body.push('<h2>Sources</h2>', '<ul>\n' + sources.map(({ url: source, supports, checked: sourceDate }) =>
    `    <li><a rel="noreferrer" href="${safeHref(source)}">${escape(supports)}</a> ${date(sourceDate)}</li>`).join('\n') + '\n  </ul>',
  `<p>${date(checked)}</p>`);
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }, null, 2).replaceAll('<', '\\u003c');
  const contentSlot = '<template data-slot="answer-content"></template>';
  const dataSlot = '<template data-slot="answer-data"></template>';
  if ([contentSlot, dataSlot].some(slot => template.split(slot).length !== 2)) {
    throw new Error('Answer template needs one content slot and one JSON-LD slot');
  }
  return template.replace(contentSlot, () => body.join('\n  '))
    .replace(dataSlot, () => `<script type="application/ld+json">\n${json}\n</script>`);
}

export function relatedQuestions(entries, standalone) {
  const section = standalone ? '<section class="wrap plain-page"' : '<section';
  return `<!-- related-questions:start -->\n  ${section} aria-labelledby="related-questions">\n` +
    '    <h2 id="related-questions">Related questions</h2>\n    <ul>\n' + entries.map(({ path, breadcrumbs }) =>
      `      <li><a href="${escape(path)}">${escape(breadcrumbs.at(-1).name)}</a></li>`).join('\n') +
    '\n    </ul>\n  </section>\n  <!-- related-questions:end -->';
}
