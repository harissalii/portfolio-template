(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // Analytics, error log and Core Web Vitals. No cookies, no identifiers.
  const report = (type, name, value) => {
    navigator.sendBeacon?.('/api/collect', JSON.stringify({ type, name, value, path: location.pathname }));
  };
  addEventListener('error', (e) => { if (e.message) report('error', e.message); });
  addEventListener('unhandledrejection', (e) => report('error', String(e.reason)));
  document.addEventListener('click', (e) => { const el = e.target.closest('[data-track]'); if (el) report('click', el.dataset.track); });
  const vitals = {};
  const observe = (type, fn, extra) => {
    try { new PerformanceObserver((list) => list.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch { /* unsupported */ }
  };
  observe('largest-contentful-paint', (e) => { vitals.LCP = e.startTime; });
  observe('layout-shift', (e) => { if (!e.hadRecentInput) vitals.CLS = (vitals.CLS || 0) + e.value; });
  observe('event', (e) => { if (e.interactionId) vitals.INP = Math.max(vitals.INP || 0, e.duration); }, { durationThreshold: 40 });
  addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    for (const [name, value] of Object.entries(vitals)) { report('vital', name, Math.round(value * 1000) / 1000); delete vitals[name]; }
  });

  // Theme
  const theme = $('.theme-btn');
  // Three looks: red (default), red with blue, and pink with white. The button names the next one.
  const looks = ['', 'spidey', 'white'];
  const names = ['Red theme', 'Blue theme', 'Pink theme'];
  const nextLook = () => (looks.indexOf(document.documentElement.dataset.theme || '') + 1) % looks.length;
  const paintTheme = () => { theme.textContent = names[nextLook()]; };
  theme.addEventListener('click', () => {
    const look = looks[nextLook()];
    document.documentElement.dataset.theme = look;
    try { localStorage.setItem('theme', look || 'red'); } catch { /* storage blocked */ }
    paintTheme();
    dispatchEvent(new Event('resize'));
  });
  paintTheme();

  // Mobile menu
  const menuBtn = $('.menu-btn');
  const menu = $('#menu');
  const setMenu = (open) => { menu.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', open); menuBtn.textContent = open ? 'Close' : 'Menu'; };
  menuBtn.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.classList.contains('open')) { setMenu(false); menuBtn.focus(); } });

  // Image skeletons and failures
  $$('.media img').forEach((img) => {
    const box = img.parentElement;
    const done = () => box.classList.remove('loading');
    const fail = () => { done(); img.hidden = true; $('.media-fallback', box).hidden = false; };
    if (img.complete) { if (!img.naturalWidth) fail(); return; }
    box.classList.add('loading');
    img.addEventListener('load', done);
    img.addEventListener('error', fail);
  });

  // Project search, filter and load more
  const grid = $('.grid');
  if (grid) {
    const cards = $$('.card', grid);
    const q = $('#q');
    const more = $('.more');
    let tag = '';
    let limit = 9;
    const render = () => {
      const term = q.value.trim().toLowerCase();
      const found = cards.filter((c) => (!tag || c.dataset.tags.split('|').includes(tag)) && c.dataset.text.includes(term));
      cards.forEach((c) => { c.hidden = true; });
      found.slice(0, limit).forEach((c) => { c.hidden = false; });
      more.hidden = found.length <= limit;
      $('.empty').hidden = found.length > 0;
      $('.count').textContent = term || tag ? `${found.length} of ${cards.length} projects` : '';
    };
    const chips = $$('.chips button');
    const choose = (value) => { tag = value; limit = 9; chips.forEach((b) => b.setAttribute('aria-pressed', b.dataset.tag === value)); render(); };
    let timer;
    q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { limit = 9; render(); }, 300); });
    chips.forEach((b) => b.addEventListener('click', () => choose(b.dataset.tag)));
    $('#reset')?.addEventListener('click', () => { q.value = ''; choose(''); q.focus(); });
    more.addEventListener('click', () => { const next = limit; limit += 9; render(); $$('.card:not([hidden]) h3 a', grid)[next]?.focus(); });
    if (cards.length) { $('.filters').hidden = false; render(); }
  }

  // Contact form: show success at once, undo it if sending fails
  const form = $('#contact-form');
  if (form) {
    const sent = $('.sent');
    const toast = $('.toast');
    const error = $('.form-error');
    let last = { key: '', id: '' };
    if (form.dataset.sitekey) {
      $('.captcha').className = 'captcha cf-turnstile';
      $('.cf-turnstile').dataset.sitekey = form.dataset.sitekey;
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
      document.head.append(script);
    }
    $('button', toast).addEventListener('click', () => form.requestSubmit());
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      toast.hidden = true;
      const data = Object.fromEntries(new FormData(form));
      const bad = !data.name.trim() ? ['name', 'Enter your name.']
        : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim()) ? ['email', 'Enter a valid email address.']
          : data.message.trim().length < 10 ? ['message', 'Write at least 10 characters.'] : null;
      $$('[aria-invalid]', form).forEach((el) => el.removeAttribute('aria-invalid'));
      error.textContent = bad ? bad[1] : '';
      if (bad) { form.elements[bad[0]].setAttribute('aria-invalid', 'true'); form.elements[bad[0]].focus(); return; }
      const key = JSON.stringify([data.name, data.email, data.message]);
      if (key !== last.key) last = { key, id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}` };
      form.hidden = true;
      sent.hidden = false;
      sent.focus({ preventScroll: true });
      try {
        const res = await fetch(form.action, {
          method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ...data, id: last.id, token: data['cf-turnstile-response'] }),
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Your message could not be sent.');
        form.reset();
        last = { key: '', id: '' };
      } catch (err) {
        sent.hidden = true;
        form.hidden = false;
        $('p', toast).textContent = err.name === 'TimeoutError' || err.name === 'TypeError'
          ? 'No answer from the server. Check your connection.' : err.message;
        toast.hidden = false;
        window.turnstile?.reset();
      }
    });
  }

  // ---------- web theme ----------
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  // The device setting wins until the visitor asks for motion with the button.
  const moving = () => root.dataset.motion === 'on' || (!reduced.matches && root.dataset.motion !== 'off');

  const motionBtn = $('.motion-btn');
  const paintMotion = () => { motionBtn.textContent = moving() ? 'Pause motion' : 'Play motion'; };
  motionBtn.addEventListener('click', () => {
    const off = moving();
    root.dataset.motion = off ? 'off' : 'on';
    try { localStorage.setItem('motion', off ? 'off' : 'on'); } catch { /* storage blocked */ }
    paintMotion();
    dispatchEvent(new Event('motionchange'));
  });
  paintMotion();

  // Glass highlight and card tilt follow the pointer
  document.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('.glass');
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    el.style.setProperty('--mx', `${x}px`);
    el.style.setProperty('--my', `${y}px`);
    if (el.classList.contains('card') && moving() && e.pointerType === 'mouse') {
      el.style.setProperty('--ry', `${(x / r.width - 0.5) * 8}deg`);
      el.style.setProperty('--rx', `${(0.5 - y / r.height) * 8}deg`);
    }
  }, { passive: true });
  $$('.card').forEach((c) => c.addEventListener('pointerleave', () => { c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg'); }));

  // Side spiders lower themselves as you scroll
  const scrolled = () => root.style.setProperty('--scroll', (scrollY / Math.max(1, root.scrollHeight - innerHeight)).toFixed(3));
  addEventListener('scroll', () => { if (moving()) scrolled(); }, { passive: true });

  const seen = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) e.target.classList.add('seen'); }), { threshold: 0.05 });
  $$('section').forEach((s) => seen.observe(s));

  // Choose a thread
  const picks = $$('[data-pick]');
  const choosePick = (n) => {
    picks.forEach((p) => p.setAttribute('aria-pressed', p.dataset.pick === n));
    $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== n; });
  };
  picks.forEach((p) => p.addEventListener('click', () => choosePick(p.dataset.pick)));
  if (picks.length) choosePick('0');

  // Clock and calendar in the owner's time zone
  const clock = $('.clock');
  if (clock) {
    const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: clock.dataset.zone, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    let drawnDay = '';
    const tick = () => {
      const p = Object.fromEntries(fmt.formatToParts(new Date()).map((x) => [x.type, x.value]));
      $('.digital').textContent = `${p.hour}:${p.minute}:${p.second}`;
      [['.hh', (p.hour % 12) * 30 + p.minute / 2], ['.mh', p.minute * 6], ['.sh', p.second * 6]]
        .forEach(([cls, deg]) => $(cls, clock).setAttribute('transform', `rotate(${deg} 50 50)`));
      const key = `${p.year}-${p.month}-${p.day}`;
      if (key === drawnDay) return;
      drawnDay = key;
      const year = +p.year, month = +p.month - 1, today = +p.day;
      $('.month').textContent = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(year, month, 1));
      const lead = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
      const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      const body = $('.calendar tbody');
      body.textContent = '';
      let row;
      for (let i = 0; i < Math.ceil((lead + days) / 7) * 7; i++) {
        if (i % 7 === 0) row = body.insertRow();
        const cell = row.insertCell();
        const d = i - lead + 1;
        if (d < 1 || d > days) continue;
        cell.textContent = d;
        if (d === today) cell.setAttribute('aria-current', 'date');
      }
    };
    tick();
    setInterval(tick, 1000);
  }

  // Quote lines
  const quote = $('.quote');
  if (quote) {
    const lines = JSON.parse(quote.dataset.quotes);
    let i = 0;
    const next = () => { i = (i + 1) % lines.length; $('blockquote', quote).textContent = lines[i]; };
    $('button', quote).addEventListener('click', next);
  }

  // Hero: a spider web that ripples like water. A tiny wave simulation runs over the web's knots.
  const canvas = $('.web');
  if (canvas) {
    const ctx = canvas.getContext('2d');
    const SPOKES = 20, RINGS = 11;
    const height = new Float32Array(SPOKES * RINGS), speed = new Float32Array(SPOKES * RINGS);
    const jitter = Array.from({ length: SPOKES }, (_, s) => Math.sin(s * 12.9) * 0.09);
    let w, h, cx, cy, step, one, two, ink, visible = true, frame = 0, last = 0, drip = 0;
    const id = (r, s) => r * SPOKES + ((s + SPOKES) % SPOKES);
    const point = (r, s) => {
      const k = (s + SPOKES) % SPOKES;
      const angle = (k / SPOKES) * Math.PI * 2 + jitter[k];
      const radius = (r + 1) * step * (1 + jitter[(k + r) % SPOKES] * 0.5) + height[id(r, k)];
      return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
    };
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1.2;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      for (let s = 0; s < SPOKES; s++) {
        ctx.moveTo(cx, cy);
        for (let r = 0; r < RINGS; r++) ctx.lineTo(...point(r, s));
      }
      for (let r = 0; r < RINGS; r++) {
        for (let s = 0; s < SPOKES; s++) {
          const a = point(r, s), b = point(r, s + 1);
          ctx.moveTo(...a);
          // each strand sags toward the middle
          ctx.quadraticCurveTo((a[0] + b[0]) / 2 * 0.9 + cx * 0.1, (a[1] + b[1]) / 2 * 0.9 + cy * 0.1, ...b);
        }
      }
      ctx.strokeStyle = one;
      ctx.stroke();
      ctx.translate(3, 2);
      ctx.strokeStyle = two;
      ctx.stroke();
      ctx.translate(-3, -2);
      ctx.fillStyle = ink;
      for (let r = 0; r < RINGS; r++) {
        for (let s = 0; s < SPOKES; s++) {
          const lift = Math.abs(height[id(r, s)]);
          if (lift < 1.5) continue;
          ctx.globalAlpha = Math.min(0.9, lift / 10);
          ctx.beginPath();
          ctx.arc(...point(r, s), Math.min(4, 1 + lift / 5), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };
    const wave = () => {
      for (let r = 0; r < RINGS; r++) {
        for (let s = 0; s < SPOKES; s++) {
          const i = id(r, s);
          const around = (height[id(r, s - 1)] + height[id(r, s + 1)] + height[id(Math.max(0, r - 1), s)] + height[id(Math.min(RINGS - 1, r + 1), s)]) / 4;
          speed[i] = (speed[i] + (around - height[i]) * 0.35 - height[i] * 0.02) * 0.94;
        }
      }
      for (let i = 0; i < height.length; i++) height[i] += speed[i];
    };
    const size = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const wide = w >= 1024;
      cx = wide ? w * 0.72 : w * 0.5;
      cy = wide ? h * 0.42 : h * 0.7;
      step = Math.max(w, h) / (RINGS * 1.35);
      const css = getComputedStyle(canvas);
      one = css.getPropertyValue('--strand-one').trim(); two = css.getPropertyValue('--strand-two').trim(); ink = css.getPropertyValue('--strand-dew').trim();
      draw();
    };
    const tick = (now) => {
      frame = 0;
      if (now - last > 32) {
        last = now;
        if (now > drip) { drip = now + 1400; speed[id(1 + Math.floor(Math.random() * 6), Math.floor(Math.random() * SPOKES))] += 9; }
        wave();
        draw();
      }
      play();
    };
    const play = () => { if (!frame && visible && moving()) frame = requestAnimationFrame(tick); };
    canvas.parentElement.addEventListener('pointermove', (e) => {
      if (!moving()) return;
      const box = canvas.getBoundingClientRect();
      const x = e.clientX - box.left - cx, y = e.clientY - box.top - cy;
      const r = Math.round(Math.hypot(x, y) / step) - 1;
      const s = Math.round((Math.atan2(y, x) / (Math.PI * 2)) * SPOKES);
      if (r >= 0 && r < RINGS) speed[id(r, s)] += 1.6;
    }, { passive: true });
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; play(); }).observe(canvas);
    addEventListener('resize', size);
    addEventListener('motionchange', play);
    size();
    document.fonts?.ready.then(size);
    play();
  }
})();
