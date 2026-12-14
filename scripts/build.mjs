// Renders data/profile.json into static HTML so the content is in the served page, not fetched in the browser.
// Usage: node scripts/build.mjs            write index.html, profiles/index.html and sitemap.xml
//        node scripts/build.mjs --check    exit 1 if the generated files are out of date
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readText = (path) => readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n');
const checkOnly = process.argv.includes('--check');
const now = new Date();

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Same algorithm as main.js: sum each job as years/months/days, then carry 30 days into a month.
const parseDay = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};

function diffYMD(start, end) {
  let years = end.getFullYear() - start.getFullYear();
  let months = end.getMonth() - start.getMonth();
  let days = end.getDate() - start.getDate();
  if (days < 0) {
    months -= 1;
    days += new Date(end.getFullYear(), end.getMonth(), 0).getDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years, months, days };
}

function totalExperience(jobs) {
  const total = { years: 0, months: 0, days: 0 };
  for (const job of jobs) {
    const diff = diffYMD(parseDay(job.start), job.end ? parseDay(job.end) : now);
    total.years += diff.years;
    total.months += diff.months;
    total.days += diff.days;
  }
  while (total.days >= 30) {
    total.months += 1;
    total.days -= 30;
  }
  while (total.months >= 12) {
    total.years += 1;
    total.months -= 12;
  }
  return total;
}

// "{years}" in any string of the JSON becomes the whole years of experience.
const rawData = readText('data/profile.json');
const years = totalExperience(JSON.parse(rawData).experience).years;
const data = JSON.parse(rawData, (_key, value) =>
  typeof value === 'string' ? value.replaceAll('{years}', String(years)) : value);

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

// A placeholder alone on its line takes its indentation (empty value removes the line);
// one inside a line is replaced as-is.
function fill(template, values) {
  const lookup = (key) => {
    if (!(key in values)) throw new Error(`No value for {{${key}}}`);
    return values[key];
  };
  return template
    .replace(/^([ \t]*)\{\{(\w+)\}\}[ \t]*$(\n?)/gm, (_, pad, key, newline) => {
      const value = lookup(key);
      if (value === '') return '';
      return value.split('\n').map((line) => (line ? pad + line : line)).join('\n') + newline;
    })
    .replace(/\{\{(\w+)\}\}/g, (_, key) => lookup(key));
}

const stamp = {
  updatedISO: now.toISOString(),
  updatedText: `${new Intl.DateTimeFormat('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata'
  }).format(now)} IST`,
  updatedAgo: 'just now'
};

function jsonLd() {
  const { site, person, links, knowsAbout, education, blog } = data;
  const personId = `${site.url}#person`;
  const graph = [
    {
      '@type': 'WebSite',
      '@id': `${site.url}#website`,
      url: site.url,
      name: site.name,
      inLanguage: 'en',
      publisher: { '@id': personId }
    },
    {
      '@type': 'ProfilePage',
      '@id': `${site.url}#profile`,
      url: site.url,
      name: site.title,
      dateModified: stamp.updatedISO,
      isPartOf: { '@id': `${site.url}#website` },
      mainEntity: { '@id': personId }
    },
    {
      '@type': 'Person',
      '@id': personId,
      name: site.name,
      givenName: person.firstName,
      familyName: person.lastName,
      url: site.url,
      image: site.ogImage,
      jobTitle: person.jobTitle,
      description: person.description,
      email: person.email,
      telephone: person.phoneIntl,
      worksFor: { '@type': 'Organization', name: person.employer },
      hasOccupation: {
        '@type': 'Occupation',
        name: person.occupation,
        occupationLocation: { '@type': 'City', name: person.city },
        skills: knowsAbout.join(', ')
      },
      alumniOf: education.map((item) => ({ '@type': item.schemaType, name: item.org })),
      address: { '@type': 'PostalAddress', addressLocality: person.city, addressCountry: person.country },
      knowsAbout,
      sameAs: Object.values(links).map((item) => item.url)
    }
  ];
  // Only describe the blog once it exists, so search engines are not pointed at a dead address.
  if (blog.live) {
    graph.push({
      '@type': 'Blog',
      '@id': `${blog.url}/#blog`,
      url: blog.url,
      name: blog.name,
      author: { '@id': personId }
    });
  }
  // "<" is escaped so no string in the data can close the script element.
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }, null, 2).replace(/</g, '\\u003c');
}

function renderIndex() {
  const { site, person, links, hero, about, experience, skills, writing, education, contact, blog } = data;

  const heroActions = [
    `<li><a class="primary" href="${esc(person.resume.file)}" download="${esc(person.resume.downloadName)}">Download resume (PDF)</a></li>`,
    `<li><a href="mailto:${esc(person.email)}">${esc(person.email)}</a></li>`,
    ...hero.links.map((key) => `<li>${link(links[key].url, links[key].label, true)}</li>`)
  ].join('\n');

  const experienceFallback = `${years}+ years`;
  const terminal = hero.terminal.map(({ cmd, out }) => {
    const shown = esc(out).replace('{experience}', `<span class="js-experience">${experienceFallback}</span>`);
    return `<span class="prompt">~/${esc(person.firstName.toLowerCase())} $</span> ${esc(cmd)}\n<span class="out">${shown}</span>`;
  }).join('\n');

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
    ...stamp,
    title: esc(site.title),
    description: esc(site.description),
    shareDescription: esc(site.shareDescription),
    name: esc(site.name),
    firstName: esc(person.firstName),
    lastName: esc(person.lastName),
    shortName: esc(site.shortName),
    url: esc(site.url),
    repoUrl: esc(site.repo),
    ogImage: esc(site.ogImage),
    ogImageAlt: esc(site.ogImageAlt),
    googleVerification: esc(site.googleSiteVerification),
    cssVersion: fileVersion('style.css'),
    jsVersion: fileVersion('main.js'),
    jsonld: jsonLd(),
    navBlog: blog.live ? `<li><a href="${esc(blog.url)}" target="_blank" rel="noopener">Blog</a></li>` : '',
    portraitSrc: esc(person.portrait.src),
    portraitAlt: esc(person.portrait.alt),
    roleLine: esc(`${person.role}, ${person.city}`),
    lede: inline(hero.lede),
    heroActions,
    terminal,
    periods: esc(JSON.stringify(periods)),
    experienceYears: experienceFallback,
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

function renderProfiles() {
  const { site, person, profiles } = data;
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
    ...stamp,
    title: esc(profiles.title),
    description: esc(profiles.description),
    shareDescription: esc(profiles.shareDescription),
    name: esc(site.name),
    shortName: esc(site.shortName),
    pageUrl: esc(`${site.url}profiles/`),
    repoUrl: esc(site.repo),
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

// A plain-text summary for AI assistants (llms.txt convention).
function renderLlms() {
  const { site, person, links, skills } = data;
  return [
    `# ${site.name}`,
    '',
    `> ${person.description}`,
    '',
    `Based in ${person.locationText}. Currently ${person.jobTitle} at ${person.employer}.`,
    '',
    '## Pages',
    `- [Home](${site.url}): about, results, experience, skills, contact`,
    `- [Profiles and links](${site.url}profiles/): GitHub, LinkedIn, LeetCode and other profiles`,
    '',
    '## Skills',
    ...skills.map((row) => `- ${row.group}: ${row.items.join(', ')}`),
    '',
    '## Contact',
    `- Email: ${person.email}`,
    ...Object.values(links).map((item) => `- ${item.label}: ${item.url}`),
    ''
  ].join('\n');
}

function renderSitemap() {
  const lastmod = now.toISOString().slice(0, 10);
  const entry = (path, priority) =>
    `  <url>\n    <loc>${data.site.url}${path}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <priority>${priority}</priority>\n  </url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entry('', '1.0')}\n${entry('profiles/', '0.5')}\n</urlset>\n`;
}

const outputs = {
  'index.html': renderIndex(),
  'profiles/index.html': renderProfiles(),
  'sitemap.xml': renderSitemap(),
  'llms.txt': renderLlms()
};

// The build time, footer year and sitemap date change on every run, so they do not count as out of date.
const normalize = (text) => text.replace(/\r\n/g, '\n')
  .replace(/(id="current-year">)\d{4}/, '$1YEAR')
  .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, 'STAMP')
  .replace(/(<time[^>]*>)[^<]*(<\/time>)/g, '$1TIME$2')
  .replace(/(<lastmod>)[^<]*(<\/lastmod>)/g, '$1DATE$2');

let stale = false;
for (const [path, content] of Object.entries(outputs)) {
  if (/\{\{\w+\}\}/.test(content)) throw new Error(`${path} still has an unfilled placeholder`);
  const full = join(root, path);
  if (checkOnly) {
    const current = existsSync(full) ? normalize(readFileSync(full, 'utf8')) : '';
    if (current !== normalize(content)) {
      console.error(`${path} is out of date. Run: node scripts/build.mjs`);
      stale = true;
    }
  } else {
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content, 'utf8');
    console.log(`wrote ${path}`);
  }
}
if (stale) process.exit(1);
