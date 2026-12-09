/* =========================================
   BRAINPAY ADMIN — вход без регистрации,
   пользователи, роли, задания.
   ========================================= */

(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const GAS_URL = 'https://script.google.com/macros/s/AKfycbz4sUEcehfkBPyt-bFzRC3sLfrZMufC-Ni5UUIKVowfkuC8bsrJw9CH1m5NRHZEd7VIgA/exec';
  const EMAIL_DOMAIN = '@brain.pay';
  const SESSION_KEY = 'bp_admin_session';
  const SESSION_MS = 8 * 60 * 60 * 1000;
  const THEME_KEY = 'bp_theme';
  const LANG_KEY = 'bp_lang';
  const ROLES = ['Ученик', 'Учитель', 'Создатель'];

  let currentLang = 'ru';
  let session = null;
  let users = [];
  let tasks = [];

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
      logout: 'Выйти',
      statUsers: 'Пользователей',
      statTasks: 'Заданий всего',
      statDone: 'Выполнено',
      usersTitle: 'Все пользователи',
      searchUser: 'Поиск по имени или логину',
      refresh: 'Обновить',
      thName: 'Имя и фамилия',
      thLogin: 'Логин',
      thRole: 'Роль',
      thCreated: 'Создан',
      thActions: 'Действия',
      thTask: 'Задание',
      thSubject: 'Предмет',
      thUser: 'Пользователь',
      thReward: 'Награда',
      thStatus: 'Статус',
      thDate: 'Дата',
      thDoneCount: 'Выполнили',
      usersEmpty: 'Пользователей пока нет',
      tasksEmpty: 'Заданий пока нет',
      newTask: 'Новое задание',
      taskTitlePh: 'Название задания',
      taskRewardPh: 'Bobusi за задание',
      taskStartTitle: 'Когда задание станет доступно',
      assign: 'Назначить',
      tasksTitle: 'Все задания',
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
      confirmUser: 'Удалить пользователя {name}? Все его задания тоже удалятся.',
      confirmTask: 'Удалить задание «{title}»?',
      errFill: 'Введите логин и пароль',
      errAuth: 'Неверный логин или пароль',
      errAccess: 'Доступ только для создателей',
      errSubject: 'Выберите предмет',
      errTitle: 'Введите название задания',
      errReward: 'Укажите награду в Bobusi',
      errNet: 'Нет связи с сервером',
      errSession: 'Сессия истекла, войдите снова',
      savedRole: 'Роль обновлена',
      savedTask: 'Задание создано для всех',
      deletedUser: 'Пользователь удалён',
      deletedTask: 'Задание удалено',
      statusChanged: 'Статус обновлён',
      noUsers: 'Сначала должен появиться хотя бы один пользователь',
      pickUser: 'Выберите пользователя',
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
      logout: 'Шығу',
      statUsers: 'Пайдаланушылар',
      statTasks: 'Барлық тапсырма',
      statDone: 'Орындалды',
      usersTitle: 'Барлық пайдаланушылар',
      searchUser: 'Аты немесе логині бойынша іздеу',
      refresh: 'Жаңарту',
      thName: 'Аты-жөні',
      thLogin: 'Логин',
      thRole: 'Рөлі',
      thCreated: 'Құрылған',
      thActions: 'Әрекеттер',
      thTask: 'Тапсырма',
      thSubject: 'Пән',
      thUser: 'Пайдаланушы',
      thReward: 'Сыйақы',
      thStatus: 'Мәртебе',
      thDate: 'Күні',
      thDoneCount: 'Орындағандар',
      usersEmpty: 'Әзірге пайдаланушы жоқ',
      tasksEmpty: 'Әзірге тапсырма жоқ',
      newTask: 'Жаңа тапсырма',
      taskTitlePh: 'Тапсырма атауы',
      taskRewardPh: 'Тапсырма үшін Bobusi',
      taskStartTitle: 'Тапсырма қашан қолжетімді болады',
      assign: 'Тағайындау',
      tasksTitle: 'Барлық тапсырмалар',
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
      confirmUser: '{name} пайдаланушысын жою керек пе? Оның тапсырмалары да жойылады.',
      confirmTask: '«{title}» тапсырмасын жою керек пе?',
      errFill: 'Логин мен құпия сөзді енгізіңіз',
      errAuth: 'Логин немесе құпия сөз қате',
      errAccess: 'Тек құрушыларға рұқсат',
      errSubject: 'Пәнді таңдаңыз',
      errTitle: 'Тапсырма атауын енгізіңіз',
      errReward: 'Bobusi мөлшерін көрсетіңіз',
      errNet: 'Сервермен байланыс жоқ',
      errSession: 'Сессия бітті, қайта кіріңіз',
      savedRole: 'Рөл жаңартылды',
      savedTask: 'Тапсырма барлығына құрылды',
      deletedUser: 'Пайдаланушы жойылды',
      deletedTask: 'Тапсырма жойылды',
      statusChanged: 'Мәртебе жаңартылды',
      noUsers: 'Алдымен кемінде бір пайдаланушы болуы керек',
      pickUser: 'Пайдаланушыны таңдаңыз',
    },
  };

  function t(key) {
    const d = I18N[currentLang] || I18N.ru;
    return d[key] != null ? d[key] : (I18N.ru[key] != null ? I18N.ru[key] : key);
  }

  /* ---------- Тема и язык ---------- */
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
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const k = el.dataset.i18n;
      if (d[k] != null) el.textContent = d[k];
    });
    document.querySelectorAll('[data-i18n-ph]').forEach((el) => {
      const k = el.dataset.i18nPh;
      if (d[k] != null) el.setAttribute('placeholder', d[k]);
    });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const k = el.dataset.i18nTitle;
      if (d[k] != null) el.setAttribute('title', d[k]);
    });
    const lbl = $('langLabel');
    if (lbl) lbl.textContent = next === 'kz' ? 'KZ' : 'RU';
    const al = $('authLangLabel');
    if (al) al.textContent = next === 'kz' ? 'KZ' : 'RU';
    if (users.length || tasks.length) {
      renderUsers();
      renderTasks();
    }
    updateDocTitle();
  }

  function updateDocTitle() {
    const key = $('admin-app').classList.contains('hidden') ? 'login' : 'adminPanel';
    document.title = 'BrainPay Admin — ' + t(key);
  }

  /* ---------- JSONP ---------- */
  function jsonp(payload) {
    return new Promise((resolve, reject) => {
      const cb = 'bpAdminCb_' + Math.random().toString(36).slice(2);
      const url = new URL(GAS_URL);
      Object.keys(payload).forEach((k) => {
        if (payload[k] != null) url.searchParams.set(k, String(payload[k]));
      });
      url.searchParams.set('callback', cb);
      url.searchParams.set('_t', String(Date.now()));

      const script = document.createElement('script');
      let done = false;
      const finish = (fn, arg) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { delete window[cb]; } catch (e) { window[cb] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
        fn(arg);
      };
      const timer = setTimeout(() => finish(reject, new Error('timeout')), 20000);
      window[cb] = (data) => finish(resolve, data);
      script.onerror = () => finish(reject, new Error('network'));
      script.src = url.toString();
      document.body.appendChild(script);
    });
  }

  /* ---------- Сессия ---------- */
  function readSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (!s || !s.email || !s.pass) return null;
      if (s.expiresAt && Date.now() >= s.expiresAt) {
        sessionStorage.removeItem(SESSION_KEY);
        return null;
      }
      return s;
    } catch (e) { return null; }
  }

  function saveSession(user, pass) {
    const s = {
      email: user.email,
      name: user.name || '',
      role: user.role || '',
      pass: pass,
      expiresAt: Date.now() + SESSION_MS,
    };
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) {}
    return s;
  }

  function clearSession() {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
    session = null;
  }

  function adminCall(action, extra) {
    if (!session) return Promise.reject(new Error('session'));
    const p = Object.assign({
      action: action,
      adminEmail: session.email,
      adminPass: session.pass,
    }, extra || {});
    return jsonp(p);
  }

  /* ---------- Интерфейс ---------- */
  function showAuth() {
    $('admin-app').classList.add('hidden');
    $('admin-auth').classList.remove('hidden');
    $('authPass').value = '';
    updateDocTitle();
  }

  function showApp() {
    $('admin-auth').classList.add('hidden');
    $('admin-app').classList.remove('hidden');
    $('whoami').textContent = session.name || session.email;
    updateDocTitle();
  }

  function showAuthError(msg) {
    const box = $('authError');
    box.textContent = msg;
    box.classList.add('show');
  }

  function clearAuthError() {
    const box = $('authError');
    box.textContent = '';
    box.classList.remove('show');
  }

  let toastTimer = null;
  function toast(msg, isError) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.toggle('error', !!isError);
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function fmtDate(v) {
    if (!v) return '—';
    const d = new Date(v);
    if (isNaN(d.getTime())) return String(v);
    return d.toLocaleDateString(currentLang === 'kz' ? 'kk-KZ' : 'ru-RU', {
      day: '2-digit', month: '2-digit', year: 'numeric',
    });
  }

  function fmtDateTime(v) {
    if (!v) return '—';
    const d = new Date(v);
    if (isNaN(d.getTime())) return String(v);
    return d.toLocaleString(currentLang === 'kz' ? 'kk-KZ' : 'ru-RU', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  }

  function statusDone(task) {
    const s = String(task.status || '').trim().toLowerCase();
    return s === 'done' || s === 'completed' || s === 'выполнено' || s === 'true';
  }

  function taskStartsMs(task) {
    if (!task || !task.starts) return 0;
    const ms = new Date(task.starts).getTime();
    return isNaN(ms) ? 0 : ms;
  }

  function statusSoon(task) {
    return !statusDone(task) && taskStartsMs(task) > Date.now();
  }

  function taskTitle(task) {
    return String(task.title || task.name || '—');
  }

  function fmtReward(v) {
    const n = Math.max(0, Number(v) || 0);
    return n ? n.toLocaleString('ru-RU') + ' Bobusi' : '—';
  }

  function userByEmail(email) {
    const e = String(email || '').toLowerCase();
    return users.find((u) => String(u.email || '').toLowerCase() === e) || null;
  }

  /* ---------- Данные ---------- */
  async function loadAll(silent) {
    if (!silent) {
      $('usersBody').innerHTML = '<tr><td colspan="5">' + t('loading') + '</td></tr>';
      $('tasksBody').innerHTML = '<tr><td colspan="7">' + t('loading') + '</td></tr>';
    }
    try {
      const [u, tk] = await Promise.all([
        adminCall('adminUsers'),
        adminCall('adminTasks'),
      ]);
      if (!u || u.status !== 'ok') throw new Error((u && u.message) || t('errNet'));
      if (!tk || tk.status !== 'ok') throw new Error((tk && tk.message) || t('errNet'));
      users = Array.isArray(u.users) ? u.users : [];
      tasks = Array.isArray(tk.tasks) ? tk.tasks : [];
      renderAll();
    } catch (err) {
      if (String(err && err.message) === 'session' || (err && /доступ|access/i.test(err.message || ''))) {
        clearSession();
        showAuth();
        showAuthError(t('errSession'));
        return;
      }
      toast(t('errNet'), true);
      $('usersBody').innerHTML = '';
      $('tasksBody').innerHTML = '';
    }
  }

  function renderAll() {
    renderSummary();
    renderUsers();
    renderTasks();
    renderTaskForm();
  }

  function renderSummary() {
    // «Выполнено» — сколько всего прохождений заданий учениками.
    const done = tasks.reduce((n, t) => n + (Number(t.doneCount) || 0), 0);
    $('statUsers').textContent = String(users.length);
    $('statTasks').textContent = String(tasks.length);
    $('statDone').textContent = String(done);
  }

  function renderUsers() {
    const body = $('usersBody');
    const q = ($('userSearch').value || '').trim().toLowerCase();
    const list = users.filter((u) => {
      if (!q) return true;
      return (String(u.name || '') + ' ' + String(u.email || '')).toLowerCase().indexOf(q) !== -1;
    });
    body.innerHTML = list.map((u) => {
      const isCreator = String(u.email || '').toLowerCase() === 'creator@example.invalid' || u.role === 'Создатель';
      const roleCell = isCreator
        ? '<span class="badge creator">' + esc(roleLabel('Создатель')) + '</span>'
        : '<select class="role-select" data-email="' + esc(u.email) + '">' +
            ROLES.map((r) => '<option value="' + esc(r) + '"' + (r === u.role ? ' selected' : '') + '>' + esc(roleLabel(r)) + '</option>').join('') +
          '</select>';
      const actions = isCreator
        ? '<span style="color:var(--muted);font-size:13px">—</span>'
        : '<button type="button" class="danger-btn" data-del-user="' + esc(u.email) + '">' + esc(t('delete')) + '</button>';
      return '<tr>' +
        '<td class="name-cell">' + esc(u.name || '—') + '</td>' +
        '<td class="login-cell">' + esc(u.email) + '</td>' +
        '<td>' + roleCell + '</td>' +
        '<td>' + esc(fmtDate(u.created)) + '</td>' +
        '<td class="actions">' + actions + '</td>' +
      '</tr>';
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
      const when = done
        ? (task.completed || task.assigned || task.created)
        : (taskStartsMs(task) ? task.starts : (task.assigned || task.created));
      const whenText = (!done && taskStartsMs(task)) ? fmtDateTime(when) : fmtDate(when);
      const badgeClass = done ? ' done' : soon ? ' soon' : '';
      const badgeText = done ? t('statusDone') : soon ? t('statusSoon') : (forAll ? t('statusAvailable') : t('statusAssigned'));
      const count = task.doneCount != null ? Number(task.doneCount) || 0 : 0;
      const toggle = forAll ? '' :
        '<button type="button" class="secondary-btn" data-toggle-task="' + esc(task._row) + '" data-done="' + (done ? 'false' : 'true') + '">' + esc(done ? t('markUndone') : t('markDone')) + '</button> ';
      return '<tr>' +
        '<td class="name-cell">' + esc(taskTitle(task)) + '</td>' +
        '<td>' + esc(task.subject || '—') + '</td>' +
        '<td>' + esc(fmtReward(task.reward)) + '</td>' +
        '<td><span class="badge' + badgeClass + '">' + esc(badgeText) + '</span></td>' +
        '<td>' + esc(whenText) + '</td>' +
        '<td>' + esc(count ? String(count) : '—') + '</td>' +
        '<td class="actions">' +
          toggle +
          '<button type="button" class="danger-btn" data-del-task="' + esc(task._row) + '" data-title="' + esc(taskTitle(task)) + '">' + esc(t('delete')) + '</button>' +
        '</td>' +
      '</tr>';
    }).join('');
    $('tasksEmpty').classList.toggle('hidden', sorted.length !== 0);
  }

  // Задания создаются сразу для всех, поэтому поля формы всегда доступны.
  function renderTaskForm() {
    $('taskSubject').disabled = false;
    $('taskTitle').disabled = false;
    $('taskReward').disabled = false;
    $('taskStart').disabled = false;
    $('taskForm').querySelector('button[type="submit"]').disabled = false;
  }

  /* ---------- Вкладки ---------- */
  function switchTab(name) {
    const isUsers = name === 'users';
    $('tab-users').classList.toggle('hidden', !isUsers);
    $('tab-tasks').classList.toggle('hidden', isUsers);
    document.querySelectorAll('.tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === name);
    });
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
      const res = await jsonp({ action: 'login', email: login, pass: pass });
      if (!res || res.status !== 'ok' || !res.user) {
        showAuthError((res && res.message) || t('errAuth'));
        return;
      }
      if (res.user.role !== 'Создатель') {
        showAuthError(t('errAccess'));
        return;
      }
      session = saveSession(res.user, pass);
      $('authPass').value = '';
      showApp();
      switchTab('users');
      await loadAll();
    } catch (err) {
      showAuthError(err && err.message === 'timeout' ? t('errNet') : t('errNet'));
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

  /* ---------- Вкладки ---------- */
  $('adminTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab');
    if (btn) switchTab(btn.dataset.tab);
  });

  /* ---------- Пользователи ---------- */
  $('reloadUsers').addEventListener('click', () => loadAll());
  $('reloadTasks').addEventListener('click', () => loadAll());
  $('userSearch').addEventListener('input', renderUsers);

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

  /* ---------- Задания ---------- */
  $('taskForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const subject = $('taskSubject').value;
    const title = $('taskTitle').value.trim();
    const rewardRaw = $('taskReward').value.trim();
    const startRaw = $('taskStart').value;
    if (!title) { toast(t('errTitle'), true); return; }
    if (!subject) { toast(t('errSubject'), true); return; }
    const reward = Number(rewardRaw);
    if (rewardRaw === '' || isNaN(reward) || reward < 0) { toast(t('errReward'), true); return; }

    const payload = {
      title: title,
      subject: subject,
      reward: reward,
    };
    if (startRaw) {
      const start = new Date(startRaw);
      if (!isNaN(start.getTime())) payload.starts = start.toISOString();
    }

    const btn = $('taskForm').querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const res = await adminCall('adminCreateTask', payload);
      if (!res || res.status !== 'ok') throw new Error((res && res.message) || t('errNet'));
      $('taskTitle').value = '';
      $('taskReward').value = '';
      $('taskStart').value = '';
      toast(t('savedTask'));
      await loadAll(true);
    } catch (err) {
      toast((err && err.message) || t('errNet'), true);
    } finally {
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

  /* ---------- Старт ---------- */
  applyTheme();
  applyLang();
  session = readSession();
  if (session) {
    showApp();
    switchTab('users');
    loadAll();
  } else {
    showAuth();
  }
})();
