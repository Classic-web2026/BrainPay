/* =========================================
   BRAINPAY Beta ADMIN
   ========================================= */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const API_URL = String(window.BRAINPAY_API_URL || 'https://brainpay-api.example.workers.dev').replace(/\/+$/, '');
  const API_CONFIGURED = /^https?:\/\//.test(API_URL) && API_URL.indexOf('example.workers.dev') === -1;
  const EMAIL_DOMAIN = '@brain.pay';
  const SESSION_KEY = 'bp_admin_session';
  const SESSION_MS = 12 * 60 * 60 * 1000;
  const THEME_KEY = 'bp_theme';
  const LANG_KEY = 'bp_lang';
  const ROLES = ['Ученик', 'Учитель', 'Создатель'];

  let currentLang = 'ru';
  let session = null;
  let users = [];
  let tasks = [];
  let editorKind = 'task'; // task | olympiad
  let editorOptions = [{ text: '', correct: true }, { text: '', correct: false }];
  let editorSections = [];
  let editorSectionIndex = 0;
  let editorBannerColor = '#7c3aed';

  const I18N = {
    ru: {
      adminPanel: 'Панель управления',
      login: 'Вход',
      loginDesc: 'Войдите аккаунтом BrainPay. Доступ только для создателей.',
      loginLabel: 'Логин / email',
      passLabel: 'Пароль',
      loginBtn: 'Войти',
      backToSite: 'Вернуться на сайт BrainPay',
      usersTab: 'Пользователи',
      tasksTab: 'Задания',
      olympiadsTab: 'Олимпиады',
      logout: 'Выйти',
      statUsers: 'Пользователей',
      statTasks: 'Заданий всего',
      statDone: 'Выполнено',
      usersTitle: 'Все пользователи',
      searchUser: 'Поиск по имени или логину',
      refresh: 'Обновить',
      create: 'Создать',
      thName: 'Имя и фамилия',
      thLogin: 'Логин',
      thRole: 'Роль',
      thCreated: 'Создан',
      thActions: 'Действия',
      thTask: 'Задание',
      thSubject: 'Предмет',
      thReward: 'Награда',
      thStatus: 'Статус',
      thDate: 'Дата',
      thDoneCount: 'Выполнили',
      usersEmpty: 'Пользователей пока нет',
      tasksEmpty: 'Заданий пока нет',
      olympiadsTitle: 'Все олимпиады',
      olympiadsEmpty: 'Пока олимпиад нет',
      tasksTitle: 'Все задания',
      createTask: 'Создание задания',
      createOlympiad: 'Создание олимпиады',
      loading: 'Загрузка…',
      roleStudent: 'Ученик',
      roleTeacher: 'Учитель',
      roleCreator: 'Создатель',
      statusAssigned: 'Назначено',
      statusAvailable: 'Доступно',
      statusSoon: 'Скоро',
      statusDone: 'Выполнено',
      markDone: 'Готово',
      markUndone: 'Вернуть',
      delete: 'Удалить',
      resetPass: 'Сбросить пароль',
      resetConfirm: 'Сбросить пароль пользователю {name}? Он получит временный пароль и должен будет сменить его при входе.',
      resetDone: 'Временный пароль для {name}:\n\n{pass}\n\nОн скопирован. Пароль показывается один раз — передайте его лично.',
      resetDoneToast: 'Пароль для {name} сброшен',
      confirmUser: 'Удалить пользователя {name}? Все его задания тоже удалятся.',
      confirmTask: 'Удалить задание «{title}»?',
      errFill: 'Введите логин и пароль',
      errAuth: 'Неверный логин или пароль',
      errAccess: 'Доступ только для создателей',
      errTitle: 'Введите название задания',
      errNet: 'Нет связи с сервером',
      errApiConfig: 'Сервер не настроен. Укажите адрес Worker в config.js.',
      serverSetup: 'Сайт почти готов. Нужна помощь взрослого на 1 минуту — открой файл «ПОМОГИ-ВЗРОСЛОМУ.txt».',
      errSession: 'Сессия истекла, войдите снова',
      savedRole: 'Роль обновлена',
      savedTask: 'Задание создано для всех',
      deletedUser: 'Пользователь удалён',
      deletedTask: 'Задание удалено',
      statusChanged: 'Статус обновлён',
      addPhoto: 'Добавить фото',
      answerLabel: 'Ответ',
      answerPlaceholder: 'Введите ответ',
      addOption: '+ Вариант',
      optionPlaceholder: 'Вариант ответа',
      taskType: 'Тип задания',
      typeChoice: 'Выборочное',
      typeText: 'Свой ответ',
      rewardMode: 'Награда',
      rewardAuto: 'По баллам (100 = 100 бобусов)',
      rewardManual: 'Сумму выберу сам',
      publish: 'Создать',
      taskNamePh: 'Название задания',
      taskBodyPh: 'Что нужно сделать...',
      bannerTitlePh: 'Заголовок',
      bannerSubPh: 'Подзаголовок',
      points: 'баллов',
      olympiadSoon: 'Олимпиады скоро можно будет создавать здесь',
      savedOlympiad: 'Олимпиада сохранена (черновик)',
      sectionNote: '1 раздел',
      addSection: '+ Раздел',
      prev: 'Назад',
      next: 'Далее',
      finish: 'Завершить',
      deleteSection: 'Удалить текущий раздел?',
    },
    kz: {
      adminPanel: 'Басқару панелі',
      login: 'Кіру',
      loginDesc: 'BrainPay аккаунтымен кіріңіз. Тек құрушыларға рұқсат.',
      loginLabel: 'Логин / email',
      passLabel: 'Құпия сөз',
      loginBtn: 'Кіру',
      backToSite: 'BrainPay сайтына оралу',
      usersTab: 'Пайдаланушылар',
      tasksTab: 'Тапсырмалар',
      olympiadsTab: 'Олимпиадалар',
      logout: 'Шығу',
      statUsers: 'Пайдаланушылар',
      statTasks: 'Барлық тапсырма',
      statDone: 'Орындалды',
      usersTitle: 'Барлық пайдаланушылар',
      searchUser: 'Аты немесе логині бойынша іздеу',
      refresh: 'Жаңарту',
      create: 'Жасау',
      thName: 'Аты-жөні',
      thLogin: 'Логин',
      thRole: 'Рөлі',
      thCreated: 'Құрылған',
      thActions: 'Әрекеттер',
      thTask: 'Тапсырма',
      thSubject: 'Пән',
      thReward: 'Сыйақы',
      thStatus: 'Мәртебе',
      thDate: 'Күні',
      thDoneCount: 'Орындағандар',
      usersEmpty: 'Әзірге пайдаланушы жоқ',
      tasksEmpty: 'Әзірге тапсырма жоқ',
      olympiadsTitle: 'Барлық олимпиадалар',
      olympiadsEmpty: 'Әзірге олимпиадалар жоқ',
      tasksTitle: 'Барлық тапсырмалар',
      createTask: 'Тапсырма жасау',
      createOlympiad: 'Олимпиада жасау',
      loading: 'Жүктелуде…',
      roleStudent: 'Оқушы',
      roleTeacher: 'Мұғалім',
      roleCreator: 'Құрушы',
      statusAssigned: 'Тағайындалды',
      statusAvailable: 'Қолжетімді',
      statusSoon: 'Жақында',
      statusDone: 'Орындалды',
      markDone: 'Дайын',
      markUndone: 'Қайтару',
      delete: 'Жою',
      resetPass: 'Құпия сөзді қалпына келтіру',
      resetConfirm: '{name} пайдаланушысының құпия сөзін қалпына келтіру керек пе? Ол уақытша құпия сөз алып, кіру кезінде оны ауыстыруы керек.',
      resetDone: '{name} үшін уақытша құпия сөз:\n\n{pass}\n\nОл көшірілді. Құпия сөз бір рет көрсетіледі — оны жеке беріңіз.',
      resetDoneToast: '{name} үшін құпия сөз қалпына келтірілді',
      confirmUser: '{name} пайдаланушысын жою керек пе? Оның тапсырмалары да жойылады.',
      confirmTask: '«{title}» тапсырмасын жою керек пе?',
      errFill: 'Логин мен құпия сөзді енгізіңіз',
      errAuth: 'Логин немесе құпия сөз қате',
      errAccess: 'Тек құрушыларға рұқсат',
      errTitle: 'Тапсырма атауын енгізіңіз',
      errNet: 'Сервермен байланыс жоқ',
      errApiConfig: 'Сервер бапталмаған. Worker мекенжайын config.js ішінде көрсетіңіз.',
      serverSetup: 'Сайт дайын болғалы тұр. Ересек адамның 1 минуттық көмегі керек — «ПОМОГИ-ВЗРОСЛОМУ.txt» файлын ашыңыз.',
      errSession: 'Сессия бітті, қайта кіріңіз',
      savedRole: 'Рөл жаңартылды',
      savedTask: 'Тапсырма барлығына құрылды',
      deletedUser: 'Пайдаланушы жойылды',
      deletedTask: 'Тапсырма жойылды',
      statusChanged: 'Мәртебе жаңартылды',
      addPhoto: 'Фото қосу',
      answerLabel: 'Жауап',
      answerPlaceholder: 'Жауапты енгізіңіз',
      addOption: '+ Нұсқа',
      optionPlaceholder: 'Жауап нұсқасы',
      taskType: 'Тапсырма түрі',
      typeChoice: 'Таңдамалы',
      typeText: 'Өз жауабы',
      rewardMode: 'Сыйақы',
      rewardAuto: 'Балл бойынша (100 = 100 бобус)',
      rewardManual: 'Соманы өзім таңдаймын',
      publish: 'Жасау',
      taskNamePh: 'Тапсырма атауы',
      taskBodyPh: 'Не істеу керек...',
      bannerTitlePh: 'Тақырып',
      bannerSubPh: 'Қосымша тақырып',
      points: 'балл',
      olympiadSoon: 'Олимпиадаларды мұнда жақында жасауға болады',
      savedOlympiad: 'Олимпиада сақталды (жоба)',
      sectionNote: '1 бөлім',
      addSection: '+ Бөлім',
      prev: 'Артқа',
      next: 'Кейінгі',
      finish: 'Аяқтау',
      deleteSection: 'Ағымдағы бөлімді жою керек пе?',
    },
  };

  function t(key) {
    const d = I18N[currentLang] || I18N.ru;
    return d[key] != null ? d[key] : (I18N.ru[key] != null ? I18N.ru[key] : key);
  }
  function applyTheme(mode) {
    let next = mode;
    if (!next) { try { next = localStorage.getItem(THEME_KEY); } catch (e) {} }
    if (next !== 'light' && next !== 'dark') next = 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
  }
  function toggleTheme() { applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); }

  function roleLabel(role) {
    if (role === 'Создатель') return t('roleCreator');
    if (role === 'Учитель') return t('roleTeacher');
    return t('roleStudent');
  }

  function applyLang(lang) {
    let next = lang;
    if (!next) { try { next = localStorage.getItem(LANG_KEY); } catch (e) {} }
    if (next !== 'kz') next = 'ru';
    currentLang = next;
    try { localStorage.setItem(LANG_KEY, next); } catch (e) {}
    document.documentElement.lang = next === 'kz' ? 'kk' : 'ru';
    const d = I18N[next] || I18N.ru;
    document.querySelectorAll('[data-i18n]').forEach((el) => { const k = el.dataset.i18n; if (d[k] != null) el.textContent = d[k]; });
    document.querySelectorAll('[data-i18n-ph]').forEach((el) => { const k = el.dataset.i18nPh; if (d[k] != null) el.setAttribute('placeholder', d[k]); });
    const lbl = $('langLabel'); if (lbl) lbl.textContent = next === 'kz' ? 'KZ' : 'RU';
    const al = $('authLangLabel'); if (al) al.textContent = next === 'kz' ? 'KZ' : 'RU';
    syncEditorTexts();
    if (users.length || tasks.length) { renderUsers(); renderTasks(); }
    updateDocTitle();
  }

  function updateDocTitle() {
    const key = $('admin-app').classList.contains('hidden') ? 'login' : 'adminPanel';
    document.title = 'BrainPay Admin — ' + t(key);
  }

  async function api(payload) {
    if (!API_CONFIGURED) throw new Error(t('errApiConfig'));
    try {
      const headers = { 'Content-Type': 'application/json' };
      const token = getToken();
      if (token) headers.Authorization = 'Bearer ' + token;
      const res = await fetch(API_URL, { method: 'POST', credentials: 'include', headers, body: JSON.stringify(payload || {}) });
      const data = await res.json().catch(() => null);
      if (!data) throw new Error('network');
      if (data.token) setToken(data.token);
      return data;
    } catch (e) { throw new Error('network'); }
  }

  const TOKEN_KEY = 'bp_admin_token';
  function getToken() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function setToken(token) { if (!token) return; try { localStorage.setItem(TOKEN_KEY, token); } catch (e) {} }
  function clearToken() { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} }

  function saveSession(user) {
    const s = { email: user.email, name: user.name || '', role: user.role || '', expiresAt: Date.now() + SESSION_MS };
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) {}
    return s;
  }
  function clearSession() { try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {} clearToken(); session = null; }
  function adminCall(action, extra) { if (!session) return Promise.reject(new Error('session')); return api(Object.assign({ action }, extra || {})); }

  function showAuth() { $('admin-app').classList.add('hidden'); $('admin-auth').classList.remove('hidden'); $('authPass').value = ''; updateDocTitle(); }
  function showApp() { $('admin-auth').classList.add('hidden'); $('admin-app').classList.remove('hidden'); $('whoami').textContent = session.name || session.email; updateDocTitle(); }
  function showAuthError(msg) { const box = $('authError'); box.textContent = msg; box.classList.add('show'); }
  function clearAuthError() { const box = $('authError'); box.textContent = ''; box.classList.remove('show'); }

  let toastTimer = null;
  function toast(msg, isError) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.toggle('error', !!isError);
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
  }

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
  function fmtDate(v) { if (!v) return '—'; const d = new Date(v); if (isNaN(d.getTime())) return String(v); return d.toLocaleDateString(currentLang === 'kz' ? 'kk-KZ' : 'ru-RU', { day:'2-digit', month:'2-digit', year:'numeric' }); }
  function fmtDateTime(v) { if (!v) return '—'; const d = new Date(v); if (isNaN(d.getTime())) return String(v); return d.toLocaleString(currentLang === 'kz' ? 'kk-KZ' : 'ru-RU', { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' }); }
  function statusDone(task) { const s = String(task.status || '').trim().toLowerCase(); return s === 'done' || s === 'completed' || s === 'выполнено' || s === 'true'; }
  function taskStartsMs(task) { if (!task || !task.starts) return 0; const ms = new Date(task.starts).getTime(); return isNaN(ms) ? 0 : ms; }
  function statusSoon(task) { return !statusDone(task) && taskStartsMs(task) > Date.now(); }
  function taskTitle(task) { return String(task.title || task.name || '—'); }
  function fmtReward(v) { const n = Math.max(0, Number(v) || 0); return n ? n.toLocaleString('ru-RU') + ' Bobusi' : '—'; }
  function userByEmail(email) { const e = String(email || '').toLowerCase(); return users.find((u) => String(u.email || '').toLowerCase() === e) || null; }
  async function loadAll(silent) {
    if (!silent) {
      $('usersBody').innerHTML = '<tr><td colspan="5">' + t('loading') + '</td></tr>';
      $('tasksBody').innerHTML = '<tr><td colspan="7">' + t('loading') + '</td></tr>';
    }
    try {
      const [u, tk] = await Promise.all([adminCall('adminUsers'), adminCall('adminTasks')]);
      if (!u || u.status !== 'ok') throw new Error((u && u.message) || t('errNet'));
      if (!tk || tk.status !== 'ok') throw new Error((tk && tk.message) || t('errNet'));
      users = Array.isArray(u.users) ? u.users : [];
      tasks = Array.isArray(tk.tasks) ? tk.tasks : [];
      renderAll();
    } catch (err) {
      if (String(err && err.message) === 'session' || (err && /доступ|access/i.test(err.message || ''))) {
        clearSession(); showAuth(); showAuthError(t('errSession')); return;
      }
      toast(t('errNet'), true);
      $('usersBody').innerHTML = '';
      $('tasksBody').innerHTML = '';
    }
  }

  function renderAll() { renderSummary(); renderUsers(); renderTasks(); renderOlympiads(); }

  function renderSummary() {
    const done = tasks.reduce((n, t) => n + (Number(t.doneCount) || 0), 0);
    $('statUsers').textContent = String(users.length);
    $('statTasks').textContent = String(tasks.length);
    $('statDone').textContent = String(done);
  }

  function renderUsers() {
    const body = $('usersBody');
    const q = ($('userSearch').value || '').trim().toLowerCase();
    const list = users.filter((u) => !q || (String(u.name || '') + ' ' + String(u.email || '')).toLowerCase().indexOf(q) !== -1);
    body.innerHTML = list.map((u) => {
      const isCreator = String(u.email || '').toLowerCase() === 'creator@example.invalid' || u.role === 'Создатель';
      const roleCell = isCreator
        ? '<span class="badge creator">' + esc(roleLabel('Создатель')) + '</span>'
        : '<select class="role-select" data-email="' + esc(u.email) + '">' + ROLES.map((r) => '<option value="' + esc(r) + '"' + (r === u.role ? ' selected' : '') + '>' + esc(roleLabel(r)) + '</option>').join('') + '</select>';
      const actions = isCreator
        ? '<span style="color:var(--muted);font-size:13px">—</span>'
        : '<button type="button" class="secondary-btn" data-reset-user="' + esc(u.email) + '">' + esc(t('resetPass')) + '</button> <button type="button" class="danger-btn" data-del-user="' + esc(u.email) + '">' + esc(t('delete')) + '</button>';
      return '<tr><td class="name-cell">' + esc(u.name || '—') + '</td><td class="login-cell">' + esc(u.email) + '</td><td>' + roleCell + '</td><td>' + esc(fmtDate(u.created)) + '</td><td class="actions">' + actions + '</td></tr>';
    }).join('');
    $('usersEmpty').classList.toggle('hidden', list.length !== 0);
  }

  function renderTasks() {
    const body = $('tasksBody');
    const sorted = tasks.slice().sort((a, b) => Number(b._row || 0) - Number(a._row || 0));
    body.innerHTML = sorted.map((task) => {
      const forAll = !String(task.email || '').trim();
      const done = !forAll && statusDone(task);
      const soon = statusSoon(task);
      const when = done ? (task.completed || task.assigned || task.created) : (taskStartsMs(task) ? task.starts : (task.assigned || task.created));
      const whenText = (!done && taskStartsMs(task)) ? fmtDateTime(when) : fmtDate(when);
      const badgeClass = done ? ' done' : soon ? ' soon' : '';
      const badgeText = done ? t('statusDone') : soon ? t('statusSoon') : (forAll ? t('statusAvailable') : t('statusAssigned'));
      const count = task.doneCount != null ? Number(task.doneCount) || 0 : 0;
      const toggle = forAll ? '' : '<button type="button" class="secondary-btn" data-toggle-task="' + esc(task._row) + '" data-done="' + (done ? 'false' : 'true') + '">' + esc(done ? t('markUndone') : t('markDone')) + '</button> ';
      return '<tr><td class="name-cell">' + esc(taskTitle(task)) + '</td><td>' + esc(task.subject || '—') + '</td><td>' + esc(fmtReward(task.reward)) + '</td><td><span class="badge' + badgeClass + '">' + esc(badgeText) + '</span></td><td>' + esc(whenText) + '</td><td>' + esc(count ? String(count) : '—') + '</td><td class="actions">' + toggle + '<button type="button" class="danger-btn" data-del-task="' + esc(task._row) + '" data-title="' + esc(taskTitle(task)) + '">' + esc(t('delete')) + '</button></td></tr>';
    }).join('');
    $('tasksEmpty').classList.toggle('hidden', sorted.length !== 0);
  }

  function renderOlympiads() {
    // Олимпиады пока используют отдельное хранилище на клиенте (UI-черновики), пока нет backend.
    const list = loadOlympiadDrafts();
    const body = $('olympiadsBody');
    body.innerHTML = list.map((o, idx) => {
      return '<tr><td class="name-cell">' + esc(o.title || '—') + '</td><td>' + esc(o.subject || '—') + '</td><td>' + esc(fmtReward(o.reward)) + '</td><td><span class="badge soon">Черновик</span></td><td>' + esc(fmtDate(o.created)) + '</td><td>—</td><td class="actions"><button type="button" class="danger-btn" data-del-olymp="' + idx + '">' + esc(t('delete')) + '</button></td></tr>';
    }).join('');
    $('olympiadsEmpty').classList.toggle('hidden', list.length !== 0);
  }

  function loadOlympiadDrafts() {
    try { const v = JSON.parse(localStorage.getItem('bp_olymp_drafts') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function saveOlympiadDrafts(list) { try { localStorage.setItem('bp_olymp_drafts', JSON.stringify(list)); } catch (e) {} }
  /* ---------- Dock ---------- */
  function moveDockLens(btn) {
    const dock = $('adminDock');
    const lens = $('adminDockLens');
    if (!dock || !lens || !btn) return;
    lens.style.width = btn.offsetWidth + 'px';
    lens.style.height = btn.offsetHeight + 'px';
    lens.style.transform = 'translate(' + btn.offsetLeft + 'px, ' + btn.offsetTop + 'px)';
  }

  function switchTab(name) {
    ['users', 'tasks', 'olympiads'].forEach((n) => {
      const panel = $('tab-' + n);
      if (panel) panel.classList.toggle('hidden', n !== name);
    });
    let active = null;
    document.querySelectorAll('#adminDock .dock-btn').forEach((b) => {
      const isActive = b.dataset.tab === name;
      b.classList.toggle('active', isActive);
      if (isActive) active = b;
    });
    if (active) requestAnimationFrame(() => moveDockLens(active));
  }

  /* ---------- Редактор: разделы ---------- */
  function defaultOptions() {
    return [{ text: '', correct: true }, { text: '', correct: false }];
  }

  function blankSection() {
    return { name: '', points: '', body: '', answer: '', type: 'text', options: defaultOptions(), rewardMode: 'auto', photoName: '' };
  }

  function cloneOptions(options) {
    return Array.isArray(options) && options.length
      ? options.map((o) => ({ text: String(o.text || ''), correct: !!o.correct }))
      : defaultOptions();
  }

  function writeCurrentSection() {
    if (!editorSections.length) return;
    const s = editorSections[editorSectionIndex];
    s.name = ($('editorTaskName') && $('editorTaskName').value || '').trim();
    s.points = ($('editorReward') && $('editorReward').value || '').trim();
    s.body = ($('editorTaskBody') && $('editorTaskBody').value || '').trim();
    s.answer = ($('editorAnswerInput') && $('editorAnswerInput').value || '').trim();
    s.photoName = ($('editorPhotoName') && $('editorPhotoName').textContent || '').trim();
    const type = document.querySelector('input[name="taskType"]:checked');
    s.type = type ? type.value : 'text';
    const reward = document.querySelector('input[name="rewardMode"]:checked');
    s.rewardMode = reward ? reward.value : 'auto';
    s.options = editorOptions.map((o) => ({ text: String(o.text || ''), correct: !!o.correct }));
  }

  function loadSection(index) {
    if (!editorSections.length) editorSections.push(blankSection());
    editorSectionIndex = Math.max(0, Math.min(index, editorSections.length - 1));
    const s = editorSections[editorSectionIndex];
    $('editorTaskName').value = s.name || '';
    $('editorReward').value = s.points || '';
    $('editorTaskBody').value = s.body || '';
    $('editorAnswerInput').value = s.answer || '';
    $('editorPhotoName').textContent = s.photoName || '';
    editorOptions = cloneOptions(s.options);
    const typeInput = document.querySelector('input[name="taskType"][value="' + (s.type || 'text') + '"]');
    if (typeInput) typeInput.checked = true;
    const rewardInput = document.querySelector('input[name="rewardMode"][value="' + (s.rewardMode || 'auto') + '"]');
    if (rewardInput) rewardInput.checked = true;
    renderOptions();
    syncAnswerMode();
    syncEditorTexts();
  }

  function syncFooter() {
    const btn = $('editorPublish');
    const note = $('editorSectionsNote');
    const prev = $('editorPrev');
    const total = Math.max(1, editorSections.length);
    const last = editorSectionIndex >= total - 1;
    if (btn) btn.textContent = (total > 1 && !last) ? t('next') : t('finish');
    if (note) {
      note.textContent = total === 1
        ? t('sectionNote')
        : (editorSectionIndex + 1) + ' / ' + total + ' ' + (currentLang === 'kz' ? 'бөлім' : 'раздел');
    }
    if (prev) prev.classList.toggle('hidden', editorSectionIndex === 0);
  }

  function syncEditorTexts() {
    const answer = $('editorAnswerInput');
    if (answer) answer.placeholder = t('answerPlaceholder');
    const name = $('editorTaskName'); if (name) name.placeholder = t('taskNamePh');
    const body = $('editorTaskBody'); if (body) body.placeholder = t('taskBodyPh');
    const suffix = document.querySelector('.editor-reward-suffix'); if (suffix) suffix.textContent = t('points');
    const add = $('addOptionBtn'); if (add) add.textContent = t('addOption');
    const addSectionBtn = $('editorAddSection'); if (addSectionBtn) addSectionBtn.textContent = t('addSection');
    const prev = $('editorPrev'); if (prev) prev.setAttribute('aria-label', t('prev'));
    document.querySelectorAll('[data-i18n="addPhoto"]').forEach((el) => { el.textContent = t('addPhoto'); });
    document.querySelectorAll('[data-i18n="answerLabel"]').forEach((el) => { el.textContent = t('answerLabel'); });
    document.querySelectorAll('[data-i18n="taskType"]').forEach((el) => { el.textContent = t('taskType'); });
    document.querySelectorAll('[data-i18n="typeChoice"]').forEach((el) => { el.textContent = t('typeChoice'); });
    document.querySelectorAll('[data-i18n="typeText"]').forEach((el) => { el.textContent = t('typeText'); });
    document.querySelectorAll('[data-i18n="rewardMode"]').forEach((el) => { el.textContent = t('rewardMode'); });
    document.querySelectorAll('[data-i18n="rewardAuto"]').forEach((el) => { el.textContent = t('rewardAuto'); });
    document.querySelectorAll('[data-i18n="rewardManual"]').forEach((el) => { el.textContent = t('rewardManual'); });
    const head = $('editorHeading');
    if (head && $('editor') && !$('editor').classList.contains('hidden')) {
      head.textContent = editorKind === 'olympiad' ? t('createOlympiad') : t('createTask');
    }
    if (editorOptions.length) renderOptions();
    syncFooter();
  }

  function syncAnswerMode() {
    const choice = $('typeChoice');
    const isChoice = !!(choice && choice.checked);
    $('editorAnswerInput').classList.toggle('hidden', isChoice);
    $('editorOptions').classList.toggle('hidden', !isChoice);
    $('addOptionBtn').classList.toggle('hidden', !isChoice);
    const label = document.querySelector('[data-i18n="answerLabel"]');
    if (label) label.textContent = isChoice ? t('typeChoice') : t('answerLabel');
  }

  function renderOptions() {
    const box = $('editorOptions');
    if (!box) return;
    box.innerHTML = editorOptions.map((o, i) =>
      '<div class="option-row" data-opt="' + i + '">' +
        '<button type="button" class="option-radio ' + (o.correct ? 'selected' : '') + '" data-correct="' + i + '" aria-label="Правильный ответ"></button>' +
        '<input class="option-input" data-option="' + i + '" value="' + esc(o.text) + '" placeholder="' + esc(t('optionPlaceholder')) + '">' +
        '<button type="button" class="option-del" data-del-opt="' + i + '">×</button>' +
      '</div>'
    ).join('');
  }

  function openEditor(kind) {
    editorKind = kind;
    editorSections = [blankSection()];
    editorSectionIndex = 0;
    editorBannerColor = '#7c3aed';
    const banner = $('editorBanner');
    if (banner) banner.style.setProperty('--banner', editorBannerColor);
    const dot = $('bannerColorDot');
    if (dot) dot.style.background = editorBannerColor;
    const bannerTitle = $('editorBannerTitle');
    const bannerSub = $('editorBannerSub');
    if (bannerTitle) { bannerTitle.value = ''; bannerTitle.placeholder = t('bannerTitlePh'); }
    if (bannerSub) { bannerSub.value = ''; bannerSub.placeholder = t('bannerSubPh'); }
    const photoInput = $('editorPhotoInput');
    if (photoInput) photoInput.value = '';
    const head = $('editorHeading');
    if (head) head.textContent = kind === 'olympiad' ? t('createOlympiad') : t('createTask');
    $('editor').classList.remove('hidden');
    loadSection(0);
    requestAnimationFrame(() => { if (bannerTitle) bannerTitle.focus(); });
  }

  function closeEditor() {
    writeCurrentSection();
    $('editor').classList.add('hidden');
    $('colorPop').classList.add('hidden');
  }

  function addSection() {
    writeCurrentSection();
    editorSections.push(blankSection());
    loadSection(editorSections.length - 1);
  }

  function deleteCurrentSection() {
    if (editorSections.length <= 1) { closeEditor(); return; }
    if (!confirm(t('deleteSection'))) return;
    editorSections.splice(editorSectionIndex, 1);
    loadSection(Math.min(editorSectionIndex, editorSections.length - 1));
  }

  function validateCurrentSection() {
    writeCurrentSection();
    const s = editorSections[editorSectionIndex];
    if (!s || !s.name) { toast(t('errTitle'), true); return false; }
    return true;
  }

  function subjectFrom(text) {
    const v = String(text || '').toLowerCase();
    if (/матем|math|алгебр|геометр/.test(v)) return 'Математика';
    if (/рус|язык|литератур|reading/.test(v)) return 'Русский язык';
    return 'Естествознание';
  }

  function publishEditor() {
    if (!validateCurrentSection()) return;
    const sections = editorSections.map((s) => JSON.parse(JSON.stringify(s)));
    const totalReward = sections.reduce((n, s) => n + (Number(s.points) || 0), 0);
    const reward = isFinite(totalReward) ? totalReward : 0;
    const bannerTitle = ($('editorBannerTitle').value || '').trim() || sections[0].name;
    const bannerSub = ($('editorBannerSub').value || '').trim();

    if (editorKind === 'olympiad') {
      const list = loadOlympiadDrafts();
      list.unshift({
        id: 'draft-' + Date.now(),
        title: bannerTitle,
        subject: bannerSub || subjectFrom(bannerTitle),
        reward: reward,
        body: sections[0].body || '',
        color: editorBannerColor,
        sections: sections,
        created: new Date().toISOString(),
      });
      saveOlympiadDrafts(list);
      renderOlympiads();
      toast(t('savedOlympiad'));
      closeEditor();
      return;
    }

    const payload = {
      title: bannerTitle,
      subject: subjectFrom(bannerSub || bannerTitle),
      reward: reward,
      description: sections[0].body || '',
      bannerTitle: bannerTitle,
      bannerSub: bannerSub,
      bannerColor: editorBannerColor,
      answer: sections[0].answer || '',
      answerType: sections[0].type || 'text',
      options: sections[0].options || [],
      sections: sections,
    };
    const btn = $('editorPublish');
    btn.disabled = true;
    adminCall('adminCreateTask', payload)
      .then((res) => {
        if (!res || res.status !== 'ok') throw new Error((res && res.message) || t('errNet'));
        toast(t('savedTask'));
        closeEditor();
        return loadAll(true);
      })
      .catch((err) => toast((err && err.message) || t('errNet'), true))
      .finally(() => { btn.disabled = false; syncFooter(); });
  }

  function advanceOrPublish() {
    if (!validateCurrentSection()) return;
    const total = editorSections.length;
    if (total > 1 && editorSectionIndex < total - 1) {
      loadSection(editorSectionIndex + 1);
      return;
    }
    publishEditor();
  }

  /* ---------- Вход ---------- */
  $('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAuthError();
    let login = $('authLogin').value.trim();
    const pass = $('authPass').value;
    if (!login || !pass) { showAuthError(t('errFill')); return; }
    if (login.indexOf('@') === -1) login += EMAIL_DOMAIN;

    const btn = $('authSubmit');
    btn.disabled = true;
    btn.textContent = t('loading');
    try {
      const res = await api({ action: 'adminLogin', email: login, password: pass });
      if (!res || res.status !== 'ok' || !res.user) {
        showAuthError((res && res.message) || t('errAuth'));
        const h = await api({ action: 'health' });
        if (h && h.gas && h.gas !== 'ready') showAuthError(t('serverSetup'));
        return;
      }
      if (res.user.role !== 'Создатель') {
        showAuthError(t('errAccess'));
        return;
      }
      session = saveSession(res.user);
      $('authPass').value = '';
      showApp();
      switchTab('users');
      await loadAll();
    } catch (err) {
      showAuthError(err && err.message ? err.message : t('errNet'));
    } finally {
      btn.disabled = false;
      btn.textContent = t('loginBtn');
    }
  });

  $('passEye').addEventListener('click', () => {
    const input = $('authPass');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    $('passEye').classList.toggle('shown', show);
  });

  $('logoutBtn').addEventListener('click', () => {
    api({ action: 'adminLogout' }).catch(() => {});
    clearSession();
    users = [];
    tasks = [];
    showAuth();
  });

  /* ---------- Переключатели ---------- */
  $('themeToggle').addEventListener('click', toggleTheme);
  $('authTheme').addEventListener('click', toggleTheme);
  $('langToggle').addEventListener('click', () => applyLang(currentLang === 'ru' ? 'kz' : 'ru'));
  $('authLang').addEventListener('click', () => applyLang(currentLang === 'ru' ? 'kz' : 'ru'));

  /* ---------- Вкладки и данные ---------- */
  $('adminDock').addEventListener('click', (e) => {
    const btn = e.target.closest('.dock-btn');
    if (btn) switchTab(btn.dataset.tab);
  });
  $('reloadUsers').addEventListener('click', () => loadAll());
  $('reloadTasks').addEventListener('click', () => loadAll());
  $('userSearch').addEventListener('input', renderUsers);
  window.addEventListener('resize', () => {
    const active = document.querySelector('#adminDock .dock-btn.active');
    if (active) moveDockLens(active);
  });

  $('usersBody').addEventListener('change', async (e) => {
    const sel = e.target.closest('.role-select');
    if (!sel) return;
    const email = sel.dataset.email;
    const role = sel.value;
    sel.disabled = true;
    try {
      const res = await adminCall('adminSetRole', { targetEmail: email, role: role });
      if (!res || res.status !== 'ok') throw new Error((res && res.message) || t('errNet'));
      const u = userByEmail(email);
      if (u) u.role = role;
      toast(t('savedRole'));
    } catch (err) {
      toast((err && err.message) || t('errNet'), true);
      await loadAll(true);
    } finally {
      sel.disabled = false;
    }
  });

  $('usersBody').addEventListener('click', async (e) => {
    const resetBtn = e.target.closest('[data-reset-user]');
    if (resetBtn) {
      const email = resetBtn.dataset.resetUser;
      const u = userByEmail(email);
      const name = u && u.name ? u.name : email;
      if (!confirm(t('resetConfirm').replace('{name}', name))) return;
      resetBtn.disabled = true;
      try {
        const res = await adminCall('adminResetPassword', { email: email });
        if (!res || res.status !== 'ok' || !res.tempPassword) {
          throw new Error((res && res.message) || t('errNet'));
        }
        try { await navigator.clipboard.writeText(res.tempPassword); } catch (err) {}
        alert(t('resetDone').replace('{name}', name).replace('{pass}', res.tempPassword));
        toast(t('resetDoneToast').replace('{name}', name));
        if (u) u.mustChange = true;
        renderUsers();
      } catch (err) {
        toast((err && err.message) || t('errNet'), true);
      } finally {
        resetBtn.disabled = false;
      }
      return;
    }

    const btn = e.target.closest('[data-del-user]');
    if (!btn) return;
    const email = btn.dataset.delUser;
    const u = userByEmail(email);
    const name = u && u.name ? u.name : email;
    if (!confirm(t('confirmUser').replace('{name}', name))) return;
    btn.disabled = true;
    try {
      const res = await adminCall('adminDeleteUser', { targetEmail: email });
      if (!res || res.status !== 'ok') throw new Error((res && res.message) || t('errNet'));
      toast(t('deletedUser'));
      await loadAll(true);
    } catch (err) {
      toast((err && err.message) || t('errNet'), true);
      btn.disabled = false;
    }
  });

  $('tasksBody').addEventListener('click', async (e) => {
    const toggle = e.target.closest('[data-toggle-task]');
    if (toggle) {
      const row = toggle.dataset.toggleTask;
      const done = toggle.dataset.done === 'true';
      toggle.disabled = true;
      try {
        const res = await adminCall('adminSetTaskStatus', { row: row, done: done ? 'true' : 'false' });
        if (!res || res.status !== 'ok') throw new Error((res && res.message) || t('errNet'));
        toast(t('statusChanged'));
        await loadAll(true);
      } catch (err) {
        toast((err && err.message) || t('errNet'), true);
        toggle.disabled = false;
      }
      return;
    }
    const del = e.target.closest('[data-del-task]');
    if (!del) return;
    const row = del.dataset.delTask;
    const title = del.dataset.title || '';
    if (!confirm(t('confirmTask').replace('{title}', title))) return;
    del.disabled = true;
    try {
      const res = await adminCall('adminDeleteTask', { row: row });
      if (!res || res.status !== 'ok') throw new Error((res && res.message) || t('errNet'));
      toast(t('deletedTask'));
      await loadAll(true);
    } catch (err) {
      toast((err && err.message) || t('errNet'), true);
      del.disabled = false;
    }
  });

  $('olympiadsBody').addEventListener('click', async (e) => {
    const del = e.target.closest('[data-del-olymp]');
    if (!del) return;
    const idx = Number(del.dataset.delOlymp);
    const list = loadOlympiadDrafts();
    if (idx < 0 || idx >= list.length) return;
    if (!confirm(t('confirmTask').replace('{title}', list[idx].title || ''))) return;
    list.splice(idx, 1);
    saveOlympiadDrafts(list);
    renderOlympiads();
    toast(t('deletedTask'));
  });

  /* ---------- События редактора ---------- */
  $('openCreateTask').addEventListener('click', () => openEditor('task'));
  $('openCreateOlympiad').addEventListener('click', () => openEditor('olympiad'));
  $('editorClose').addEventListener('click', closeEditor);
  $('editorPublish').addEventListener('click', advanceOrPublish);
  $('editorDelete').addEventListener('click', deleteCurrentSection);
  $('editorAddSection').addEventListener('click', addSection);
  $('editorPrev').addEventListener('click', () => { writeCurrentSection(); loadSection(editorSectionIndex - 1); });
  $('bannerColorBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    $('colorPop').classList.toggle('hidden');
  });
  $('colorPop').addEventListener('click', (e) => {
    const chip = e.target.closest('.color-chip');
    if (!chip) return;
    editorBannerColor = chip.dataset.color || '#7c3aed';
    $('editorBanner').style.setProperty('--banner', editorBannerColor);
    $('bannerColorDot').style.background = editorBannerColor;
    $('colorPop').classList.add('hidden');
  });
  document.addEventListener('click', (e) => {
    const pop = $('colorPop');
    if (!pop || pop.classList.contains('hidden')) return;
    if (pop.contains(e.target) || e.target.closest('#bannerColorBtn')) return;
    pop.classList.add('hidden');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    $('colorPop').classList.add('hidden');
    if (!$('editor').classList.contains('hidden')) closeEditor();
  });
  document.querySelectorAll('input[name="taskType"]').forEach((el) => el.addEventListener('change', () => {
    writeCurrentSection();
    syncAnswerMode();
    syncFooter();
  }));
  document.querySelectorAll('input[name="rewardMode"]').forEach((el) => el.addEventListener('change', writeCurrentSection));
  $('addOptionBtn').addEventListener('click', () => { editorOptions.push({ text: '', correct: false }); renderOptions(); });
  $('editorOptions').addEventListener('click', (e) => {
    const radio = e.target.closest('[data-correct]');
    if (radio) {
      const i = Number(radio.dataset.correct);
      editorOptions.forEach((o, j) => { o.correct = i === j; });
      renderOptions();
      return;
    }
    const del = e.target.closest('[data-del-opt]');
    if (del && editorOptions.length > 2) { editorOptions.splice(Number(del.dataset.delOpt), 1); renderOptions(); }
  });
  $('editorOptions').addEventListener('input', (e) => {
    const input = e.target.closest('[data-option]');
    if (input) editorOptions[Number(input.dataset.option)].text = input.value;
  });
  $('editorPhotoInput').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    $('editorPhotoName').textContent = f ? f.name : '';
    writeCurrentSection();
  });

  /* ---------- Старт ---------- */
  applyTheme();
  applyLang();

  (async function boot() {
    try {
      const res = await api({ action: 'adminSession' });
      if (res && res.status === 'ok' && res.user) {
        session = saveSession(res.user);
        showApp();
        switchTab('users');
        await loadAll();
        return;
      }
    } catch (e) {}
    clearSession();
    showAuth();
    try {
      const h = await api({ action: 'health' });
      if (h && h.gas && h.gas !== 'ready') showAuthError(t('serverSetup'));
    } catch (e) {}
  })();
})();