// Play page. Static content is already in the HTML; this adds the game layer on top.
// totalExperience() comes from ../main.js (same algorithm as the home page and the build script).
(() => {
  const dataEl = document.getElementById('play-data');
  if (!dataEl) return;

  const data = JSON.parse(dataEl.textContent);
  const body = document.body;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const pad4 = (n) => String(n).padStart(4, '0');

  const KEY = 'play.v1';
  const { achievement: ACH_POINTS, skill: SKILL_POINTS } = data.points;
  const achIds = data.achievements.map((item) => item.id);
  const skillNames = data.skills.map((item) => item.name);
  const maxScore = achIds.length * ACH_POINTS + skillNames.length * SKILL_POINTS;

  let state = { started: false, opened: [], skills: [], cheat: false };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && typeof saved === 'object') {
      state = {
        started: saved.started === true,
        opened: Array.isArray(saved.opened) ? saved.opened.filter((id) => achIds.includes(id)) : [],
        skills: Array.isArray(saved.skills) ? saved.skills.filter((name) => skillNames.includes(name)) : [],
        cheat: saved.cheat === true
      };
    }
  } catch (e) { /* storage blocked or corrupt: start fresh */ }

  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage blocked */ }
  };

  const score = () => state.opened.length * ACH_POINTS + state.skills.length * SKILL_POINTS;

  function rank() {
    if (state.cheat) return 'Cheat-code user';
    const share = score() / maxScore;
    if (share >= 1) return 'Completionist';
    if (share >= 0.6) return 'Veteran';
    if (share >= 0.2) return 'Explorer';
    return 'Rookie';
  }

  // Level and XP follow the real career dates, like the README card.
  const career = totalExperience(data.jobs);
  const xpPct = Math.min(100, Math.round(((career.months * 30 + career.days) / 365) * 100));
  const setText = (selector, value) => $$(selector).forEach((el) => { el.textContent = value; });
  setText('[data-hud-level], [data-hex-level]', String(career.years));
  setText('[data-sheet-next]', String(career.years + 1));
  setText('[data-sheet-pct]', String(xpPct));
  setText('[data-sheet-playtime]', `${career.years}y ${career.months}m`);
  $$('[data-hud-xp], [data-sheet-xp]').forEach((el) => el.style.setProperty('--pct', `${xpPct}%`));

  // Skills: years of use per skill, from the jobs whose stack lists it.
  function skillInfo(skill) {
    const used = data.jobs.filter((job) => job.stack.some((item) => skill.match.includes(item)));
    const t = totalExperience(used);
    return {
      years: Math.round((t.years + t.months / 12 + t.days / 365) * 10) / 10,
      span: `${t.years}y ${t.months}m`,
      companies: used.map((job) => job.company)
    };
  }

  const skillEls = $$('.skill');
  const detail = $('#skill-detail');
  skillEls.forEach((el) => {
    const skill = data.skills.find((item) => item.name === el.dataset.skill);
    if (!skill) return;
    const info = skillInfo(skill);
    $$('.slots i', el).forEach((slot, k) => {
      slot.style.setProperty('--fill', Math.max(0, Math.min(1, info.years - k)).toFixed(2));
    });
    $('.skill-years', el).textContent = `${info.years.toFixed(1)} yrs`;
    el.dataset.detail = `${skill.name}: ${info.span} of hands-on use at ${info.companies.join(', ')}.`;
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
  });

  // Toast
  const toastEl = $('#toast');
  let toastTimer;
  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  // Rendering
  const achEls = $$('.ach[data-id]');
  achEls.forEach((el) => {
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
  });

  function render() {
    $('[data-hud-score]').textContent = pad4(score());
    $('[data-hud-unlocked]').textContent = String(state.opened.length);
    $('#final-score').textContent = pad4(score());
    $('#final-rank').textContent = rank();
    achEls.forEach((el) => {
      const open = state.opened.includes(el.dataset.id);
      el.classList.toggle('is-open', open);
      el.setAttribute('aria-pressed', String(open));
    });
    skillEls.forEach((el) => {
      el.setAttribute('aria-pressed', String(el.classList.contains('is-selected')));
    });
  }

  function openAchievement(id, quiet) {
    if (state.opened.includes(id)) return;
    state.opened.push(id);
    save();
    render();
    const el = achEls.find((item) => item.dataset.id === id);
    if (el && !reduceMotion) {
      el.classList.add('just-opened');
      setTimeout(() => el.classList.remove('just-opened'), 600);
    }
    if (!quiet) {
      const title = data.achievements.find((item) => item.id === id).title;
      toast(`+${ACH_POINTS} · ${title} unlocked`);
    }
  }

  function inspectSkill(el) {
    skillEls.forEach((item) => item.classList.toggle('is-selected', item === el));
    detail.textContent = el.dataset.detail;
    const name = el.dataset.skill;
    if (!state.skills.includes(name)) {
      state.skills.push(name);
      save();
      toast(`+${SKILL_POINTS} · ${name} inspected`);
    }
    render();
  }

  const onActivate = (el, handler) => {
    el.addEventListener('click', handler);
    el.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        handler();
      }
    });
  };

  achEls.forEach((el) => onActivate(el, () => openAchievement(el.dataset.id)));
  skillEls.forEach((el) => onActivate(el, () => inspectSkill(el)));

  // Konami code: opens every achievement.
  const konami = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  let konamiAt = 0;
  document.addEventListener('keydown', (event) => {
    if (!body.classList.contains('is-playing')) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    konamiAt = key === konami[konamiAt] ? konamiAt + 1 : (key === konami[0] ? 1 : 0);
    if (konamiAt === konami.length) {
      konamiAt = 0;
      state.cheat = true;
      achIds.forEach((id) => openAchievement(id, true));
      save();
      render();
      toast('Konami code accepted: everything unlocked');
    }
  });

  // Start screen
  const startEl = $('#start');
  const startBtn = $('#start-btn');
  const gated = $$('.site-header, main, .site-footer');

  function setGated(on) {
    gated.forEach((el) => { el.inert = on; });
  }

  function enter(focusHeading) {
    state.started = true;
    save();
    startEl.hidden = true;
    setGated(false);
    body.classList.add('is-playing');
    if (focusHeading) {
      const heading = $('#top h1');
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  startBtn.addEventListener('click', () => enter(true));

  $('#reset').addEventListener('click', () => {
    state = { started: false, opened: [], skills: [], cheat: false };
    save();
    skillEls.forEach((el) => el.classList.remove('is-selected'));
    detail.textContent = 'Pick a skill to see where I used it.';
    render();
    body.classList.remove('is-playing');
    startEl.hidden = false;
    setGated(true);
    startBtn.focus();
    window.scrollTo(0, 0);
  });

  render();
  if (state.started) {
    enter(false);
  } else {
    setGated(true);
    startBtn.focus();
  }

  // Arcade countdown when the last scene scrolls into view.
  const countEl = $('#count');
  if (countEl) {
    if (reduceMotion || !('IntersectionObserver' in window)) {
      countEl.remove();
    } else {
      let ran = false;
      const observer = new IntersectionObserver((entries) => {
        if (ran || !body.classList.contains('is-playing') || !entries.some((entry) => entry.isIntersecting)) return;
        ran = true;
        observer.disconnect();
        let n = 9;
        const timer = setInterval(() => {
          n -= 1;
          countEl.textContent = String(Math.max(n, 0));
          if (n <= 0) clearInterval(timer);
        }, 1000);
      }, { threshold: 0.6 });
      observer.observe($('#continue'));
    }
  }

  // Wordsmith: count the posts in the blog feed (blogs.shrikrishnan.me allows cross-origin reads).
  async function loadPosts() {
    const card = $('[data-live="posts"]');
    if (!card || !data.posts.feed) return;
    try {
      const response = await fetch(data.posts.feed, { credentials: 'omit' });
      if (!response.ok) return;
      const feed = new DOMParser().parseFromString(await response.text(), 'text/xml');
      const count = feed.querySelectorAll('item').length;
      const shown = Math.min(count, data.posts.goal);
      $('[data-posts-bar]', card).style.setProperty('--pct', `${(shown / data.posts.goal) * 100}%`);
      $('[data-posts-count]', card).textContent = `${shown}/${data.posts.goal}`;
      if (count >= data.posts.goal) $('.ach-tag', card).textContent = 'Unlocked';
    } catch (e) { /* offline or blocked: keep the static card */ }
  }
  loadPosts();
})();
