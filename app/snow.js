(() => {
  const canvas = document.getElementById('snow-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)') && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const isDark = () => (document.documentElement.getAttribute('data-theme') || 'dark') !== 'light';
  const snowRGB = () => isDark() ? '245,250,255' : '58,126,205';
  const snowRGBSoft = () => isDark() ? '255,255,255' : '88,156,222';

  const dock = document.getElementById('bpMobileNav');
  const capCanvas = document.getElementById('dockSnowCap');
  const capCtx = capCanvas ? capCanvas.getContext('2d') : null;

  const STORAGE_KEY = 'bp_snow_settings';
  const defaults = { amount: 'medium', speed: 'normal', wind: 'normal' };
  function loadSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
      return {
        amount: ['low','medium','high'].includes(raw.amount) ? raw.amount : defaults.amount,
        speed: ['slow','normal','fast'].includes(raw.speed) ? raw.speed : defaults.speed,
        wind: ['off','low','normal','strong'].includes(raw.wind) ? raw.wind : defaults.wind,
      };
    } catch (_) { return { ...defaults }; }
  }
  function saveSettings(v) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(v)); } catch (_) {} }
  let settings = loadSettings();

  const AMOUNT = { low: 0.45, medium: 1, high: 1.8 };
  const SPEED = { slow: 0.65, normal: 1, fast: 1.45 };
  const WIND = { off: 0, low: 0.35, normal: 1, strong: 1.8 };

  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  let w = 0, h = 0, particles = [], last = 0, gust = 0, gustTarget = 0, gustTimer = 0;
  let dockRect = null;
  let capMap = [];
  let capW = 0, capH = 0;
  let snowTex = null;

  function makeSnowTexture() {
    const t = document.createElement('canvas');
    t.width = 96; t.height = 48;
    const g = t.getContext('2d');
    if (!g) return t;
    g.fillStyle = '#eef5fb';
    g.fillRect(0, 0, t.width, t.height);
    for (let i = 0; i < 140; i++) {
      const x = Math.random() * t.width, y = Math.random() * t.height;
      const r = 1 + Math.random() * 5, a = 0.02 + Math.random() * 0.05;
      g.fillStyle = `rgba(120,150,185,${a})`;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 420; i++) {
      const x = Math.random() * t.width, y = Math.random() * t.height;
      const r = 0.4 + Math.random() * 1.6, a = 0.08 + Math.random() * 0.22;
      g.fillStyle = `rgba(255,255,255,${a})`;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * t.width, y = Math.random() * t.height;
      g.fillStyle = `rgba(255,255,255,${0.18 + Math.random() * 0.35})`;
      g.fillRect(x, y, 1, 1);
    }
    return t;
  }

  function rand(min, max) { return Math.random() * (max - min) + min; }
  function speedMul() { return SPEED[settings.speed] || 1; }
  function windMul() { return WIND[settings.wind] ?? 1; }
  function amountMul() { return AMOUNT[settings.amount] || 1; }

  function targetCount() {
    const area = w * h;
    const base = reduce ? 24 : 60;
    const scaled = Math.round((area / 15000) * base * amountMul());
    return Math.max(18, Math.min(reduce ? 50 : 160, scaled));
  }

  function resize() {
    const vv = window.visualViewport;
    const vw = vv && vv.width ? vv.width : 0;
    const vh = vv && vv.height ? vv.height : 0;
    const nw = Math.floor(vw || window.innerWidth || document.documentElement.clientWidth || document.body.clientWidth || screen.width || 0);
    const nh = Math.floor(vh || window.innerHeight || document.documentElement.clientHeight || document.body.clientHeight || screen.height || 0);
    if (nw < 50 || nh < 50) return;
    if (w === nw && h === nh && particles.length) { syncDock(false); return; }
    w = nw; h = nh;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    syncDock(true);
  }

  function syncDock(forceReset) {
    if (!dock) { dockRect = null; return; }
    const r = dock.getBoundingClientRect();
    const visible = r.width > 40 && r.height > 20 && getComputedStyle(dock).display !== 'none';
    dockRect = visible ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } : null;

    if (!capCanvas || !capCtx) return;
    const nextW = dockRect ? Math.max(60, Math.floor(dockRect.width)) : 0; // exactly dock width
    const nextH = 12; // only the very top rim
    if (nextW !== capW || forceReset) {
      capW = nextW; capH = nextH;
      capMap = new Array(Math.max(1, capW)).fill(0);
    } else {
      capH = nextH;
      if (capMap.length !== capW) capMap = new Array(Math.max(1, capW)).fill(0);
    }

    if (dockRect) {
      capCanvas.style.width = capW + 'px';
      capCanvas.style.height = capH + 'px';
      capCanvas.style.left = '0px';
      capCanvas.style.top = -(capH - 2) + 'px';
      capCanvas.width = Math.floor(capW * dpr);
      capCanvas.height = Math.floor(capH * dpr);
      capCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawCap();
    } else {
      capCanvas.style.display = 'none';
    }
  }

  function makeParticle(spawnEdge) {
    const r = Math.random();
    const type = r < 0.78 ? 0 : (r < 0.96 ? 1 : 2);
    const size = type === 0 ? rand(0.7, 1.4) : type === 1 ? rand(1.2, 2.0) : rand(1.8, 2.8);
    const p = {
      type, x: 0, y: 0, size,
      vx: rand(12, 24) * (type === 2 ? 0.75 : 1),
      vy: rand(20, 36) * (type === 2 ? 0.8 : 1),
      sway: rand(0, Math.PI * 2),
      swaySpeed: rand(0.25, 0.8),
      swayAmp: type === 0 ? rand(2, 6) : type === 1 ? rand(4, 8) : rand(2, 5),
      rot: rand(0, Math.PI * 2),
      rotSpeed: rand(-0.5, 0.5),
      alpha: type === 0 ? rand(0.32, 0.68) : type === 1 ? rand(0.24, 0.52) : rand(0.10, 0.18),
    };
    if (spawnEdge === 'top') { p.x = rand(-w * 0.15, w * 1.05); p.y = rand(-30, -6); }
    else if (spawnEdge === 'left') { p.x = rand(-30, -6); p.y = rand(-h * 0.1, h * 0.9); }
    else { p.x = rand(-w * 0.1, w * 1.1); p.y = rand(-h * 0.1, h * 1.1); }
    return p;
  }

  function build() {
    particles = [];
    const count = targetCount();
    for (let i = 0; i < count; i++) particles.push(makeParticle('fill'));
  }

  function adjustParticleCount() {
    const target = targetCount();
    if (particles.length < target) {
      const add = Math.min(target - particles.length, 20);
      for (let i = 0; i < add; i++) particles.push(makeParticle('top'));
    } else if (particles.length > target + 8) {
      particles.length = target;
    }
  }

  function dockHit(p, prevY) {
    if (!dockRect) return false;
    // Only the very top flat edge of the dock (no rounded corners/sides, no outside bounds).
    const topY = dockRect.top;
    const radius = dockRect.height / 2;
    const inset = Math.max(20, Math.ceil(radius + 6)); // keep away from rounded corners
    const withinX = p.x >= dockRect.left + inset && p.x <= dockRect.right - inset;
    if (!withinX) return false;
    const yNow = p.y + p.size * 0.45;
    const yPrev = (typeof prevY === 'number' ? prevY : (p.y - 2)) + p.size * 0.45;
    return yPrev <= topY + 1.2 && yNow >= topY; // every flake crossing top edge lands
  }

  function addToCap(x) {
    if (!dockRect || !capMap.length || !capW) return;
    const localX = Math.round(x - dockRect.left);
    const radius = dockRect.height / 2;
    const inset = Math.max(20, Math.ceil(radius + 6));
    const minI = inset;
    const maxI = capW - inset - 1;
    if (localX < minI || localX > maxI) return;

    // Thin drift on the very top edge only. Every landed flake makes a visible contribution.
    const maxH = 2.8 + (amountMul() - 1) * 1.4; // very small, only top rim
    const spread = 6;
    const gain = 0.16 * (0.75 + amountMul() * 0.35);
    for (let dx = -spread; dx <= spread; dx++) {
      const i = localX + dx;
      if (i < minI || i > maxI) continue;
      const t = 1 - Math.abs(dx) / (spread + 1);
      const jitter = 0.85 + Math.random() * 0.35;
      capMap[i] = Math.min(maxH, capMap[i] + (gain * 0.22 + t * gain) * jitter);
    }
    capMap[localX] = Math.min(maxH, capMap[localX] + 0.08);

    // Gentle settling only when very full, so it can keep growing.
    let sum = 0;
    for (let i = 0; i < capMap.length; i++) sum += capMap[i];
    const limit = Math.max(1, (maxI - minI)) * (0.9 + amountMul() * 0.25);
    if (sum > limit) {
      for (let i = 0; i < capMap.length; i++) capMap[i] *= 0.9988;
    }
    drawCap();
  }

  function drawCap() {
    if (!capCanvas || !capCtx || !capW || !capH) return;
    capCtx.clearRect(0, 0, capW, capH);
    if (!dockRect || !capMap.length) { capCanvas.style.display = 'none'; return; }

    // No stripe/line when there is no snow.
    const radius = (dockRect ? dockRect.height : 72) / 2;
    const inset = Math.max(20, Math.ceil(radius + 6));
    let total = 0;
    for (let i = inset; i < capMap.length - inset; i++) total += capMap[i];
    if (total < 0.08) { capCanvas.style.display = 'none'; return; }

    const sm = new Array(capW).fill(0);
    for (let i = 0; i < capW; i++) {
      let acc = 0, n = 0;
      for (let dx = -2; dx <= 2; dx++) {
        const j = i + dx;
        if (j < 0 || j >= capW) continue;
        const k = dx === 0 ? 3 : (Math.abs(dx) === 1 ? 2 : 1);
        acc += capMap[j] * k; n += k;
      }
      sm[i] = acc / Math.max(1, n);
    }

    const threshold = 0.12;
    const baseY = capH - 1;
    const hAt = (i) => {
      // Hard-keep snow away from rounded corners/sides.
      if (i < inset || i > capW - inset - 1) return 0;
      const edgeDist = Math.min(i - inset, (capW - inset - 1) - i);
      const edge = Math.min(edgeDist / 10, 1);
      return sm[i] * Math.max(0, edge);
    };

    // Build separate mound segments (prevents a line across empty gaps / outside dock).
    const segments = [];
    let cur = null;
    for (let i = inset; i < capW - inset; i++) {
      const hh = hAt(i);
      if (hh > threshold) {
        if (!cur) cur = { left: i, right: i };
        cur.right = i;
      } else if (cur) { segments.push(cur); cur = null; }
    }
    if (cur) segments.push(cur);
    if (!segments.length) { capCanvas.style.display = 'none'; return; }
    capCanvas.style.display = 'block';

    if (!snowTex) snowTex = makeSnowTexture();
    const pat = capCtx.createPattern(snowTex, 'repeat');

    for (const seg of segments) {
      const left = seg.left;
      const right = seg.right;
      capCtx.save();
      capCtx.beginPath();
      capCtx.moveTo(left, baseY);
      for (let i = left; i <= right; i++) capCtx.lineTo(i, baseY - hAt(i));
      capCtx.lineTo(right, baseY);
      capCtx.closePath();

      if (pat) { capCtx.fillStyle = pat; capCtx.fill(); }
      else { capCtx.fillStyle = isDark() ? '#f2f7fc' : '#edf4fb'; capCtx.fill(); }

      capCtx.clip();
      const grad = capCtx.createLinearGradient(0, 0, 0, capH);
      grad.addColorStop(0, 'rgba(255,255,255,0.70)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.14)');
      grad.addColorStop(1, 'rgba(120,150,185,0.10)');
      capCtx.fillStyle = grad;
      capCtx.fillRect(left, 0, Math.max(1, right - left + 1), capH);

      // Texture grains only on the mound.
      capCtx.globalAlpha = isDark() ? 0.22 : 0.18;
      for (let i = left; i <= right; i += 3) {
        const hh = hAt(i);
        if (hh < 0.7) continue;
        const y = baseY - hh + 1 + (i % 2);
        capCtx.fillStyle = 'rgba(255,255,255,0.92)';
        capCtx.fillRect(i, y, 1, 1);
        if (hh > 2.8 && i % 9 === 0) { capCtx.fillStyle = 'rgba(150,175,200,0.35)'; capCtx.fillRect(i + 1, y + 2, 1, 1); }
      }
      capCtx.globalAlpha = 1;
      capCtx.restore();

      // Soft contour only where mound exists.
      capCtx.save();
      capCtx.beginPath();
      let started = false;
      for (let i = left; i <= right; i++) {
        const hh = hAt(i);
        const y = baseY - hh;
        if (hh > threshold) {
          if (!started) { capCtx.moveTo(i, y); started = true; }
          else capCtx.lineTo(i, y);
        } else if (started) { capCtx.moveTo(i, y); started = false; }
      }
      capCtx.strokeStyle = 'rgba(255,255,255,0.42)';
      capCtx.lineWidth = 0.8;
      capCtx.stroke();
      capCtx.restore();
    }
  }

  function drawClump(p) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    const s = p.size;
    const g = ctx.createRadialGradient(0, 0, s * 0.1, 0, 0, s);
    const rgb = snowRGBSoft();
    g.addColorStop(0, `rgba(${rgb},${p.alpha})`);
    g.addColorStop(0.6, `rgba(${rgb},${p.alpha * 0.55})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, s * 1.2, s * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drawFlake(p) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    const s = p.size; const rgb = snowRGB();
    ctx.strokeStyle = `rgba(${rgb},${p.alpha})`;
    const a = isDark() ? p.alpha : Math.min(1, p.alpha + 0.18);
    ctx.fillStyle = `rgba(${rgb},${a})`;
    ctx.lineWidth = Math.max(0.6, s * 0.18); ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -s * 0.55); ctx.lineTo(s * 0.28, -s * 0.78);
      ctx.moveTo(0, -s * 0.55); ctx.lineTo(-s * 0.28, -s * 0.78); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, Math.max(0.5, s * 0.14), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drawDot(p) {
    ctx.save(); const rgb = snowRGB();
    const a = isDark() ? p.alpha : Math.min(1, p.alpha + 0.22);
    ctx.fillStyle = `rgba(${rgb},${a})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }

  function step(ts) {
    if (!last) last = ts;
    const dt = Math.min(0.04, (ts - last) / 1000);
    last = ts;

    ctx.clearRect(0, 0, w, h);
    if (!w || !h) { if (!particles.length) start(); return; }
    if ((ts % 500) < 20) syncDock(false);

    const wm = windMul();
    const sm = speedMul();

    gustTimer -= dt;
    if (gustTimer <= 0) {
      gustTarget = rand(-10, 10) * wm;
      gustTimer = rand(1.6, 3.8);
    }
    gust += (gustTarget - gust) * Math.min(1, dt * 0.7);

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const prevY = p.y;
      p.sway += p.swaySpeed * dt * (0.7 + sm * 0.3);
      const swayX = Math.sin(p.sway) * p.swayAmp * 0.25;
      const swayY = Math.cos(p.sway * 0.8) * p.swayAmp * 0.08;
      p.x += (p.vx * (0.6 + wm * 0.4) + gust + swayX) * dt * sm;
      p.y += (p.vy + Math.abs(gust) * 0.1 + swayY) * dt * sm;
      p.rot += p.rotSpeed * dt * sm;

      // Land on dock top surface only (every crossing flake counts).
      if (dockHit(p, prevY)) {
        addToCap(p.x);
        const fromTop = Math.random() < 0.72;
        particles[i] = makeParticle(fromTop ? 'top' : 'left');
        continue;
      }

      // recycle when out of view
      if (p.y > h + 20 || p.x > w + 30 || p.x < -60) {
        const fromTop = Math.random() < 0.72;
        particles[i] = makeParticle(fromTop ? 'top' : 'left');
        continue;
      }
      if (p.y < -60) { p.y = -20; }

      if (p.type === 2) drawClump(p);
      else if (p.type === 1) drawFlake(p);
      else drawDot(p);
    }
  }

  function start() {
    const oldW = w, oldH = h;
    resize();
    if (!particles.length || Math.abs(oldW - w) > 80 || Math.abs(oldH - h) > 80) build();
    else adjustParticleCount();
    syncDock(false);
  }

  let raf = 0;
  function frame(ts) {
    raf = 0;
    if (document.hidden) return;
    if (!w || !h || !particles.length) start();
    step(ts);
    raf = requestAnimationFrame(frame);
  }
  function ensureRunning() {
    if (raf || document.hidden) return;
    raf = requestAnimationFrame(frame);
  }

  // Public API for settings UI
  window.BrainPaySnow = {
    getSettings() { return { ...settings }; },
    setSettings(next) {
      settings = { ...settings, ...(next || {}) };
      if (!['low','medium','high'].includes(settings.amount)) settings.amount = defaults.amount;
      if (!['slow','normal','fast'].includes(settings.speed)) settings.speed = defaults.speed;
      if (!['off','low','normal','strong'].includes(settings.wind)) settings.wind = defaults.wind;
      saveSettings(settings);
      adjustParticleCount();
      drawCap();
    },
    reset() { this.setSettings({ ...defaults }); },
  };

  snowTex = makeSnowTexture();
  start();
  window.addEventListener('resize', () => { start(); ensureRunning(); }, { passive: true });
  window.addEventListener('orientationchange', () => { setTimeout(() => { start(); ensureRunning(); }, 150); setTimeout(() => { start(); ensureRunning(); }, 500); }, { passive: true });
  window.addEventListener('pageshow', () => { start(); last = 0; ensureRunning(); });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => { start(); ensureRunning(); }, { passive: true });
    window.visualViewport.addEventListener('scroll', () => { syncDock(false); }, { passive: true });
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { start(); last = 0; ensureRunning(); } });
  window.addEventListener('focus', () => { start(); last = 0; ensureRunning(); });
  window.addEventListener('touchstart', () => { start(); ensureRunning(); }, { passive: true, once: true });
  document.addEventListener('click', (e) => { if (e.target.closest('.bp-mobile-nav-btn, .bp-sidebar-item')) { start(); syncDock(false); ensureRunning(); } }, { passive: true });

  setTimeout(() => { start(); ensureRunning(); }, 250);
  setTimeout(() => { start(); ensureRunning(); }, 1000);
  setTimeout(() => { start(); ensureRunning(); }, 2500);

  ensureRunning();
})();
