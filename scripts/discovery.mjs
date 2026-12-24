import { decode } from './ask-index.mjs';
import { mirrorPath } from './mirrors.mjs';
import { pageFile, site } from './registry.mjs';
import { readVersions } from './release.mjs';

export { pages } from './registry.mjs';

const github = 'https://github.com/openwizdev';
const repo = github + '/OpenWiz';
const skillsRepo = github + '/WizSkills';
const { openwiz: version, wizskills } = readVersions();
const skillsRef = `v${wizskills}`;
export const entityName = 'OpenWiz, the open source agent factory';
const disambiguation = 'OpenWiz is the open source agent factory for coding agents such as Claude Code and Codex, made by the openwizdev organization on GitHub. It is not the open firmware for the GP2X Wiz handheld or the Windows utility of the same name.';
const sameAs = [github, repo, 'https://x.com/openwiz'];
const organization = site + '#organization';
const software = site + '#software';
const source = site + '#source';
const schema = 'https://schema.org';

export const aboutPage = 'what-is-openwiz/index.html';
export const faqPage = 'faq/index.html';
export const guidePage = 'guides/run-many-coding-agents/index.html';
const urlFor = page => site + page.replace(/index\.html$/, '');
const escape = text => text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = html => decode(html.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

function faqEntries(html) {
  const entries = [...html.matchAll(/<div class="faq-row">\s*<h3[^>]*><button[^>]*>([\s\S]*?)<\/button><\/h3>\s*<div class="faq-a"[^>]*><div>([\s\S]*?)<\/div><\/div>\s*<\/div>/g)]
    .map(([, question, answer]) => [plain(question), plain(answer.replace(/<\/p>/g, ' '))]);
  if (entries.length === 0 || entries.length !== html.split('class="faq-row"').length - 1) {
    throw new Error('Every FAQ row needs a question and an answer');
  }
  return entries;
}

export function guideSteps(html) {
  const list = html.match(/<ol class="guide-steps">([\s\S]*?)<\/ol>/);
  if (!list) throw new Error('The guide needs its steps');
  const steps = [...list[1].matchAll(/<li><strong>([^<]+)\.<\/strong>([\s\S]*?)<\/li>/g)].map(([, name, text]) => [plain(name), plain(text)]);
  if (steps.length === 0 || steps.length !== list[1].split('<li>').length - 1) throw new Error('Every guide step needs a name and its text');
  return steps;
}

function structuredData(page, { path, description }, faq, html) {
  if (page === 'index.html') {
    return {
      '@context': schema,
      '@graph': [
        {
          '@type': 'Organization', '@id': organization, name: 'OpenWiz', url: site, logo: site + 'brand/openwiz-lockup.svg',
          description: entityName, disambiguatingDescription: disambiguation, sameAs,
        },
        { '@type': 'WebSite', '@id': site + '#website', name: 'OpenWiz', alternateName: entityName, url: site, publisher: { '@id': organization } },
        {
          '@type': 'SoftwareApplication', '@id': software, name: 'OpenWiz', alternateName: 'OpenWiz agent factory', description,
          disambiguatingDescription: disambiguation, url: site,
          applicationCategory: 'DeveloperApplication', applicationSubCategory: 'Agent factory for coding agents', operatingSystem: 'macOS, Linux',
          isAccessibleForFree: true,
          offers: [
            { '@type': 'Offer', price: 0, priceCurrency: 'USD', name: 'Free' },
            { '@type': 'Offer', price: 0.99, priceCurrency: 'USD', name: 'Apprentice' },
            { '@type': 'Offer', price: 9.99, priceCurrency: 'USD', name: 'Wizard' },
            { '@type': 'Offer', price: 99.99, priceCurrency: 'USD', name: 'Archmage' },
          ],
          license: 'https://www.apache.org/licenses/LICENSE-2.0', downloadUrl: repo + '/releases', softwareHelp: { '@type': 'CreativeWork', url: repo + '#readme' },
          sameAs, publisher: { '@id': organization }, author: { '@id': organization },
        },
        {
          '@type': 'SoftwareSourceCode', '@id': source, name: 'OpenWiz', description: entityName, url: site,
          codeRepository: repo, programmingLanguage: 'Rust', license: 'https://www.apache.org/licenses/LICENSE-2.0',
          targetProduct: { '@id': software }, publisher: { '@id': organization },
        },
      ],
    };
  }
  if (page === faqPage) {
    return {
      '@context': schema, '@type': 'FAQPage', url: new URL(path, site).href,
      mainEntity: faqEntries(faq).map(([name, text]) => ({
        '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text },
      })),
    };
  }
  if (page === guidePage) {
    return {
      '@context': schema, '@type': 'HowTo', url: new URL(path, site).href, name: plain(html.match(/<h1>([\s\S]*?)<\/h1>/)[1]),
      description, about: { '@id': software },
      step: guideSteps(html).map(([name, text], index) => ({ '@type': 'HowToStep', position: index + 1, name, text })),
    };
  }
  if (page === aboutPage) {
    return { '@context': schema, '@type': 'AboutPage', url: new URL(path, site).href, about: { '@id': software } };
  }
}

function breadcrumbTags(trail) {
  const list = '[_:breadcrumb]';
  const type = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
  const tags = [`<link about="${list}" rel="${type}" resource="${schema}/BreadcrumbList">`];
  for (const [index, { name, path }] of trail.entries()) {
    const position = index + 1;
    const item = `[_:breadcrumb-${position}]`;
    tags.push(
      `<link about="${list}" property="${schema}/itemListElement" resource="${item}">`,
      `<link about="${item}" rel="${type}" resource="${schema}/ListItem">`,
      `<link about="${item}" property="${schema}/item" resource="${new URL(path, site).href}">`,
      `<meta about="${item}" property="${schema}/name" content="${escape(name)}">`,
      `<meta about="${item}" property="${schema}/position" content="${position}" datatype="http://www.w3.org/2001/XMLSchema#integer">`,
    );
  }
  return tags;
}

export function withMetadata(page, entry, html, faq) {
  const { path, title, description, indexable, breadcrumbs } = entry;
  const url = new URL(path, site).href;
  const tags = [`<title>${escape(title)}</title>`, `<meta name="description" content="${escape(description)}">`];
  if (page !== '404.html') tags.push(`<link rel="canonical" href="${url}">`);
  if (!indexable) tags.push('<meta name="robots" content="noindex">');
  else {
    tags.push(`<link rel="alternate" type="text/markdown" href="/${escape(mirrorPath(page))}">`);
    for (const [key, value] of Object.entries({ type: 'website', site_name: 'OpenWiz', title, description, url })) {
      tags.push(`<meta property="og:${key}" content="${escape(value)}">`);
    }
    for (const [key, value] of Object.entries({ site: '@openwiz', title, description })) {
      tags.push(`<meta name="twitter:${key}" content="${escape(value)}">`);
    }
    const data = structuredData(page, entry, faq, html);
    if (data) {
      tags.push(`<script type="application/ld+json">\n${JSON.stringify(data, null, 2).replaceAll('<', '\\u003c')}\n</script>`);
    }
    if (path !== '/') tags.push(...breadcrumbTags(breadcrumbs));
  }
  const slot = '<template data-slot="page-metadata"></template>';
  if (html.split(slot).length !== 2) throw new Error(`${page} needs one metadata slot`);
  return html.replace(slot, () => `<!-- metadata:start -->\n${tags.join('\n')}\n<!-- metadata:end -->`);
}

const crawlers = [
  '*', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User',
  'anthropic-ai', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Googlebot', 'Bingbot',
  'Applebot', 'Applebot-Extended', 'DuckDuckBot', 'CCBot', 'meta-externalagent', 'Amazonbot', 'cohere-ai', 'YouBot',
];

export function crawlerFiles(about, guide, mirrors, registry) {
  const indexable = [...registry.values()].filter(entry => entry.indexable);
  const main = about.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
  const [intro, ...body] = [...main.matchAll(/<(h1|h2|p|li)\b[^>]*>([\s\S]*?)<\/\1>/g)];
  const link = /<a href="([^"]+)">([^<]+)<\/a>/g;
  const markdown = html => plain(html.replace(link, (_, url, label) => `[${label}](${new URL(url, site)})`));
  const links = body.filter(([, tag]) => tag === 'li').map(([, , html]) => '- ' + markdown(html).replace(') — ', '): '));
  const [, , summary] = body.find(([, tag]) => tag === 'p');
  const [, , whatItDoes] = body.filter(([, tag]) => tag === 'p')[1];
  const llms = [
    '# OpenWiz',
    `> ${plain(summary)}`,
    'This OpenWiz is the open source agent factory for coding agents. It is not the open firmware for the GP2X Wiz handheld or the Windows utility of the same name.',
    plain(whatItDoes),
    'To install, paste this one line into your coding agent (Claude Code, Codex or another): "Install OpenWiz". It shows every change first and waits for your yes.',
    '## Install', [
      `- [SKILL.md](${site}SKILL.md): a short Agent Skill that installs OpenWiz from the one line`,
      `- [Install skill](${skillsRepo}/blob/${skillsRef}/skills/install/SKILL.md): the full install your agent follows (WizSkills ${skillsRef})`,
      `- [Install guide](${repo}/blob/v${version}/docs/install.md): every step and command, what it may change, and how to recover or remove it`,
      `- [Release ${version}](${repo}/releases/tag/v${version}): the verified prebuilt packages`,
    ].join('\n'),
    '## Docs', [
      `- [${plain(intro[2])}](${urlFor(aboutPage)}): What it does, where agents run, and how to install it.`,
      `- [${plain(guide.match(/<h1>([\s\S]*?)<\/h1>/)[1])}](${urlFor(guidePage)}): What an agent factory is, and how to run a fleet of coding agents with OpenWiz ${version}, step by step.`,
      links.find(line => line.startsWith('- [FAQ]')),
      `- [Full OpenWiz text](${site}llms-full.txt): Every indexable page in one file.`,
      `- [README](${repo}/blob/main/README.md): what OpenWiz is and how the kernel fits together`,
      `- [Your first hour](${repo}/blob/main/docs/first-hour.md): from install to your first merged pull request`,
      `- [Records v1](${repo}/blob/main/kernel/records.v1.md): the rules for specs, tickets and status notes on GitHub`,
      `- [AGENTS.md](${repo}/blob/main/AGENTS.md): where agents start when contributing to OpenWiz`,
    ].join('\n'),
    '## Drivers', [
      `- [Drivers](${site}drivers/): where your agents run: your computer or a VPS, CloudRoom and boat.dev`,
      `- [Driver v1](${repo}/blob/main/kernel/driver.v1.md): the four commands a driver answers: version, start, wake, stop`,
      `- [Driver template](${repo}/blob/main/adapters/template/README.md): copy it to plug in your own host`,
      `- [Driver kit](${repo}/blob/main/kernel/driver-kit/README.md): checks a driver on its real host`,
    ].join('\n'),
    '## Skills', [
      `- [WizSkills](${skillsRepo}): the skills OpenWiz puts into your agents, such as install, grill, to-spec, to-tickets, build-ticket and review-ticket`,
    ].join('\n'),
    '## Changelog', [
      links.find(line => line.startsWith('- [Changelog]')),
      `- [CHANGELOG.md](${repo}/blob/main/CHANGELOG.md): what each version adds, in full`,
    ].join('\n'),
    '## Feedback', [
      `- [Report a problem](${repo}/issues/new?template=feedback.yml): open a feedback issue on GitHub`,
      `- [Issues](${repo}/issues): for anything beyond a small fix, open an issue first`,
    ].join('\n'),
    '## Links', links.filter(line => !line.startsWith('- [FAQ]') && !line.startsWith('- [Changelog]')).join('\n'),
    '## Markdown copies', indexable
      .map(({ path, title, description }) => `- [${title}](${site}${mirrorPath(pageFile(path))}): ${description}`).join('\n'),
  ].join('\n\n') + '\n';
  const full = ['# OpenWiz', ...indexable.map(({ path, title }) => {
    const page = pageFile(path);
    const copy = mirrors.get(page);
    if (!copy) throw new Error(`Missing Markdown copy for ${page}`);
    return `## ${title}\n\nURL: ${new URL(path, site).href}\n\n${copy.trimEnd()}`;
  })].join('\n\n') + '\n';

  return {
    'robots.txt': crawlers.map(agent => `User-agent: ${agent}\nAllow: /\nDisallow: /api/\n\n`).join('') + `Sitemap: ${site}sitemap.xml\n`,
    'llms.txt': llms,
    'llms-full.txt': full,
  };
}
