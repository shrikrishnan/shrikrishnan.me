const toggle = document.getElementById('theme-toggle');

function syncToggleLabel() {
  const isDark = document.documentElement.dataset.theme === 'dark';
  toggle.textContent = isDark ? 'Light' : 'Dark';
  toggle.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
}

toggle.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('theme', next); } catch (e) { /* storage blocked */ }
  syncToggleLabel();
});
syncToggleLabel();

// Experience counter. The jobs come from data/profile.json via body[data-periods];
// scripts/build.mjs uses the same algorithm for the static text.
function parseDay(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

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

function totalExperience(periods) {
  const total = { years: 0, months: 0, days: 0 };
  const today = new Date();
  for (const p of periods) {
    const diff = diffYMD(parseDay(p.start), p.end ? parseDay(p.end) : today);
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

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function updateExperience() {
  const nodes = document.querySelectorAll('.js-experience');
  if (!nodes.length || !document.body.dataset.periods) return;
  const t = totalExperience(JSON.parse(document.body.dataset.periods));
  const text = `${plural(t.years, 'year')}, ${plural(t.months, 'month')}, ${plural(t.days, 'day')}`;
  nodes.forEach((node) => { node.textContent = text; });
}

updateExperience();
setInterval(updateExperience, 60 * 60 * 1000);

// "Last updated" is the time of the last build, stamped into <time datetime>.
function timeAgo(diffMs) {
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${plural(minutes, 'minute')} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${plural(hours, 'hour')} ago`;
  return `${plural(Math.floor(hours / 24), 'day')} ago`;
}

function updateLastUpdated() {
  const dateEl = document.getElementById('last-updated');
  const agoEl = document.getElementById('last-updated-ago');
  if (!dateEl || !agoEl) return;
  const when = new Date(dateEl.getAttribute('datetime'));
  if (Number.isNaN(when.getTime())) return;
  dateEl.textContent = when.toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
  agoEl.textContent = timeAgo(Math.max(0, Date.now() - when.getTime()));
}

updateLastUpdated();
setInterval(updateLastUpdated, 60 * 1000);

document.getElementById('current-year').textContent = new Date().getFullYear();
