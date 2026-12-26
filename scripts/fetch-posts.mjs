// Reads the blog feed and writes the newest posts to data/posts.json. scripts/build.mjs turns that file into the "Latest posts" list.
// Usage: node scripts/fetch-posts.mjs
// A failed fetch, or a feed without usable posts, stops with an error and leaves the old list in place.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FEED = 'https://blogs.shrikrishnan.me/rss.xml';
const POST_PREFIX = 'https://blogs.shrikrishnan.me/posts/';
const LIMIT = 6;
const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'posts.json');

const decode = (text) => text
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&#(?:39|x27);/g, "'")
  .replace(/&amp;/g, '&');

const field = (xml, tag) => {
  const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return match ? decode(match[1]).trim() : '';
};

const response = await fetch(FEED, { headers: { accept: 'application/xml' } });
if (!response.ok) throw new Error(`The feed answered ${response.status}`);
const xml = await response.text();

const posts = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
  .map(([, item]) => {
    const published = new Date(field(item, 'pubDate'));
    return {
      title: field(item, 'title'),
      url: field(item, 'link'),
      time: published.valueOf(),
      date: Number.isNaN(published.valueOf()) ? '' : published.toISOString().slice(0, 10)
    };
  })
  // Only links under the blog's own /posts/ path may end up on the page.
  .filter((post) => post.title && post.date && post.url.startsWith(POST_PREFIX))
  .sort((a, b) => b.time - a.time || a.title.localeCompare(b.title))
  .slice(0, LIMIT)
  .map(({ title, url, date }) => ({ title, url, date }));

if (posts.length === 0) throw new Error('The feed has no usable posts, so the old list stays.');

const next = `${JSON.stringify({ posts }, null, 2)}\n`;
const previous = existsSync(target) ? readFileSync(target, 'utf8').replace(/\r\n/g, '\n') : '';
if (next === previous) {
  console.log('The list of posts is unchanged.');
} else {
  writeFileSync(target, next, 'utf8');
  console.log(`Wrote ${posts.length} posts to data/posts.json.`);
}
