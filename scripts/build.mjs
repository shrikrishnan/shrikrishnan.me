// Renders data/profile.json into static HTML so the content is in the served page, not fetched in the browser.
// Usage: node scripts/build.mjs            write index.html and profiles/index.html
//        node scripts/build.mjs --check    exit 1 if the generated files are out of date
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readText = (path) => readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n');
const data = JSON.parse(readText('data/profile.json'));
const checkOnly = process.argv.includes('--check');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const esc = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

// Escapes text, then turns [label](url) into a link. External links open in a new tab.
function inline(text) {
  return esc(text).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
    if (!/^(https?:\/\/|mailto:|tel:|\.{0,2}\/|#)/.test(href)) {
      throw new Error(`Unsupported link target: ${href}`);
    }
    const external = /^https?:/.test(href) ? ' target="_blank" rel="noopener"' : '';
    return `<a href="${href}"${external}>${label}</a>`;
  });
}

const externalAttrs = (me) => `rel="${me ? 'me ' : ''}noopener" target="_blank"`;
const link = (url, text, me) => `<a href="${esc(url)}" ${externalAttrs(me)}>${esc(text)}</a>`;

const fileVersion = (path) => createHash('sha1').update(readText(path)).digest('hex').slice(0, 8);
const monthLabel = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

function monthsBetween(startIso, end) {
  const start = new Date(startIso);
  let months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
  if (end.getDate() < start.getDate()) months -= 1;
  return months;
}

function totalYears(experience, now) {
  const months = experience.reduce(
    (sum, job) => sum + monthsBetween(job.start, job.end ? new Date(job.end) : now), 0);
  return Math.floor(months / 12);
}

// A placeholder alone on its line takes its indentation; one inside a line is replaced as-is.
function fill(template, values) {
  const lookup = (key) => {
    if (!(key in values)) throw new Error(`No value for {{${key}}}`);
    return values[key];
  };
  return template
    .replace(/^([ \t]*)\{\{(\w+)\}\}[ \t]*$/gm, (_, pad, key) =>
      lookup(key).split('\n').map((line) => (line ? pad + line : line)).join('\n'))
    .replace(/\{\{(\w+)\}\}/g, (_, key) => lookup(key));
}

function jsonLd() {
  const { site, person, links, knowsAbout, education } = data;
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${site.url}#website`,
        url: site.url,
        name: site.name,
        inLanguage: 'en',
        publisher: { '@id': `${site.url}#person` }
      },
      {
        '@type': 'ProfilePage',
        '@id': `${site.url}#profile`,
        url: site.url,
        name: site.title,
        isPartOf: { '@id': `${site.url}#website` },
        mainEntity: { '@id': `${site.url}#person` }
      },
      {
        '@type': 'Person',
        '@id': `${site.url}#person`,
        name: site.name,
        url: site.url,
        image: site.ogImage,
        jobTitle: person.jobTitle,
        description: person.description,
        email: person.email,
        telephone: person.phoneIntl,
        worksFor: { '@type': 'Organization', name: person.employer },
        alumniOf: education.map((item) => ({ '@type': item.schemaType, name: item.org })),
        address: { '@type': 'PostalAddress', addressLocality: person.city, addressCountry: person.country },
        knowsAbout,
        sameAs: Object.values(links).map((item) => item.url)
      }
    ]
  };
  // "<" is escaped so no string in the data can close the script element.
  return JSON.stringify(graph, null, 2).replace(/</g, '\\u003c');
}

function renderIndex(now) {
  const { site, person, links, hero, about, experience, skills, writing, education, contact } = data;

  const heroActions = [
    `<li><a class="primary" href="${esc(person.resume.file)}" download="${esc(person.resume.downloadName)}">Download resume (PDF)</a></li>`,
    `<li><a href="mailto:${esc(person.email)}">${esc(person.email)}</a></li>`,
    ...hero.links.map((key) => `<li>${link(links[key].url, links[key].label, true)}</li>`)
  ].join('\n');

  const jobs = experience.map((job) => [
    '<article class="job">',
    `  <h3>${esc(job.role)}, ${esc(job.company)}</h3>`,
    `  <p class="meta">${monthLabel(job.start)} to ${job.end ? monthLabel(job.end) : 'present'}</p>`,
    '  <ul>',
    ...job.bullets.map((bullet) => `    <li>${inline(bullet)}</li>`),
    '  </ul>',
    `  <p class="stack">${esc(job.stack.join(', '))}</p>`,
    '</article>'
  ].join('\n')).join('\n\n');

  const contactItems = [
    `<li>Email: <a href="mailto:${esc(person.email)}">${esc(person.email)}</a></li>`,
    `<li>Phone and WhatsApp: <a href="tel:${esc(person.phone)}">${esc(person.phoneDisplay)}</a></li>`,
    [
      '<li>',
      '  Elsewhere:',
      ...contact.elsewhere.map((key) => `  ${link(links[key].url, links[key].label, true)},`),
      '  <a href="./profiles/">all profiles</a>',
      '</li>'
    ].join('\n')
  ].join('\n');

  const periods = experience.map(({ start, end }) => ({ start, end }));

  const values = {
    title: esc(site.title),
    description: esc(site.description),
    shareDescription: esc(site.shareDescription),
    name: esc(site.name),
    shortName: esc(site.shortName),
    url: esc(site.url),
    ogImage: esc(site.ogImage),
    ogImageAlt: esc(site.ogImageAlt),
    googleVerification: esc(site.googleSiteVerification),
    cssVersion: fileVersion('style.css'),
    jsVersion: fileVersion('main.js'),
    jsonld: jsonLd(),
    portraitSrc: esc(person.portrait.src),
    portraitAlt: esc(person.portrait.alt),
    roleLine: esc(`${person.role}, ${person.city}`),
    lede: inline(hero.lede),
    heroActions,
    periods: esc(JSON.stringify(periods)),
    experienceYears: `${totalYears(experience, now)}+ years`,
    employerShort: esc(person.employerShort),
    about: about.map((paragraph) => `<p>\n  ${inline(paragraph)}\n</p>`).join('\n'),
    highlights: data.highlights
      .map((item) => `<li><strong>${esc(item.value)}</strong><span>${inline(item.label)}</span></li>`)
      .join('\n'),
    experience: jobs,
    skills: skills.map((row) => `<div><dt>${esc(row.group)}</dt><dd>${esc(row.items.join(', '))}</dd></div>`).join('\n'),
    writingLead: inline(writing.lead),
    writingTopics: writing.topics.map((topic) => `<li>${inline(topic)}</li>`).join('\n'),
    writingOutro: inline(writing.outro),
    education: education.map((item) => `<li><strong>${esc(item.title)}</strong> ${esc(item.text)}</li>`).join('\n'),
    contactIntro: inline(contact.intro),
    contactItems,
    year: String(now.getFullYear())
  };
  return fill(readText('templates/index.html'), values);
}

function renderProfiles(now) {
  const { site, profiles } = data;
  const groups = profiles.groups.map((group) => [
    `<section aria-labelledby="${esc(group.id)}-title">`,
    `  <h2 id="${esc(group.id)}-title">${esc(group.title)}</h2>`,
    '  <div class="body">',
    '    <ul class="link-list">',
    ...group.links.map((item) =>
      `      <li>${link(item.url, item.name, item.me)}<span>${esc(item.note)}</span></li>`),
    '    </ul>',
    '  </div>',
    '</section>'
  ].join('\n')).join('\n\n');

  const values = {
    title: esc(profiles.title),
    description: esc(profiles.description),
    shareDescription: esc(profiles.shareDescription),
    name: esc(site.name),
    shortName: esc(site.shortName),
    pageUrl: esc(`${site.url}profiles/`),
    ogImage: esc(site.ogImage),
    cssVersion: fileVersion('style.css'),
    jsVersion: fileVersion('main.js'),
    heading: esc(profiles.heading),
    lede: inline(profiles.lede),
    groups,
    year: String(now.getFullYear())
  };
  return fill(readText('templates/profiles.html'), values);
}

const now = new Date();
const outputs = {
  'index.html': renderIndex(now),
  'profiles/index.html': renderProfiles(now)
};

let stale = false;
for (const [path, html] of Object.entries(outputs)) {
  if (/\{\{\w+\}\}/.test(html)) throw new Error(`${path} still has an unfilled placeholder`);
  const full = join(root, path);
  if (checkOnly) {
    // The footer year changes on its own, so it should not count as out of date.
    const normalize = (text) => text.replace(/\r\n/g, '\n')
      .replace(/(id="current-year">)\d{4}/, '$1YEAR');
    const current = existsSync(full) ? normalize(readFileSync(full, 'utf8')) : '';
    if (current !== normalize(html)) {
      console.error(`${path} is out of date. Run: node scripts/build.mjs`);
      stale = true;
    }
  } else {
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, html, 'utf8');
    console.log(`wrote ${path}`);
  }
}
if (stale) process.exit(1);
