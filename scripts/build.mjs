// Renders data/profile.json into static HTML so the content is in the served page, not fetched in the browser.
// Usage: node scripts/build.mjs            write index.html, profiles/index.html, play/index.html and sitemap.xml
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

// The newest blog posts. scripts/fetch-posts.mjs writes the file; without it the page lists the planned topics.
const latestPosts = existsSync(join(root, 'data/posts.json')) ? JSON.parse(readText('data/posts.json')).posts : [];
const postDate = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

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
  const { site, person, links, knowsAbout, education, certifications, blog } = data;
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
      hasCredential: certifications.map((item) => ({
        '@type': 'EducationalOccupationalCredential',
        name: item.name,
        credentialCategory: 'certification',
        recognizedBy: { '@type': 'Organization', name: item.issuer },
        dateCreated: item.issued,
        expires: item.expires,
        url: item.verifyUrl
      })),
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
      author: { '@id': personId },
      ...(latestPosts.length > 0 && {
        blogPost: latestPosts.map((post) => ({
          '@type': 'BlogPosting',
          headline: post.title,
          url: post.url,
          datePublished: post.date
        }))
      })
    });
  }
  // "<" is escaped so no string in the data can close the script element.
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }, null, 2).replace(/</g, '\\u003c');
}

function renderIndex() {
  const { site, person, links, hero, about, experience, skills, writing, education, certifications, contact, blog } = data;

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
    writingLead: `${inline(writing.lead)} ${esc(latestPosts.length > 0 ? writing.latestLabel : writing.upcomingLabel)}`,
    writingTopics: latestPosts.length > 0
      ? latestPosts.map((post) => `<li>${link(post.url, post.title)}<span class="post-date">${postDate(post.date)}</span></li>`).join('\n')
      : writing.topics.map((topic) => `<li>${inline(topic)}</li>`).join('\n'),
    writingOutro: inline(writing.outro),
    education: education.map((item) => `<li><strong>${esc(item.title)}</strong> ${esc(item.text)}</li>`).join('\n'),
    certifications: certifications.map((item) =>
      `<li><strong>${esc(item.name)}</strong> ${esc(item.issuer)}, ${monthLabel(item.issued)}, valid until ${monthLabel(item.expires)}. ${link(item.verifyUrl, 'Verify on Credly')}</li>`).join('\n'),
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

// Icons for the achievement cards (24x24 line icons, stroke styled in play.css).
const PLAY_ICONS = {
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  package: 'M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10',
  database: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6 M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  robot: 'M7 8h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3z M12 8V4 M9 13v1 M15 13v1 M9 17h6',
  shield: 'M12 3 4 6v6c0 5 3.5 8 8 10 4.5-2 8-5 8-10V6z M8.5 12l2.5 2.5L16 9.5',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M2 20c0-3.3 3.1-6 7-6s7 2.7 7 6 M17 4.2a3.5 3.5 0 0 1 0 6.6 M18 14.3c2.3.6 4 2.5 4 4.7',
  pen: 'M4 20l4-1 11-11-3-3L5 16z M14 6l3 3'
};
const SKILL_SLOTS = 8;

function playIcon(name) {
  if (!(name in PLAY_ICONS)) throw new Error(`Unknown play icon: ${name}`);
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${PLAY_ICONS[name]}"/></svg>`;
}

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function hexPoints(cx, cy, r) {
  return Array.from({ length: 6 }, (_, i) => {
    const angle = ((60 * i - 90) * Math.PI) / 180;
    return `${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
}

function renderPlay() {
  const { site, person, links, blog, experience, highlights, skills, play } = data;
  const exp = totalExperience(experience);
  const xpPct = Math.min(100, Math.round(((exp.months * 30 + exp.days) / 365) * 100));

  const achievements = play.achievements.map((item) => {
    const result = highlights[item.highlight];
    if (!result) throw new Error(`play.achievements "${item.title}" points at a missing highlight`);
    return [
      `<li class="ach" data-id="${esc(slug(item.title))}">`,
      `  <span class="medal">${playIcon(item.icon)}</span>`,
      '  <span class="ach-tag"><span class="t-locked">Locked</span><span class="t-open">Unlocked</span></span>',
      `  <h3 class="ach-title">${esc(item.title)}</h3>`,
      `  <p class="ach-text">${esc(result.value)} ${inline(result.label)}</p>`,
      '  <p class="ach-hint">Click to open</p>',
      '</li>'
    ].join('\n');
  });
  achievements.push([
    '<li class="ach ach-live" data-live="posts">',
    `  <span class="medal">${playIcon('pen')}</span>`,
    '  <span class="ach-tag">Locked</span>',
    `  <h3 class="ach-title">${esc(play.wordsmith.title)}</h3>`,
    `  <p class="ach-text">${esc(play.wordsmith.text)}</p>`,
    '  <p class="ach-progress"><span class="bar"><i data-posts-bar style="--pct:0%"></i></span><span class="ach-count" data-posts-count></span></p>',
    '</li>'
  ].join('\n'));

  const skillRows = play.skills.map((skill) => {
    const used = experience.filter((job) => job.stack.some((item) => skill.match.includes(item)));
    if (!used.length) throw new Error(`play.skills "${skill.name}" matches no job stack`);
    const t = totalExperience(used);
    const yrs = Math.round((t.years + t.months / 12 + t.days / 365) * 10) / 10;
    const slots = Array.from({ length: SKILL_SLOTS }, (_, k) =>
      `<i style="--fill:${Math.max(0, Math.min(1, yrs - k)).toFixed(2)}"></i>`).join('');
    return [
      `<li class="skill" data-skill="${esc(skill.name)}">`,
      `  <span class="skill-name">${esc(skill.name)}</span>`,
      `  <span class="slots" aria-hidden="true">${slots}</span>`,
      `  <span class="skill-years">${yrs.toFixed(1)} yrs</span>`,
      `  <span class="skill-where">${esc(used.map((job) => job.company).join(', '))}</span>`,
      '</li>'
    ].join('\n');
  });

  const resumeHref = `../${person.resume.file.replace(/^\.\//, '')}`;
  const contactActions = [
    `<li><a class="primary" href="mailto:${esc(person.email)}">Say hello</a></li>`,
    `<li>${link(links.linkedin.url, links.linkedin.label, true)}</li>`,
    `<li>${link(links.github.url, links.github.label, true)}</li>`,
    `<li><a href="${esc(resumeHref)}" download="${esc(person.resume.downloadName)}">Download resume (PDF)</a></li>`
  ].join('\n');

  const playData = JSON.stringify({
    jobs: experience.map(({ company, start, end, stack }) => ({ company, start, end, stack })),
    skills: play.skills,
    achievements: play.achievements.map(({ title }) => ({ id: slug(title), title })),
    posts: { goal: play.wordsmith.goal, feed: blog.live ? `${blog.url}/rss.xml` : null },
    slots: SKILL_SLOTS,
    points: { achievement: 100, skill: 25 }
  }).replace(/</g, '\\u003c');

  const values = {
    ...stamp,
    title: esc(play.title),
    description: esc(play.description),
    shareDescription: esc(play.shareDescription),
    name: esc(site.name),
    shortName: esc(site.shortName),
    pageUrl: esc(`${site.url}play/`),
    repoUrl: esc(site.repo),
    ogImage: esc(site.ogImage),
    cssVersion: fileVersion('style.css'),
    jsVersion: fileVersion('main.js'),
    playCssVersion: fileVersion('play/play.css'),
    playJsVersion: fileVersion('play/play.js'),
    periods: esc(JSON.stringify(experience.map(({ start, end }) => ({ start, end })))),
    heading: esc(play.heading),
    roleLine: esc(`${person.role}, ${person.city}`),
    lede: inline(play.lede),
    level: String(exp.years),
    nextLevel: String(exp.years + 1),
    xpPct: String(xpPct),
    playtime: `${exp.years}y ${exp.months}m`,
    hexOuter: hexPoints(66, 66, 62),
    hexInner: hexPoints(66, 66, 52),
    class: esc(play.class),
    employerShort: esc(person.employerShort),
    locationText: esc(person.locationText),
    weapon: esc(play.weapon),
    companion: esc(play.companion),
    quests: play.quests
      .map((quest) => `<li><span class="box" aria-hidden="true"></span><span>${inline(quest)}</span><span class="tag">in progress</span></li>`)
      .join('\n'),
    achievements: achievements.join('\n'),
    achCount: String(play.achievements.length),
    skills: skillRows.join('\n'),
    inventory: skills.map((row) => `<div><dt>${esc(row.group)}</dt><dd>${esc(row.items.join(', '))}</dd></div>`).join('\n'),
    contactActions,
    playData,
    year: String(now.getFullYear())
  };
  return fill(readText('templates/play.html'), values);
}

// A plain-text summary for AI assistants (llms.txt convention).
function renderLlms() {
  const { site, person, links, skills, certifications } = data;
  return [
    `# ${site.name}`,
    '',
    `> ${person.description}`,
    '',
    `Based in ${person.locationText}. Currently ${person.jobTitle} at ${person.employer}.`,
    '',
    '## Pages',
    `- [Home](${site.url}): about, results, experience, skills, certifications, contact`,
    `- [Profiles and links](${site.url}profiles/): GitHub, LinkedIn, LeetCode and other profiles`,
    `- [Play](${site.url}play/): the same resume as a small game with achievements and a skill tree`,
    '',
    '## Skills',
    ...skills.map((row) => `- ${row.group}: ${row.items.join(', ')}`),
    '',
    '## Certifications',
    ...certifications.map((item) =>
      `- ${item.name}, ${item.issuer}, ${monthLabel(item.issued)} (valid until ${monthLabel(item.expires)}): ${item.verifyUrl}`),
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
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entry('', '1.0')}\n${entry('profiles/', '0.5')}\n${entry('play/', '0.4')}\n</urlset>\n`;
}

const outputs = {
  'index.html': renderIndex(),
  'profiles/index.html': renderProfiles(),
  'play/index.html': renderPlay(),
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
