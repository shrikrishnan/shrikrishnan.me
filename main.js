const toggle = document.getElementById('theme-toggle');

function syncToggleLabel() {
  const isDark = document.documentElement.dataset.theme === 'dark';
  toggle.textContent = isDark ? 'Light' : 'Dark';
}

toggle.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('theme', next); } catch (e) { /* storage blocked */ }
  syncToggleLabel();
});
syncToggleLabel();

// The employment periods come from data/profile.json via the data-periods attribute.
function monthsBetween(start, end) {
  let months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
  if (end.getDate() < start.getDate()) months -= 1;
  return months;
}

function updateExperience() {
  const el = document.getElementById('experience-timer');
  if (!el || !el.dataset.periods) return;
  const periods = JSON.parse(el.dataset.periods);
  const now = new Date();
  const total = periods.reduce(
    (sum, p) => sum + monthsBetween(new Date(p.start), p.end ? new Date(p.end) : now),
    0
  );
  const years = Math.floor(total / 12);
  const months = total % 12;
  el.textContent = months ? `${years} years ${months} months` : `${years} years`;
}

updateExperience();

document.getElementById('current-year').textContent = new Date().getFullYear();
