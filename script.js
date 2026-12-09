/* =========================================
   BRAINPAY — Clean project script
   No relation to NovaClass.
   Auth (login/register), pages, burger, loader.
   ========================================= */

(function() {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const $$ = (sel) => document.querySelectorAll(sel);

  // ---------- Конфигурация ----------
  const GAS_URL = 'https://script.google.com/macros/s/AKfycbz4sUEcehfkBPyt-bFzRC3sLfrZMufC-Ni5UUIKVowfkuC8bsrJw9CH1m5NRHZEd7VIgA/exec';
  const EMAIL_DOMAIN = '@brain.pay';
  const SESSION_KEY = 'bp_session';
  const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
  const THEME_KEY = 'bp_theme';
  const LANG_KEY = 'bp_lang';

  // ---------- Состояние ----------
  let currentPage = 'home';
  let isLoginMode = true;
  let currentUser = null;
  let welcomePending = false;
  let homeStats = null;
  let myTasks = [];
  let taskBalance = 0;
  let activeTask = null;

  // ---------- Элементы ----------
  const loader = $('bp-loader');
  const app = $('bp-app');
  const auth = $('bp-auth');
  const burger = $('bpBurger');
  const overlay = $('bpOverlay');
  const sidebar = $('bpSidebar');

  // ---------- Загрузчик (CLASSIC интро) ---------- */
  const stack = $('bp-stack');
  const path = $('bp-path');
  const shape = $('bp-shape');

  const TAU = Math.PI * 2;
  const N = 120;
  const MIN = 1200;
  const EXIT = 650;
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let loaded = document.readyState === 'complete';
  let t0 = 0, x0 = 0, state = 0, raf = 0, cx = 0, cy = 0, R0 = 66;
  let loadDuration = MIN;

  // Объём данных аккаунта: сколько записей сохранено для пользователя.
  const DATA_PREFIX = 'bp_data_';

  function getUserDataCount(user) {
    if (!user) return 0;
    try {
      const raw = localStorage.getItem(DATA_PREFIX + (user.email || 'guest'));
      if (!raw) return 0;
      const val = JSON.parse(raw);
      if (Array.isArray(val)) return val.length;
      if (val && typeof val === 'object') return Object.keys(val).length;
      return 0;
    } catch (e) {
      return 0;
    }
  }

  // 5000 — много данных, 3000 — мало, 1000 — данных нет, 0 — повторная
  // загрузка страницы без сохранённых данных (без заставки).
  function computeLoadDuration(user, fresh) {
    const count = getUserDataCount(user);
    if (count >= 12) return 5000;
    if (count > 0) return 3000;
    if (fresh) return 1000;
    return 0;
  }

  addEventListener('load', () => { loaded = true; });

  function lerp(a, b, t) { return a + (b - a) * t; }
  function backOut(x) { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); }
  function inOut(x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function poly(n, th, rd, rr) {
    const s = TAU / n, a = ((th % s) + s) % s - s / 2;
    return lerp(Math.cos(Math.PI / n) / Math.cos(a), rr, rd);
  }

  const S = [
    (t) => 0.86 + 0.1 * Math.cos(9 * t),
    (t) => poly(5, t, 0.3, 0.9),
    (t) => 0.8 + 0.16 * Math.cos(4 * t),
    (t) => 0.72 + 0.24 * Math.pow(Math.abs(Math.cos(4 * t)), 0.8),
    (t) => poly(3, t, 0.45, 0.75),
    (t) => 0.7 / Math.hypot(0.7 * Math.cos(t), Math.sin(t)),
    (t) => 0.8 + 0.17 * Math.cos(6 * t),
  ];

  function draw(t) {
    t = Math.max(0, t);
    const k = t / 0.72;
    const n = S.length;
    const i = Math.floor(k);
    const f = k - i;
    const e = f < 0.7 ? backOut(f / 0.7) : 1;
    const A = S[((i % n) + n) % n];
    const B = S[(((i + 1) % n) + n) % n];
    let d = '';
    for (let j = 0; j < N; j++) {
      const th = (j / N) * TAU;
      const r = lerp(A(th), B(th), e) * 45;
      d += (j ? 'L' : 'M') + Math.cos(th) * r + ' ' + Math.sin(th) * r;
    }
    path.setAttribute('d', d + 'Z');
    shape.style.transform = `rotate(${t * 150}deg) scale(${1 + 0.04 * Math.sin(t * 7)})`;
  }

  function done() {
    state = 2;
    loader.style.display = 'none';
    const session = getSession();
    if (session && session.user) {
      enterApp(session.user);
    } else {
      app.classList.add('hidden');
      auth.classList.remove('hidden');
      auth.classList.add('bp-fade-in');
      burger.classList.add('hidden');
    }
  }

  function exit(now) {
    state = 1;
    x0 = now;
    const b = stack.getBoundingClientRect();
    cx = b.left + b.width / 2;
    cy = b.top + b.height / 2;
    if (reduce) {
      loader.style.transition = 'opacity 0.3s';
      loader.style.opacity = 0;
      app.classList.remove('hidden');
      setTimeout(done, 320);
    }
  }

  function loop(now) {
    const t = (now - t0) / 1000;
    if (!reduce && state === 0) draw(t);
    if (state === 0 && loaded && now - t0 >= loadDuration) exit(now);
    if (state === 1 && !reduce) {
      const u = Math.min((now - x0) / EXIT, 1);
      const e = inOut(u);
      const hr = lerp(R0, Math.hypot(innerWidth, innerHeight) / 2 * 1.05, e);
      const mk = `radial-gradient(circle at ${cx}px ${cy}px, transparent ${hr}px, #000 ${hr + 1}px)`;
      loader.style.webkitMaskImage = loader.style.maskImage = mk;
      stack.style.opacity = Math.max(0, 1 - u * 2.2);
      stack.style.transform = `scale(${1 + u * 0.4})`;
      loader.querySelector('.bp-lbl').style.opacity = Math.max(0, 1 - u * 3);
      if (u >= 1) done();
    }
    if (state < 2) raf = requestAnimationFrame(loop);
  }

  function startLoader(opts) {
    const o = opts || {};
    cancelAnimationFrame(raf);
    state = 0;
    loader.style.cssText = '';
    loader.classList.remove('hidden');
    stack.style.cssText = '';
    loader.querySelector('.bp-lbl').style.opacity = '';

    const session = getSession();
    const user = (session && session.user) || o.user || null;
    if (o.fresh) welcomePending = true;
    loadDuration = o.fresh ? computeLoadDuration(user, true) : computeLoadDuration(user, false);
    if (!session && !o.fresh) loadDuration = MIN;

    if (loadDuration <= 0) {
      state = 2;
      loader.style.display = 'none';
      loader.classList.add('hidden');
      done();
      return;
    }

    app.classList.add('hidden');
    auth.classList.add('hidden');
    burger.classList.add('hidden');
    if (reduce) draw(0);
    t0 = performance.now();
    raf = requestAnimationFrame(loop);
  }

  // ---------- Тема и язык ----------
  const I18N = {
    ru: {
      login: 'Вход',
      register: 'Регистрация',
      loginLabel: 'Логин / email',
      loginPlaceholder: 'Введите логин',
      passLabel: 'Пароль',
      passPlaceholder: 'Введите пароль',
      nameLabel: 'Имя и фамилия',
      namePlaceholder: 'Введите имя и фамилию',
      loginBtn: 'Войти',
      registerBtn: 'Зарегистрироваться',
      noAccount: 'Ещё нет аккаунта?',
      hasAccount: 'Уже есть аккаунт?',
      makeAccount: 'Создать аккаунт',
      hintNoAccount: 'Если у вас нету аккаунта то —',
      hintHasAccount: 'Если вы зарегистрированы то —',
      goRegister: 'Зарегистрируйтесь',
      goLogin: 'Войдите',
      home: 'Главная',
      tasks: 'Задания',
      olympiads: 'МиниОлимпиады',
      settings: 'Настройки',
      homeSub: 'Добро пожаловать в BrainPay',
      statTotal: 'Выполнено всего',
      statToday: 'Сколько за день',
      statAssigned: 'Сколько было задано',
      statBalance: 'Bobusi',
      tasksHeroSub: 'Задания, которые созданы для вас',
      tasksEmpty: 'Пока заданий нет',
      taskStart: 'Начать',
      taskSoon: 'Скоро',
      taskDone: 'Вы прошли задание',
      taskModalDesc: 'После завершения задания награда будет начислена на ваш баланс.',
      taskFinish: 'Завершить задание',
      errTask: 'Не удалось выполнить задание',
      greetWelcome: 'Добро пожаловать, с чего начнем?',
      greetMorning: 'Доброе утро, {name}.',
      greetDay: 'Добрый день, {name}.',
      greetEvening: 'Добрый вечер, {name}.',
      greetNight: 'Привет, что не спишь, {name}',
      tasksSub: 'Задачи и задания',
      olympiadsSub: 'Мини олимпиады',
      settingsSub: 'Настройки аккаунта',
      logout: 'Выйти',
      user: 'Пользователь',
      errFill: 'Заполните поля',
      errName: 'Укажите имя и фамилию',
      errAuth: 'Неверный логин или пароль',
      errRegister: 'Не удалось создать аккаунт',
      errNet: 'Нет связи',
      errTimeout: 'Таймаут',
      errGeneric: 'Ошибка',
    },
    kz: {
      login: 'Кіру',
      register: 'Тіркелу',
      loginLabel: 'Логин / email',
      loginPlaceholder: 'Логинді енгізіңіз',
      passLabel: 'Құпия сөз',
      passPlaceholder: 'Құпия сөзді енгізіңіз',
      nameLabel: 'Аты-жөні',
      namePlaceholder: 'Аты-жөніңізді енгізіңіз',
      loginBtn: 'Кіру',
      registerBtn: 'Тіркелу',
      noAccount: 'Аккаунтыңыз жоқ па?',
      hasAccount: 'Аккаунтыңыз бар ма?',
      makeAccount: 'Аккаунт ашу',
      hintNoAccount: 'Аккаунтыңыз жоқ болса —',
      hintHasAccount: 'Аккаунтыңыз бар болса —',
      goRegister: 'Тіркеліңіз',
      goLogin: 'Кіріңіз',
      home: 'Басты бет',
      tasks: 'Тапсырмалар',
      olympiads: 'МиниОлимпиадалар',
      settings: 'Параметрлер',
      homeSub: 'BrainPay-ге қош келдіңіз',
      statTotal: 'Барлығы орындалды',
      statToday: 'Күніне қанша',
      statAssigned: 'Қанша берілді',
      statBalance: 'Bobusi',
      tasksHeroSub: 'Сіз үшін жасалған тапсырмалар',
      tasksEmpty: 'Әзірге тапсырма жоқ',
      taskStart: 'Бастау',
      taskSoon: 'Жақында',
      taskDone: 'Сіз тапсырманы орындадыңыз',
      taskModalDesc: 'Тапсырманы аяқтағаннан кейін сыйақы балансыңызға қосылады.',
      taskFinish: 'Тапсырманы аяқтау',
      errTask: 'Тапсырманы орындау мүмкін болмады',
      greetWelcome: 'Қош келдіңіз, неден бастаймыз?',
      greetMorning: 'Қайырлы таң, {name}.',
      greetDay: 'Қайырлы күн, {name}.',
      greetEvening: 'Қайырлы кеш, {name}.',
      greetNight: 'Сәлем, ұйықтамай жүрсің бе, {name}?',
      tasksSub: 'Тапсырмалар мен жаттығулар',
      olympiadsSub: 'Мини олимпиадалар',
      settingsSub: 'Аккаунт параметрлері',
      logout: 'Шығу',
      user: 'Пайдаланушы',
      errFill: 'Өрістерді толтырыңыз',
      errName: 'Аты-жөніңізді көрсетіңіз',
      errAuth: 'Логин немесе құпия сөз қате',
      errRegister: 'Аккаунт құру мүмкін болмады',
      errNet: 'Байланыс жоқ',
      errTimeout: 'Уақыт бітті',
      errGeneric: 'Қате',
    },
  };

  let currentLang = 'ru';

  function t(key) {
    const dict = I18N[currentLang] || I18N.ru;
    return dict[key] != null ? dict[key] : (I18N.ru[key] != null ? I18N.ru[key] : key);
  }

  function applyTheme(mode) {
    let next = mode;
    if (!next) { try { next = localStorage.getItem(THEME_KEY); } catch (e) {} }
    if (next !== 'light' && next !== 'dark') next = 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
  }

  function toggleTheme() {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  }

  function authComplete() {
    const login = $('authLogin').value.trim();
    const pass = $('authPass').value.trim();
    const name = $('authRegNameInput').value.trim();
    return !!(login && pass && (isLoginMode || name));
  }

  // Пока поля не заполнены — две кнопки-режима. Как только всё заполнено —
  // одна кнопка отправки и ссылка перехода на другой режим.
  function updateAuthActions() {
    const complete = authComplete();
    $('authActions').classList.toggle('hidden', complete);
    $('authSubmit').classList.toggle('hidden', !complete);
    $('authHint').classList.toggle('hidden', !complete);
    const hintText = $('authHintText');
    const hintLink = $('authHintLink');
    if (hintText && hintLink) {
      hintText.textContent = isLoginMode ? t('hintNoAccount') : t('hintHasAccount');
      hintLink.textContent = isLoginMode ? t('goRegister') : t('goLogin');
    }
  }

  function syncModeText() {
    $('authTitle').textContent = isLoginMode ? t('login') : t('register');
    $('authSubmit').textContent = isLoginMode ? t('loginBtn') : t('registerBtn');
    $$('.auth-action-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === (isLoginMode ? 'login' : 'register'));
    });
    $('authRegName').classList.toggle('hidden', isLoginMode);
    updateAuthActions();
  }

  function updateDocTitle() {
    const key = auth.classList.contains('hidden') ? currentPage : 'login';
    document.title = t(key) + ' — BrainPay';
  }

  function applyLang(lang) {
    let next = lang;
    if (!next) { try { next = localStorage.getItem(LANG_KEY); } catch (e) {} }
    if (next !== 'kz') next = 'ru';
    currentLang = next;
    try { localStorage.setItem(LANG_KEY, next); } catch (e) {}
    document.documentElement.lang = next === 'kz' ? 'kk' : 'ru';
    const dict = I18N[next] || I18N.ru;
    $$('[data-i18n]').forEach((el) => {
      const k = el.dataset.i18n;
      if (dict[k] != null) el.textContent = dict[k];
    });
    $$('[data-i18n-ph]').forEach((el) => {
      const k = el.dataset.i18nPh;
      if (dict[k] != null) el.setAttribute('placeholder', dict[k]);
    });
    const lbl = $('langLabel');
    if (lbl) lbl.textContent = next === 'kz' ? 'KZ' : 'RU';
    syncModeText();
    renderPage(currentPage);
    if (!currentUser) $('authUserName').textContent = t('user');
  }

  applyTheme();
  applyLang();

  $('langToggle').addEventListener('click', () => applyLang(currentLang === 'ru' ? 'kz' : 'ru'));
  $('themeToggle').addEventListener('click', toggleTheme);

  startLoader();

  // ---------- Сессия ----------
  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (!s || !s.expiresAt) return null;
      if (Date.now() >= s.expiresAt) {
        localStorage.removeItem(SESSION_KEY);
        return null;
      }
      return s;
    } catch (e) { return null; }
  }

  function setSession(user) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        user,
        expiresAt: Date.now() + SESSION_MS,
      }));
    } catch (e) {}
  }

  function clearSession() {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
  }

  // ---------- JSONP запрос ----------
  function jsonp(payload) {
    return new Promise((resolve) => {
      const cb = 'bp_cb_' + Date.now();
      const script = document.createElement('script');
      const url = new URL(GAS_URL);
      url.searchParams.set('callback', cb);
      for (const k in payload) {
        url.searchParams.set(k, String(payload[k]));
      }
      window[cb] = (data) => {
        try { delete window[cb]; } catch (e) {}
        try { script.remove(); } catch (e) {}
        resolve(data);
      };
      script.src = url.toString();
      script.onerror = () => {
        try { delete window[cb]; } catch (e) {}
        try { script.remove(); } catch (e) {}
        resolve({ status: 'error', message: t('errNet') });
      };
      document.head.appendChild(script);
      setTimeout(() => {
        if (window[cb]) {
          try { delete window[cb]; } catch (e) {}
          try { script.remove(); } catch (e) {}
          resolve({ status: 'error', message: t('errTimeout') });
        }
      }, 15000);
    });
  }

  // ---------- Вход / Регистрация ----------
  async function doLogin(login, pass) {
    let email = String(login).toLowerCase().trim();
    if (!email.includes('@')) email += EMAIL_DOMAIN;
    const res = await jsonp({ action: 'login', email, pass: String(pass) });
    if (!res || res.status !== 'ok') throw new Error(res && res.message ? res.message : t('errAuth'));
    return res.user || { email, name: email.split('@')[0], role: 'Ученик' };
  }

  async function doRegister(name, login, pass) {
    let email = String(login).toLowerCase().trim();
    if (!email.includes('@')) email += EMAIL_DOMAIN;
    const res = await jsonp({ action: 'register', email, pass: String(pass), name: String(name) });
    if (!res || res.status !== 'ok') throw new Error(res && res.message ? res.message : t('errRegister'));
    return res.user || { email, name, role: 'Ученик' };
  }

  function enterApp(user) {
    currentUser = user;
    homeStats = null;
    myTasks = [];
    taskBalance = 0;
    $('authUserName').textContent = user.name || t('user');
    $('authUserEmail').textContent = user.email || '';
    $('authAvatar').textContent = ((user.name || t('user')).trim()[0] || 'U').toUpperCase();
    auth.classList.add('hidden');
    app.classList.remove('hidden');
    burger.classList.remove('hidden');
    burger.classList.remove('is-hidden');
    app.classList.add('bp-fade-in');
    renderPage('home');
  }

  function showAuth() {
    closeSidebar();
    closeTaskModal();
    myTasks = [];
    taskBalance = 0;
    app.classList.add('hidden');
    auth.classList.remove('hidden');
    auth.classList.add('bp-fade-in');
    burger.classList.add('hidden');
    updateDocTitle();
  }

  function showErr(msg) {
    const el = $('authErr');
    el.textContent = msg;
    el.style.display = msg ? 'block' : 'none';
  }

  // ---------- Переключение режима входа/регистрации ----------
  function setMode(loginMode) {
    isLoginMode = loginMode;
    syncModeText();
    showErr('');
  }

  $$('.auth-action-btn').forEach((b) => {
    b.addEventListener('click', () => setMode(b.dataset.mode === 'login'));
  });

  $('authHintLink').addEventListener('click', () => setMode(!isLoginMode));

  ['authLogin', 'authPass', 'authRegNameInput'].forEach((id) => {
    $(id).addEventListener('input', updateAuthActions);
  });

  $('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('authSubmit');
    const login = $('authLogin').value.trim();
    const pass = $('authPass').value.trim();
    const name = $('authRegNameInput').value.trim();
    if (!login || !pass) { showErr(t('errFill')); return; }
    if (!isLoginMode && !name) { showErr(t('errName')); return; }
    btn.disabled = true;
    btn.classList.add('is-loading');
    showErr('');
    try {
      const user = isLoginMode ? await doLogin(login, pass) : await doRegister(name, login, pass);
      setSession(user);
      startLoader({ fresh: true, user });
    } catch (err) {
      showErr(err.message || t('errGeneric'));
    } finally {
      btn.disabled = false;
      btn.classList.remove('is-loading');
    }
  });

  $('authLogout').addEventListener('click', () => {
    clearSession();
    currentUser = null;
    $('authLogin').value = '';
    $('authPass').value = '';
    $('authRegNameInput').value = '';
    setMode(true);
    showAuth();
  });

  // ---------- Главная: приветствие и статистика ----------
  function greetName() {
    const full = currentUser && currentUser.name ? String(currentUser.name).trim() : '';
    return full ? full.split(/\s+/)[0] : t('user');
  }

  function getGreeting() {
    if (welcomePending && currentUser) {
      welcomePending = false;
      return t('greetWelcome');
    }
    const h = new Date().getHours();
    let key = 'greetNight';
    if (h >= 5 && h < 12) key = 'greetMorning';
    else if (h >= 12 && h < 18) key = 'greetDay';
    else if (h >= 18 && h < 23) key = 'greetEvening';
    return t(key).replace('{name}', greetName());
  }

  function paintBalance() {
    const el = $('statBalance');
    if (el) el.textContent = Math.max(0, Number(taskBalance) || 0);
  }

  function paintHomeStats(stats) {
    $('statTotal').textContent = Math.max(0, Number(stats && stats.total) || 0);
    $('statToday').textContent = Math.max(0, Number(stats && stats.today) || 0);
    $('statAssigned').textContent = Math.max(0, Number(stats && stats.assigned) || 0);
    const bal = stats && stats.balance != null ? stats.balance : taskBalance;
    $('statBalance').textContent = Math.max(0, Number(bal) || 0);
  }

  // Цифры берутся только с сервера. Пока заданий нет — нули.
  function updateHomeStats() {
    const user = currentUser;
    paintHomeStats(homeStats);
    if (!user || !user.email) return;
    jsonp({ action: 'stats', email: user.email })
      .then((res) => {
        if (currentUser !== user) return;
        if (res && res.status === 'ok' && res.stats) {
          homeStats = res.stats;
          if (homeStats.balance != null) taskBalance = Math.max(0, Number(homeStats.balance) || 0);
          paintHomeStats(homeStats);
        } else if (!homeStats) {
          paintHomeStats(null);
        }
      })
      .catch(() => { if (!homeStats) paintHomeStats(null); });
  }

  // ---------- Задания ученика ----------
  function escHtml(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function taskStartsMs(task) {
    if (!task || !task.starts) return 0;
    const ms = new Date(task.starts).getTime();
    return isNaN(ms) ? 0 : ms;
  }

  function isTaskDone(task) {
    if (task && task.done === true) return true;
    const s = String((task && task.status) || '').trim().toLowerCase();
    return s === 'done' || s === 'completed' || s === 'выполнено' || s === 'true';
  }

  function taskState(task) {
    if (isTaskDone(task)) return 'done';
    if (taskStartsMs(task) > Date.now()) return 'soon';
    return 'start';
  }

  function formatReward(v) {
    return Math.max(0, Number(v) || 0).toLocaleString('ru-RU') + ' Bobusi';
  }

  function renderTaskCard(task) {
    const state = taskState(task);
    const btnClass = state === 'start' ? 'is-start' : state === 'soon' ? 'is-soon' : 'is-done';
    const label = state === 'start' ? t('taskStart') : state === 'soon' ? t('taskSoon') : t('taskDone');
    const disabled = state === 'start' ? '' : ' disabled';
    const soonTitle = state === 'soon'
      ? ' title="' + escHtml(new Date(taskStartsMs(task)).toLocaleString()) + '"'
      : '';
    return '<article class="task-item">' +
      '<div class="task-item-info">' +
        '<div class="task-item-subject">' + escHtml(task.subject || '—') + '</div>' +
        '<div class="task-item-title">' + escHtml(task.title || '—') + '</div>' +
        '<div class="task-item-reward">' + escHtml(formatReward(task.reward)) + '</div>' +
      '</div>' +
      '<button type="button" class="task-item-btn ' + btnClass + '" data-task-row="' + escHtml(task._row) + '"' + disabled + soonTitle + '>' + escHtml(label) + '</button>' +
    '</article>';
  }

  function renderTasksPage() {
    const list = $('tasksList');
    if (!list) return;
    list.innerHTML = myTasks.map(renderTaskCard).join('');
    $('tasksEmpty').classList.toggle('hidden', myTasks.length !== 0);
  }

  function loadMyTasks() {
    const user = currentUser;
    if (!user || !user.email) { myTasks = []; renderTasksPage(); return; }
    jsonp({ action: 'myTasks', email: user.email })
      .then((res) => {
        if (currentUser !== user) return;
        if (res && res.status === 'ok') {
          myTasks = Array.isArray(res.tasks) ? res.tasks : [];
          if (res.balance != null) taskBalance = Math.max(0, Number(res.balance) || 0);
          renderTasksPage();
          paintBalance();
        } else {
          myTasks = [];
          renderTasksPage();
        }
      })
      .catch(() => {
        if (currentUser !== user) return;
        myTasks = [];
        renderTasksPage();
      });
  }

  function openTaskModal(task) {
    if (!task) return;
    activeTask = task;
    $('taskModalSubject').textContent = task.subject || '—';
    $('taskModalTitle').textContent = task.title || '—';
    $('taskModalReward').textContent = formatReward(task.reward);
    const err = $('taskModalError');
    err.textContent = '';
    err.classList.remove('show');
    $('taskModalDone').disabled = false;
    $('taskModalDone').textContent = t('taskFinish');
    $('taskModal').classList.add('open');
    $('taskModal').setAttribute('aria-hidden', 'false');
  }

  function closeTaskModal() {
    $('taskModal').classList.remove('open');
    $('taskModal').setAttribute('aria-hidden', 'true');
    activeTask = null;
  }

  async function finishActiveTask() {
    if (!activeTask || !currentUser) return;
    const task = activeTask;
    const btn = $('taskModalDone');
    const err = $('taskModalError');
    btn.disabled = true;
    err.classList.remove('show');
    try {
      const res = await jsonp({
        action: 'completeTask',
        email: currentUser.email,
        id: task.id || '',
        row: task._row,
      });
      if (!res || res.status !== 'ok') throw new Error((res && res.message) ? res.message : t('errTask'));
      task.done = true;
      task.status = 'done';
      task.completed = new Date().toISOString();
      if (res.balance != null) taskBalance = Math.max(0, Number(res.balance) || 0);
      renderTasksPage();
      paintBalance();
      closeTaskModal();
      homeStats = null;
      updateHomeStats();
    } catch (e) {
      err.textContent = (e && e.message) ? e.message : t('errTask');
      err.classList.add('show');
      btn.disabled = false;
    }
  }

  // ---------- Переключение страниц ----------
  function renderPage(page, animate) {
    currentPage = page;
    $$('.bp-sidebar-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.page === page);
    });
    $$('.bp-mobile-nav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.page === page);
    });
    const titles = {
      home: t('home'),
      tasks: t('tasks'),
      olympiads: t('olympiads'),
      settings: t('settings'),
    };
    const isHome = page === 'home';
    const isTasks = page === 'tasks';
    $('homeHero').classList.toggle('hidden', !isHome);
    $('homeStatsPanel').classList.toggle('hidden', !isHome);
    $('tasksPage').classList.toggle('hidden', !isTasks);
    $('pageCard').classList.toggle('hidden', isHome || isTasks);
    if (isHome) {
      $('homeGreeting').textContent = getGreeting();
      updateHomeStats();
    } else if (isTasks) {
      renderTasksPage();
      loadMyTasks();
    } else {
      $('pageTitle').textContent = titles[page];
      $('pageSubtitle').textContent = t(page + 'Sub');
    }
    updateDocTitle();
    if (animate) {
      const target = isHome ? $('homeHero') : isTasks ? $('tasksPage') : $('pageCard');
      if (target) { target.classList.remove('bp-fade-in'); void target.offsetWidth; target.classList.add('bp-fade-in'); }
    }
  }

  $$('.bp-sidebar-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const page = btn.dataset.page;
      renderPage(page, true);
      closeSidebar();
    });
  });

  $$('.bp-mobile-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const page = btn.dataset.page;
      renderPage(page, true);
    });
  });

  // ---------- Задания: открытие и завершение ----------
  $('tasksList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-task-row]');
    if (!btn) return;
    const task = myTasks.find((t) => String(t._row) === String(btn.dataset.taskRow));
    if (!task || taskState(task) !== 'start') return;
    openTaskModal(task);
  });

  $('taskModalClose').addEventListener('click', closeTaskModal);
  $('taskModalScrim').addEventListener('click', closeTaskModal);
  $('taskModalDone').addEventListener('click', finishActiveTask);
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('taskModal').classList.contains('open')) closeTaskModal();
  });

  // Если время задания наступило, пока страница открыта, — меняем «Скоро» на «Начать».
  setInterval(() => {
    if (currentPage !== 'tasks') return;
    $$('#tasksList .task-item-btn').forEach((btn) => {
      if (!btn.classList.contains('is-soon')) return;
      const task = myTasks.find((t) => String(t._row) === String(btn.dataset.taskRow));
      if (!task || taskState(task) !== 'start') return;
      btn.classList.remove('is-soon');
      btn.classList.add('is-start');
      btn.disabled = false;
      btn.textContent = t('taskStart');
      btn.removeAttribute('title');
    });
  }, 15000);

  // ---------- Бургер меню (только ПК) ----------
  function openSidebar() {
    sidebar.classList.add('open');
    overlay.classList.add('open');
    burger.classList.add('is-hidden');
    burger.setAttribute('aria-expanded', 'true');
  }

  function closeSidebar() {
    sidebar.classList.remove('open');
    overlay.classList.remove('open');
    burger.classList.remove('is-hidden');
    burger.classList.remove('open');
    burger.setAttribute('aria-expanded', 'false');
  }

  burger.addEventListener('click', () => {
    if (sidebar.classList.contains('open')) closeSidebar(); else openSidebar();
  });

  overlay.addEventListener('click', closeSidebar);

  // ---------- Показать / скрыть пароль ----------
  $('passToggle').addEventListener('click', () => {
    const inp = $('authPass');
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    $('passToggle').classList.toggle('shown', show);
    inp.focus();
  });

  // ---------- Material ripple ----------
  document.addEventListener('pointerdown', (e) => {
    if (reduce) return;
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    const host = btn.querySelector('.bp-nav-ind') || btn;
    const r = host.getBoundingClientRect();
    const size = Math.hypot(r.width, r.height) * 2;
    const dot = document.createElement('span');
    dot.className = 'md-ripple';
    dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
    host.appendChild(dot);
    dot.addEventListener('animationend', () => dot.remove());
  });

  // ---------- Инициализация ----------
// done() покажет нужный экран после загрузчика

})();
