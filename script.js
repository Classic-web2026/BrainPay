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
  // Адрес задаётся в config.js (window.BRAINPAY_API_URL).
  const API_URL = String(window.BRAINPAY_API_URL || 'https://brainpay-api.example.workers.dev')
    .replace(/\/+$/, '');
  const EMAIL_DOMAIN = '@brain.pay';
  const SESSION_KEY = 'bp_session';
  const SESSION_MS = 12 * 60 * 60 * 1000;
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
  let accountOpen = false;
  let accountEditing = null;
  let accountSaving = false;
  let accountNoteTimer = 0;
  let pendingMustChange = false;
  let forcePassChange = false;

  // ---------- Элементы ----------
  const loader = $('bp-loader');
  const app = $('bp-app');
  const auth = $('bp-auth');
  const burger = $('bpBurger');
  const overlay = $('bpOverlay');
  const sidebar = $('bpSidebar');
  const mobileDock = matchMedia('(max-width: 900px)');
  const mainScroll = $('bpMain');
  const scrollbar = $('bpScrollbar');
  const scrollThumb = $('bpScrollbarThumb');
  const mobileNav = $('bpMobileNav');
  const mobileNavIndicator = $('bpMobileNavIndicator');
  let scrollFrame = 0;
  let scrollDrag = null;
  let navIndicatorReady = false;
  const PAGE_ORDER = ['home', 'tasks', 'olympiads', 'settings'];

  // ВАЖНО: объявлено здесь, наверху, потому что startLoader() ниже может
  // сразу вызвать enterApp() → renderPage() → updateNavIndicator().
  // До инициализации дока (ниже) функция просто выходит.
  let dockMover = null;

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
  const AVATAR_PREFIX = 'bp_avatar_';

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

  async function done() {
    state = 2;
    loader.style.display = 'none';

    // Локальная копия — только для быстрого показа интерфейса.
    // Настоящая сессия проверяется на сервере по HttpOnly cookie.
    const local = getSession();
    if (local && local.user) enterApp(local.user);

    const res = await api({ action: 'session' });
    if (res && res.status === 'ok' && res.user) {
      setSession(res.user);
      if (!currentUser) {
        enterApp(res.user);
      } else {
        currentUser = res.user;
        $('authUserName').textContent = res.user.name || t('user');
        $('authUserEmail').textContent = res.user.email || '';
        applyAvatarForUser(res.user);
      }
      if (res.mustChange) beginForcedPasswordChange();
    } else if (local) {
      clearSession();
      currentUser = null;
      showAuth();
    } else {
      showAuth();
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
      olympiadsDock: 'Олимпиады',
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
      avatarChange: 'Сменить иконку аккаунта',
      accountOpen: 'Открыть настройки аккаунта',
      accountClose: 'Закрыть настройки аккаунта',
      loginShort: 'Логин',
      editName: 'Изменить имя и фамилию',
      editLogin: 'Изменить логин',
      editPass: 'Изменить пароль',
      oldPass: 'Старый пароль',
      newPass: 'Новый пароль',
      repeatPass: 'Повторите новый пароль',
      save: 'Сохранить',
      cancel: 'Отмена',
      profileSaved: 'Сохранено',
      profileErr: 'Не удалось сохранить',
      mustChangeHint: 'Пароль сброшен. Придумайте новый пароль.',
      passMismatch: 'Пароли не совпадают',
      passShort: 'Пароль минимум 6 символов',
      errLogin: 'Логин должен быть вида login@brain.pay',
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
      olympiadsDock: 'Олимпиадалар',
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
      avatarChange: 'Аккаунт белгішесін өзгерту',
      accountOpen: 'Аккаунт параметрлерін ашу',
      accountClose: 'Аккаунт параметрлерін жабу',
      loginShort: 'Логин',
      editName: 'Аты-жөнін өзгерту',
      editLogin: 'Логинді өзгерту',
      editPass: 'Құпия сөзді өзгерту',
      oldPass: 'Ескі құпия сөз',
      newPass: 'Жаңа құпия сөз',
      repeatPass: 'Жаңа құпия сөзді қайталаңыз',
      save: 'Сақтау',
      cancel: 'Болдырмау',
      profileSaved: 'Сақталды',
      profileErr: 'Сақтау мүмкін болмады',
      mustChangeHint: 'Құпия сөз қалпына келтірілді. Жаңа құпия сөз ойлап табыңыз.',
      passMismatch: 'Құпия сөздер сәйкес емес',
      passShort: 'Құпия сөз кемінде 6 таңба',
      errLogin: 'Логин login@brain.pay түрінде болуы керек',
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
    $$('[data-i18n-aria]').forEach((el) => {
      const k = el.dataset.i18nAria;
      const value = dict[k] != null ? dict[k] : I18N.ru[k];
      if (value != null) el.setAttribute('aria-label', value);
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

  // ---------- API-запрос к защищённому Worker ----------
  // Пароль уходит только в теле POST. Сессия — HttpOnly cookie.
  async function api(payload) {
    try {
      const res = await fetch(API_URL, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload || {}),
      });
      const data = await res.json().catch(() => null);
      if (!data) return { status: 'error', message: t('errNet') };
      // Старая сессия после сброса пароля: сервер просит сменить пароль.
      if (data.status !== 'ok' && data.mustChange && currentUser) {
        beginForcedPasswordChange();
      }
      return data;
    } catch (e) {
      return { status: 'error', message: t('errNet') };
    }
  }

  // ---------- Вход / Регистрация ----------
  async function doLogin(login, pass) {
    let email = String(login).toLowerCase().trim();
    if (!email.includes('@')) email += EMAIL_DOMAIN;
    const res = await api({ action: 'login', email, password: String(pass) });
    if (!res || res.status !== 'ok') throw new Error(res && res.message ? res.message : t('errAuth'));
    pendingMustChange = !!res.mustChange;
    return res.user || { email, name: email.split('@')[0], role: 'Ученик' };
  }

  async function doRegister(name, login, pass) {
    let email = String(login).toLowerCase().trim();
    if (!email.includes('@')) email += EMAIL_DOMAIN;
    const res = await api({ action: 'register', email, password: String(pass), name: String(name) });
    if (!res || res.status !== 'ok') throw new Error(res && res.message ? res.message : t('errRegister'));
    pendingMustChange = false;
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
    applyAvatarForUser(user);
    auth.classList.add('hidden');
    app.classList.remove('hidden');
    burger.classList.remove('hidden');
    burger.classList.remove('is-hidden');
    app.classList.add('bp-fade-in');
    renderPage('home');

    // После сброса пароля админом просим сразу поставить новый.
    if (pendingMustChange) beginForcedPasswordChange();
  }

  // Пока временный пароль не заменён, приложение показывает только
  // настройки с открытым редактором пароля.
  function beginForcedPasswordChange() {
    if (!currentUser || forcePassChange) return;
    pendingMustChange = false;
    forcePassChange = true;
    setTimeout(() => {
      renderPage('settings', true);
      accountOpen = true;
      syncAccountOpen();
      openPassEditor();
      showAccountNote(t('mustChangeHint'), true, true);
      const cancel = $('accountPassCancel');
      if (cancel) cancel.disabled = true;
    }, 300);
  }

  function showAuth() {
    closeSidebar();
    closeTaskModal();
    forcePassChange = false;
    pendingMustChange = false;
    const cancel = $('accountPassCancel');
    if (cancel) cancel.disabled = false;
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
    api({ action: 'logout' });
    clearSession();
    currentUser = null;
    pendingMustChange = false;
    forcePassChange = false;
    closeAccountEditors();
    hideAccountNote();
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
    api({ action: 'stats', email: user.email })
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
    api({ action: 'myTasks', email: user.email })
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
      const res = await api({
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
    // Пока не сменили временный пароль, другие страницы недоступны.
    if (forcePassChange) page = 'settings';
    const prevPage = currentPage;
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
    const isSettings = page === 'settings';
    $('homeHero').classList.toggle('hidden', !isHome);
    $('homeStatsPanel').classList.toggle('hidden', !isHome);
    $('tasksPage').classList.toggle('hidden', !isTasks);
    $('settingsPage').classList.toggle('hidden', !isSettings);
    $('pageCard').classList.toggle('hidden', isHome || isTasks || isSettings);
    if (isHome) {
      $('homeGreeting').textContent = getGreeting();
      updateHomeStats();
    } else if (isTasks) {
      renderTasksPage();
      loadMyTasks();
    } else if (isSettings) {
      if (prevPage !== 'settings' && !forcePassChange) {
        accountOpen = false;
        closeAccountEditors();
      }
      if (forcePassChange) accountOpen = true;
      syncAccountOpen();
      renderSettings();
      if (forcePassChange && !$('accountPassEditor').classList.contains('open')) {
        openPassEditor();
      }
    } else {
      $('pageTitle').textContent = titles[page];
      $('pageSubtitle').textContent = t(page + 'Sub');
    }
    updateDocTitle();
    if (animate) {
      const target = isHome ? $('homeHero') : isTasks ? $('tasksPage') : isSettings ? $('settingsPage') : $('pageCard');
      if (target) {
        target.classList.remove('bp-fade-in', 'bp-slide-in');
        void target.offsetWidth;
        if (prevPage !== page) {
          const dir = PAGE_ORDER.indexOf(page) > PAGE_ORDER.indexOf(prevPage) ? 1 : -1;
          target.style.setProperty('--bp-dx', (dir * 72) + 'px');
          target.style.setProperty('--bp-ry', (dir * -6) + 'deg');
          target.classList.add('bp-slide-in');
          if (navigator.vibrate && matchMedia('(pointer: coarse)').matches) {
            try { navigator.vibrate(6); } catch (e) {}
          }
        } else {
          target.classList.add('bp-fade-in');
        }
      }
      // Плавный переход страницы: прокручиваем новую вкладку наверх.
      if (mainScroll) mainScroll.scrollTo({ top: 0, behavior: 'smooth' });
    }
    updateNavIndicator();
    queueScrollbar();
  }

  $$('.bp-sidebar-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const page = btn.dataset.page;
      renderPage(page, true);
      closeSidebar();
    });
  });

  // ---------- Настройки: аккаунт ----------
  const EDIT_IMG_HTML = '<img class="account-edit-icon" src="icons/edit-dark.svg" alt="" draggable="false">';
  const CHECK_ICON_HTML = '<svg class="account-edit-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9.55 17.6 4 12.05l1.4-1.4 4.15 4.15L18.6 5.75 20 7.15 9.55 17.6Z"/></svg>';

  function avatarKey(email) {
    return AVATAR_PREFIX + String(email || '').toLowerCase();
  }

  function readAvatar(email) {
    try { return localStorage.getItem(avatarKey(email)) || ''; } catch (e) { return ''; }
  }

  // Аватар живёт в localStorage и повторяется в сайдбаре.
  function paintAvatar(user) {
    const src = user && user.email ? readAvatar(user.email) : '';
    const box = $('accountAvatarBtn');
    if (box) {
      box.classList.toggle('has-image', !!src);
      box.style.backgroundImage = src ? 'url("' + src + '")' : '';
    }
    const side = $('authAvatar');
    if (side) {
      side.classList.toggle('has-image', !!src);
      side.style.backgroundImage = src ? 'url("' + src + '")' : '';
    }
  }

  function applyAvatarForUser(user) {
    paintAvatar(user);
    const side = $('authAvatar');
    if (side && user) {
      side.textContent = ((user.name || t('user')).trim()[0] || 'U').toUpperCase();
    }
  }

  function renderSettings() {
    if (!currentUser) return;
    const name = String(currentUser.name || '').trim() || t('user');
    const email = String(currentUser.email || '');
    $('accountName').textContent = name;
    $('accountLogin').textContent = email;
    const nameInput = $('accountNameInput');
    const loginInput = $('accountLoginInput');
    if (!nameInput.classList.contains('is-editing')) nameInput.value = name;
    if (!loginInput.classList.contains('is-editing')) loginInput.value = email;
    $('accountPassInput').value = '••••••••';
    paintAvatar(currentUser);
  }

  function syncAccountOpen() {
    const card = $('accountCard');
    const btn = $('accountToggle');
    if (!card || !btn) return;
    card.classList.toggle('open', accountOpen);
    btn.setAttribute('aria-expanded', accountOpen ? 'true' : 'false');
    const key = accountOpen ? 'accountClose' : 'accountOpen';
    btn.setAttribute('data-i18n-aria', key);
    btn.setAttribute('aria-label', t(key));
  }

  function setEditButtonState(which, editing) {
    const map = { name: 'accountNameEdit', login: 'accountLoginEdit', pass: 'accountPassEdit' };
    const btn = $(map[which]);
    if (!btn) return;
    const labelKey = editing ? 'save' : (which === 'name' ? 'editName' : which === 'login' ? 'editLogin' : 'editPass');
    btn.classList.toggle('is-save', editing);
    btn.innerHTML = editing ? CHECK_ICON_HTML : EDIT_IMG_HTML;
    btn.setAttribute('data-i18n-aria', labelKey);
    btn.setAttribute('aria-label', t(labelKey));
  }

  function hideAccountNote() {
    clearTimeout(accountNoteTimer);
    const el = $('accountNote');
    if (!el) return;
    el.textContent = '';
    el.classList.remove('error', 'ok');
  }

  function showAccountNote(message, isError, sticky) {
    const el = $('accountNote');
    if (!el) return;
    clearTimeout(accountNoteTimer);
    el.textContent = message || '';
    el.classList.toggle('error', !!isError);
    el.classList.toggle('ok', !isError);
    if (message && !sticky) {
      accountNoteTimer = setTimeout(() => {
        el.textContent = '';
        el.classList.remove('error', 'ok');
      }, 2800);
    }
  }

  function setSettingsBusy(busy) {
    ['accountNameEdit', 'accountLoginEdit', 'accountPassEdit', 'accountPassSave', 'accountPassCancel']
      .forEach((id) => { const el = $(id); if (el) el.disabled = !!busy; });
    ['accountNameInput', 'accountLoginInput', 'accountOldPass', 'accountNewPass', 'accountRepeatPass']
      .forEach((id) => { const el = $(id); if (el) el.disabled = !!busy; });
  }

  function closePassEditor() {
    if (forcePassChange) {
      showAccountNote(t('mustChangeHint'), true);
      return;
    }
    $('accountPassEditor').classList.remove('open');
    ['accountOldPass', 'accountNewPass', 'accountRepeatPass'].forEach((id) => { $(id).value = ''; });
    setEditButtonState('pass', false);
    if (accountEditing === 'pass') accountEditing = null;
  }

  function cancelFieldEdit(which) {
    if (which !== 'name' && which !== 'login') return;
    const inp = $(which === 'name' ? 'accountNameInput' : 'accountLoginInput');
    inp.value = which === 'name'
      ? String((currentUser && currentUser.name) || '')
      : String((currentUser && currentUser.email) || '');
    inp.readOnly = true;
    inp.classList.remove('is-editing');
    setEditButtonState(which, false);
    if (accountEditing === which) accountEditing = null;
    hideAccountNote();
  }

  function closeAccountEditors() {
    closePassEditor();
    ['name', 'login'].forEach((which) => cancelFieldEdit(which));
    accountEditing = null;
  }

  function beginFieldEdit(which) {
    if (accountSaving) return;
    if (accountEditing === 'pass') closePassEditor();
    else if (accountEditing) cancelFieldEdit(accountEditing);
    accountEditing = which;
    const inp = $(which === 'name' ? 'accountNameInput' : 'accountLoginInput');
    inp.readOnly = false;
    inp.classList.add('is-editing');
    setEditButtonState(which, true);
    hideAccountNote();
    requestAnimationFrame(() => {
      inp.focus();
      try { inp.select(); } catch (e) {}
    });
  }

  function openPassEditor() {
    if (accountSaving) return;
    if (accountEditing && accountEditing !== 'pass') cancelFieldEdit(accountEditing);
    if (accountEditing === 'pass') return;
    accountEditing = 'pass';
    setEditButtonState('pass', true);
    $('accountPassEditor').classList.add('open');
    hideAccountNote();
    setTimeout(() => {
      const old = $('accountOldPass');
      if (old) old.focus();
    }, 180);
  }

  async function saveField(which) {
    if (!currentUser || accountSaving) return;
    let name = String(currentUser.name || '').trim();
    let email = String(currentUser.email || '').trim();
    if (which === 'name') name = $('accountNameInput').value.trim();
    if (which === 'login') {
      email = $('accountLoginInput').value.trim().toLowerCase();
      if (!email.includes('@')) email += EMAIL_DOMAIN;
    }
    if (!name) { showAccountNote(t('errName'), true); return; }
    if (which === 'login' && !/^[a-z0-9._-]{2,32}@brain\.pay$/.test(email)) {
      showAccountNote(t('errLogin'), true);
      return;
    }
    if (which === 'name' && name === currentUser.name) {
      cancelFieldEdit('name');
      showAccountNote(t('profileSaved'), false);
      return;
    }
    if (which === 'login' && email === currentUser.email) {
      cancelFieldEdit('login');
      showAccountNote(t('profileSaved'), false);
      return;
    }

    accountSaving = true;
    setSettingsBusy(true);
    try {
      const res = await api({
        action: 'updateProfile',
        email: currentUser.email,
        name,
        newEmail: email,
      });
      if (!res || res.status !== 'ok') {
        throw new Error(res && res.message ? res.message : t('profileErr'));
      }
      const oldEmail = currentUser.email;
      const user = res.user || { email, name, role: currentUser.role };
      if (String(user.email || email).toLowerCase() !== String(oldEmail || '').toLowerCase()) {
        try {
          const av = localStorage.getItem(AVATAR_PREFIX + String(oldEmail).toLowerCase());
          if (av) {
            localStorage.setItem(AVATAR_PREFIX + String(user.email).toLowerCase(), av);
            localStorage.removeItem(AVATAR_PREFIX + String(oldEmail).toLowerCase());
          }
          const data = localStorage.getItem(DATA_PREFIX + oldEmail);
          if (data) {
            localStorage.setItem(DATA_PREFIX + user.email, data);
            localStorage.removeItem(DATA_PREFIX + oldEmail);
          }
        } catch (e) {}
      }
      currentUser = user;
      setSession(currentUser);
      $('authUserName').textContent = currentUser.name || t('user');
      $('authUserEmail').textContent = currentUser.email || '';
      $('authAvatar').textContent = ((currentUser.name || t('user')).trim()[0] || 'U').toUpperCase();
      closeAccountEditors();
      renderSettings();
      showAccountNote(t('profileSaved'), false);
    } catch (err) {
      showAccountNote((err && err.message) ? err.message : t('profileErr'), true);
    } finally {
      accountSaving = false;
      setSettingsBusy(false);
    }
  }

  async function savePassword() {
    if (!currentUser || accountSaving) return;
    const oldPass = $('accountOldPass').value;
    const newPass = $('accountNewPass').value;
    const repeat = $('accountRepeatPass').value;
    if (!oldPass || !newPass || !repeat) { showAccountNote(t('errFill'), true); return; }
    if (newPass.length < 6) { showAccountNote(t('passShort'), true); return; }
    if (newPass !== repeat) { showAccountNote(t('passMismatch'), true); return; }

    accountSaving = true;
    setSettingsBusy(true);
    try {
      const res = await api({
        action: 'changePassword',
        email: currentUser.email,
        oldPass,
        newPass,
      });
      if (!res || res.status !== 'ok') {
        throw new Error(res && res.message ? res.message : t('profileErr'));
      }
      forcePassChange = false;
      pendingMustChange = false;
      const cancel = $('accountPassCancel');
      if (cancel) cancel.disabled = false;
      if (res.user) {
        currentUser = res.user;
        setSession(res.user);
        $('authUserName').textContent = res.user.name || t('user');
        $('authUserEmail').textContent = res.user.email || '';
        applyAvatarForUser(res.user);
      }
      closePassEditor();
      showAccountNote(t('profileSaved'), false);
    } catch (err) {
      showAccountNote((err && err.message) ? err.message : t('profileErr'), true);
    } finally {
      accountSaving = false;
      setSettingsBusy(false);
    }
  }

  // Фото: обрезаем в квадрат и ужимаем, чтобы не раздувать localStorage.
  function fileToAvatar(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          try {
            const size = 320;
            const cv = document.createElement('canvas');
            cv.width = size;
            cv.height = size;
            const c = cv.getContext('2d');
            if (!c) { resolve(String(reader.result)); return; }
            const s = Math.min(img.width, img.height) || 1;
            c.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
            resolve(cv.toDataURL('image/jpeg', .88));
          } catch (err) { reject(err); }
        };
        img.onerror = () => reject(new Error(t('profileErr')));
        img.src = String(reader.result);
      };
      reader.onerror = () => reject(new Error(t('profileErr')));
      reader.readAsDataURL(file);
    });
  }

  async function onAvatarPicked(file) {
    if (!file || !currentUser) return;
    try {
      const data = await fileToAvatar(file);
      try {
        localStorage.setItem(avatarKey(currentUser.email), data);
      } catch (e) {
        throw new Error(t('profileErr'));
      }
      paintAvatar(currentUser);
      showAccountNote(t('profileSaved'), false);
    } catch (err) {
      showAccountNote((err && err.message) ? err.message : t('profileErr'), true);
    }
  }

  function initSettings() {
    const toggle = $('accountToggle');
    if (!toggle || !$('accountCard')) return;

    toggle.addEventListener('click', () => {
      if (forcePassChange && accountOpen) {
        showAccountNote(t('mustChangeHint'), true);
        return;
      }
      accountOpen = !accountOpen;
      if (!accountOpen) closeAccountEditors();
      syncAccountOpen();
    });

    $('accountAvatarBtn').addEventListener('click', () => $('accountAvatarInput').click());
    $('accountAvatarInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (file) onAvatarPicked(file);
    });

    $('accountNameEdit').addEventListener('click', () => {
      if (accountEditing === 'name') saveField('name');
      else beginFieldEdit('name');
    });
    $('accountLoginEdit').addEventListener('click', () => {
      if (accountEditing === 'login') saveField('login');
      else beginFieldEdit('login');
    });
    $('accountPassEdit').addEventListener('click', () => {
      if (accountEditing === 'pass') savePassword();
      else openPassEditor();
    });
    $('accountPassSave').addEventListener('click', savePassword);
    $('accountPassCancel').addEventListener('click', () => {
      if (forcePassChange) {
        showAccountNote(t('mustChangeHint'), true);
        return;
      }
      closePassEditor();
      hideAccountNote();
    });

    ['accountNameInput', 'accountLoginInput'].forEach((id) => {
      const which = id === 'accountNameInput' ? 'name' : 'login';
      $(id).addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); saveField(which); }
        else if (e.key === 'Escape') { e.preventDefault(); cancelFieldEdit(which); }
      });
    });

    const escPass = (e) => { if (e.key === 'Escape') closePassEditor(); };
    $('accountOldPass').addEventListener('keydown', escPass);
    $('accountNewPass').addEventListener('keydown', escPass);
    $('accountRepeatPass').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); savePassword(); }
      else if (e.key === 'Escape') closePassEditor();
    });
  }
  initSettings();

  // ---------- Нижний док: жидкое стекло (порт лаборатории) ----------
  // Параметры из лаборатории — точь-в-точь.
  const GLASS = {
    ref: 24,        // Преломление панели
    lens: 10,       // Преломление линзы
    blur: 2,        // Размытие панели
    tint: 45,       // Затемнение (в CSS)
    sat: 125,       // Насыщенность, %
    bezel: 55,      // Ширина края, %
    neutral: 150,   // Нейтраль
    w: 478,         // Док: ширина
    h: 72,          // Док: высота
    rad: 100,       // Док: скругление, %
    up: 28,         // Док: подъём от низа
  };
  const dockChromium =
    ((navigator.userAgentData && navigator.userAgentData.brands) || [])
      .some((b) => /Chromium|Chrome/i.test(b.brand)) &&
    !/iPhone|iPad|iPod/.test(navigator.userAgent);

  const dockGlass = [];          // слои стекла (панель + линза)
  let dockGlassUid = 0;
  let dockLive = new Set();
  let dockRaf = 0;
  let dockLast = 0;
  let dockButtons = [];
  let dockIcons = [];
  let dockIndex = 0;

  // Пружинная физика: капля растягивается по скорости и пружинно садится.
  function makeMover(el) {
    const m = {
      el, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0,
      s: 1, vs: 0, ts: 1, k: 250, z: 0.6, live: false, after: null,
    };
    m.paint = () => {
      const horizontal = Math.abs(m.vx) >= Math.abs(m.vy);
      const stretch = Math.min(Math.hypot(m.vx, m.vy) / 4000, 0.28);
      const sx = m.s * (1 + stretch * (horizontal ? 1 : -0.5));
      const sy = m.s * (1 - stretch * (horizontal ? 0.5 : -1));
      el.style.transform = `translate3d(${m.x}px, ${m.y}px, 0) scale(${sx}, ${sy})`;
      if (m.after) m.after();
    };
    m.snap = (x, y) => {
      m.x = m.tx = x;
      m.y = m.ty = y;
      m.vx = m.vy = 0;
      m.paint();
    };
    m.go = () => {
      if (!m.live) {
        m.live = true;
        dockLive.add(m);
        if (!dockRaf) { dockLast = performance.now(); dockRaf = requestAnimationFrame(dockLoop); }
      }
    };
    return m;
  }

  function dockLoop(now) {
    const dt = Math.min(Math.max((now - dockLast) / 1000, 0), 0.05);
    dockLast = now;
    for (const m of [...dockLive]) {
      const n = Math.max(1, Math.ceil(dt * 240));
      const h = dt / n;
      const c = 2 * Math.sqrt(m.k) * m.z;
      const ks = 420, cs = 2 * Math.sqrt(ks) * 0.62;
      for (let i = 0; i < n; i++) {
        m.vx += (-m.k * (m.x - m.tx) - c * m.vx) * h;
        m.x += m.vx * h;
        m.vy += (-m.k * (m.y - m.ty) - c * m.vy) * h;
        m.y += m.vy * h;
        m.vs += (-ks * (m.s - m.ts) - cs * m.vs) * h;
        m.s += m.vs * h;
      }
      m.paint();
      if (Math.abs(m.x - m.tx) < 0.04 && Math.abs(m.y - m.ty) < 0.04 &&
          Math.abs(m.vx) + Math.abs(m.vy) < 0.4 &&
          Math.abs(m.s - m.ts) < 0.001 && Math.abs(m.vs) < 0.01) {
        m.x = m.tx; m.y = m.ty; m.vx = m.vy = 0;
        m.s = m.ts; m.vs = 0; m.paint();
        m.live = false;
        dockLive.delete(m);
      }
    }
    dockRaf = dockLive.size ? requestAnimationFrame(dockLoop) : 0;
  }

  // Карта смещения (скруглённый прямоугольник) — как в лаборатории.
  function buildGlassMap(w, h, R, bk, pw, nu) {
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w);
    cv.height = Math.ceil(h);
    const c = cv.getContext('2d');
    if (!c) return '';
    const d = c.createImageData(cv.width, cv.height);
    const bz = Math.max(1, Math.min(w, h) / 2 * bk);
    for (let y = 0; y < cv.height; y++) {
      for (let x = 0; x < cv.width; x++) {
        const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2;
        const qx = Math.abs(px) - (w / 2 - R), qy = Math.abs(py) - (h / 2 - R);
        const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
        const len = Math.hypot(ox, oy);
        const depth = -(len + Math.min(Math.max(qx, qy), 0) - R);
        let vx = 0, vy = 0;
        if (depth > 0 && depth < bz) {
          const m = Math.pow(1 - depth / bz, pw);
          let nx, ny;
          if (len > 0) {
            nx = ox / len * Math.sign(px);
            ny = oy / len * Math.sign(py);
          } else if (qx > qy) {
            nx = Math.sign(px); ny = 0;
          } else {
            nx = 0; ny = Math.sign(py);
          }
          vx = -nx * m;
          vy = -ny * m;
        }
        const i = (y * cv.width + x) * 4;
        d.data[i] = nu + 127 * vx;
        d.data[i + 1] = nu + 127 * vy;
        d.data[i + 2] = 128;
        d.data[i + 3] = 255;
      }
    }
    c.putImageData(d, 0, 0);
    return cv.toDataURL();
  }

  function refreshDockGlass(g) {
    const el = g.el;
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!w || !h) return;
    const R = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
    const px = g.kind === 'lens' ? GLASS.lens : GLASS.ref;
    const key = [w, h, R, GLASS.bezel, GLASS.neutral].join();
    if (key !== g.key) {
      g.key = key;
      g.img.setAttribute('href', buildGlassMap(w, h, R, GLASS.bezel / 100, 2.2, GLASS.neutral));
      g.img.setAttribute('width', w);
      g.img.setAttribute('height', h);
    }
    g.disp.setAttribute('scale', px * 2);
    const isLens = g.kind === 'lens';
    el.style.backdropFilter = el.style.webkitBackdropFilter =
      (dockChromium && px > 0 ? `url(#${g.id}) ` : '') +
      (isLens ? 'blur(.5px)' : `blur(${GLASS.blur}px) saturate(${GLASS.sat}%)`);
  }

  function makeDockGlass(el, kind) {
    const defs = $('bpGlassDefs');
    if (!el || !defs) return;
    const id = 'bpGlass' + (dockGlassUid++);
    defs.insertAdjacentHTML('beforeend',
      `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">` +
      '<feImage x="0" y="0" width="10" height="10" preserveAspectRatio="none" color-interpolation-filters="sRGB" result="m"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="m" scale="0" xChannelSelector="R" yChannelSelector="G" color-interpolation-filters="sRGB"/>' +
      '</filter>');
    const f = defs.lastElementChild;
    const g = { el, kind, id, img: f.firstElementChild, disp: f.lastElementChild, key: '' };
    dockGlass.push(g);
    if ('ResizeObserver' in window) {
      new ResizeObserver(() => refreshDockGlass(g)).observe(el);
    }
    refreshDockGlass(g);
  }

  function dockStops() {
    return dockButtons.map((b) => b.offsetLeft);
  }

  // «Резинка» за краями капсулы — как в лаборатории.
  function dockRubber(x, lo, hi) {
    if (x < lo) return lo - 14 * (1 - Math.exp(-(lo - x) / 14));
    if (x > hi) return hi + 14 * (1 - Math.exp(-(x - hi) / 14));
    return x;
  }

  function nearestDockIndex(x) {
    const s = dockStops();
    let bi = 0;
    s.forEach((v, i) => { if (Math.abs(v - x) < Math.abs(s[bi] - x)) bi = i; });
    return bi;
  }

  // Раскладка: ширина/высота/радиус/подъём — из параметров лаборатории.
  function layoutDock(instant) {
    if (!dockMover || !mobileNav) return;
    const w = Math.min(GLASS.w, innerWidth - 16);
    const h = GLASS.h;
    mobileNav.style.width = w + 'px';
    mobileNav.style.height = h + 'px';
    mobileNav.style.borderRadius = (GLASS.rad / 100) * h / 2 + 'px';
    const first = dockButtons[0];
    if (!first) return;
    const lens = dockMover.el;
    lens.style.width = first.offsetWidth + 'px';
    lens.style.height = first.offsetHeight + 'px';
    const tx = dockStops()[dockIndex] || 0;
    const ty = first.offsetTop;
    if (instant || !navIndicatorReady || reduce) {
      dockMover.snap(tx, ty);
      navIndicatorReady = true;
      mobileNav.classList.add('dock-ready');
    } else {
      dockMover.tx = tx;
      dockMover.ty = ty;
      dockMover.go();
    }
    dockGlass.forEach(refreshDockGlass);
  }

  // Вызывается при смене вкладки / ресайзе.
  function updateNavIndicator(instant) {
    try {
      if (!dockMover || !mobileNav) return;
      const activeBtn = mobileNav.querySelector('.bp-mobile-nav-btn.active');
      if (!activeBtn) return;
      const i = dockButtons.indexOf(activeBtn);
      if (i < 0) return;
      dockIndex = i;
      layoutDock(instant);
    } catch (e) {
      console.error('dock:', e);
    }
  }

  // Жест: касание → «всплытие», перетаскивание с резинкой и броском.
  function bindDock() {
    if (!dockMover || !mobileNav) return;
    let drag = null;
    const halfW = () => dockMover.el.offsetWidth / 2;

    mobileNav.addEventListener('pointerdown', (e) => {
      if (e.isPrimary === false) return;
      if (e.button != null && e.button !== 0) return;
      const btn = e.target.closest('.bp-mobile-nav-btn');
      if (!btn) return;
      const r = mobileNav.getBoundingClientRect();
      drag = { id: e.pointerId, x0: e.clientX, r, moved: false, v: 0, lx: e.clientX, lt: e.timeStamp };
      mobileNav.classList.add('is-pressed');
      dockMover.ts = 1.16;
      dockMover.k = 250;
      dockMover.z = 0.6;
      const i = dockButtons.indexOf(btn);
      if (i >= 0) dockIndex = i;
      dockMover.tx = dockStops()[dockIndex];
      dockMover.go();
    });

    mobileNav.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved) {
        if (Math.abs(e.clientX - drag.x0) < 6) return;
        drag.moved = true;
        dockMover.k = 560;
        dockMover.z = 0.95;
        try { mobileNav.setPointerCapture(e.pointerId); } catch (_) {}
      }
      if (e.cancelable) e.preventDefault();
      const dt = Math.max(1, e.timeStamp - drag.lt);
      drag.v = drag.v * 0.6 + ((e.clientX - drag.lx) / dt * 1000) * 0.4;
      drag.lx = e.clientX;
      drag.lt = e.timeStamp;
      const s = dockStops();
      dockMover.tx = dockRubber(e.clientX - drag.r.left - halfW(), s[0], s[s.length - 1]);
      dockMover.go();
    });

    const end = (e, cancelled) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      if (mobileNav.hasPointerCapture && mobileNav.hasPointerCapture(e.pointerId)) {
        try { mobileNav.releasePointerCapture(e.pointerId); } catch (_) {}
      }
      mobileNav.classList.remove('is-pressed');
      dockMover.ts = 1;
      dockMover.k = 250;
      dockMover.z = 0.6;
      const x = cancelled
        ? dockStops()[dockIndex]
        : (d.moved ? dockMover.tx + d.v * 0.12 : e.clientX - d.r.left - halfW());
      const i = nearestDockIndex(x);
      dockMover.tx = dockStops()[i];
      dockMover.go();
      if (cancelled) return;
      dockIndex = i;
      const page = dockButtons[i] && dockButtons[i].dataset.page;
      if (page) renderPage(page, page !== currentPage);
    };

    mobileNav.addEventListener('pointerup', (e) => end(e, false));
    mobileNav.addEventListener('pointercancel', (e) => end(e, true));
    // Страховка: палец ушёл за пределы дока.
    addEventListener('pointerup', (e) => end(e, false));
    addEventListener('pointercancel', (e) => end(e, true));

    // Клавиатура: клики с detail === 0 обрабатываем отдельно.
    dockButtons.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        if (e.detail !== 0) return;
        const page = btn.dataset.page;
        const i = dockButtons.indexOf(btn);
        if (i >= 0) dockIndex = i;
        if (dockMover) {
          dockMover.tx = dockStops()[dockIndex];
          dockMover.ty = dockButtons[dockIndex].offsetTop;
          dockMover.go();
        }
        if (page) renderPage(page, page !== currentPage);
      });
    });
  }

  // ---------- Инициализация дока ----------
  dockButtons = mobileNav ? Array.from(mobileNav.querySelectorAll('.bp-mobile-nav-btn')) : [];
  dockIcons = dockButtons.map((b) => b.querySelector('.bp-nav-icon'));
  if (mobileNav && mobileNavIndicator) {
    dockMover = makeMover(mobileNavIndicator);
    dockMover.after = () => {
      let best = 0;
      dockButtons.forEach((b, i) => {
        if (Math.abs(b.offsetLeft - dockMover.x) < Math.abs(dockButtons[best].offsetLeft - dockMover.x)) best = i;
      });
      dockIcons.forEach((im, i) => { if (im) im.classList.toggle('on', i === best); });
    };
    makeDockGlass(mobileNav.querySelector('.bp-dock-glass'), 'panel');
    makeDockGlass(mobileNavIndicator, 'lens');
    bindDock();
    layoutDock(true);
  }

  if ('ResizeObserver' in window && mobileNav) {
    new ResizeObserver(() => requestAnimationFrame(() => updateNavIndicator(true))).observe(mobileNav);
  }

  // Колесо мыши над доком (ПК) прокручивает страницу, как будто дока нет.
  if (mobileNav) {
    mobileNav.addEventListener('wheel', (event) => {
      if (mainScroll) mainScroll.scrollTop += event.deltaY;
    }, { passive: true });
  }

  // ---------- Кастомный ползунок прокрутки ----------
  function updateScrollbar() {
    scrollFrame = 0;
    if (!mainScroll || !scrollbar || !scrollThumb) return;
    const maxScroll = mainScroll.scrollHeight - mainScroll.clientHeight;
    const trackHeight = scrollbar.clientHeight;
    const canScroll = maxScroll > 1 && trackHeight > 0;
    scrollbar.classList.toggle('is-visible', canScroll);
    if (!canScroll) {
      scrollDrag = null;
      scrollbar.classList.remove('is-dragging');
      return;
    }
    const thumbHeight = Math.max(44, Math.round(trackHeight * mainScroll.clientHeight / mainScroll.scrollHeight));
    const maxTop = Math.max(0, trackHeight - thumbHeight);
    const top = maxScroll > 0 ? (mainScroll.scrollTop / maxScroll) * maxTop : 0;
    scrollThumb.style.height = thumbHeight + 'px';
    scrollThumb.style.transform = `translate(-50%, ${top}px)`;
  }

  function queueScrollbar() {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScrollbar);
  }

  mainScroll.addEventListener('scroll', queueScrollbar, { passive: true });
  addEventListener('resize', () => {
    queueScrollbar();
    requestAnimationFrame(() => updateNavIndicator(true));
  });

  scrollThumb.addEventListener('pointerdown', (event) => {
    if (event.button != null && event.button !== 0) return;
    const trackHeight = scrollbar.clientHeight;
    const thumbHeight = scrollThumb.offsetHeight;
    const maxTop = trackHeight - thumbHeight;
    const maxScroll = mainScroll.scrollHeight - mainScroll.clientHeight;
    if (maxTop <= 0 || maxScroll <= 0) return;
    event.preventDefault();
    scrollDrag = {
      id: event.pointerId,
      startY: event.clientY,
      startScroll: mainScroll.scrollTop,
      maxTop,
      maxScroll,
    };
    scrollbar.classList.add('is-dragging');
    try { scrollThumb.setPointerCapture(event.pointerId); } catch (e) {}
  });

  scrollThumb.addEventListener('pointermove', (event) => {
    if (!scrollDrag || event.pointerId !== scrollDrag.id) return;
    const dy = event.clientY - scrollDrag.startY;
    mainScroll.scrollTop = scrollDrag.startScroll + (dy / scrollDrag.maxTop) * scrollDrag.maxScroll;
  });

  function endScrollDrag(event) {
    if (!scrollDrag) return;
    if (event && event.pointerId != null && event.pointerId !== scrollDrag.id) return;
    if (event && scrollThumb.hasPointerCapture && scrollThumb.hasPointerCapture(event.pointerId)) {
      try { scrollThumb.releasePointerCapture(event.pointerId); } catch (e) {}
    }
    scrollDrag = null;
    scrollbar.classList.remove('is-dragging');
    queueScrollbar();
  }

  scrollThumb.addEventListener('pointerup', endScrollDrag);
  scrollThumb.addEventListener('pointercancel', endScrollDrag);
  scrollThumb.addEventListener('lostpointercapture', () => {
    scrollDrag = null;
    scrollbar.classList.remove('is-dragging');
  });

  if ('ResizeObserver' in window) {
    const scrollObserver = new ResizeObserver(queueScrollbar);
    ['homeHero', 'homeStatsPanel', 'tasksPage', 'pageCard'].forEach((id) => {
      const el = $(id);
      if (el) scrollObserver.observe(el);
    });
  }

  updateScrollbar();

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
    if (mobileDock.matches) return;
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

  // На телефоне остаётся только нижняя капсула — закрываем ПК-меню при переходе.
  function handleDockChange(event) {
    if (event.matches) closeSidebar();
    requestAnimationFrame(() => updateNavIndicator(true));
  }
  if (mobileDock.addEventListener) mobileDock.addEventListener('change', handleDockChange);
  else if (mobileDock.addListener) mobileDock.addListener(handleDockChange);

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
    if (btn.closest('.bp-mobile-nav')) return;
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
