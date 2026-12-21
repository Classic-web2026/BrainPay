/**
 * BrainPay Beta Server v1 — сервер на Google Sheets.
 * Вкладка users:
 *   email, pass, name, role, created, pass_hash, salt, iter, must_change
 *
 * Пароли больше не хранятся в открытом виде. Колонка pass оставлена
 * только для миграции старых аккаунтов: Worker хеширует пароль при
 * первом успешном входе и очищает pass. Новые аккаунты пишут только
 * pass_hash + salt + iter. Проверка пароля выполняется в Worker.
 *
 * Все действия с данными требуют секрет WORKER_SECRET (Script Property).
 * Прямые вызовы из браузера без секрета отклоняются.
 *
 * Структура вкладки tasks (задания создаются сразу для всех учеников):
 *   id, email, title, status, assigned, completed, created, subject, reward, starts
 *   email пустой = задание для всех; email задан = старое персональное задание.
 *   Недостающие колонки добавляются в старую таблицу автоматически.
 *
 * Структура вкладки completions (кто какое задание прошёл):
 *   email, taskId, reward, completed
 *
 * Важно: этот файл нужно вставить в редактор Apps Script,
 * привязанный к таблице, и задеплоить как веб-приложение.
 * Деплой: Deploy → New deployment → Web app;
 *   Execute as: Me; Who has access: Anyone.
 * Перед запуском setup задайте Script Properties:
 *   CREATOR_PASS  — временный пароль создателя (мигрирует при входе);
 *   WORKER_SECRET — длинная случайная строка, тот же секрет в Worker.
 * Затем запустите setup один раз.
 *
 * Адрес деплоя задаётся в Worker (GAS_URL), URL Worker — в BrainPay/config.js.
 */

var VERSION = 'v1';
var CREATOR_EMAIL = 'creator@example.invalid';
var CREATOR_ALIAS = 'creator@brain.pay';
var EMAIL_DOMAIN = '@brain.pay';
var SHEET_NAME = 'users';
var COLS = ['email', 'pass', 'name', 'role', 'created', 'pass_hash', 'salt', 'iter', 'must_change'];
var TASKS_SHEET = 'tasks';
var TASK_COLS = ['id', 'email', 'title', 'status', 'assigned', 'completed', 'created', 'subject', 'reward', 'starts', 'description', 'answer', 'answerType', 'options', 'sections', 'bannerTitle', 'bannerSub', 'bannerColor'];
var COMPLETIONS_SHEET = 'completions';
var COMPLETION_COLS = ['email', 'taskId', 'reward', 'completed'];
var SUBJECTS = ['Естествознание', 'Математика', 'Русский язык'];

/* ================= WEB ================= */

function doGet(e) { return respond((e && e.parameter) || {}); }

function doPost(e) {
  var p = {};
  try {
    if (e && e.postData && e.postData.contents) {
      var parsed = JSON.parse(e.postData.contents);
      if (parsed && typeof parsed === 'object') p = parsed;
    }
  } catch (err) {}
  if (e && e.parameter) {
    for (var k in e.parameter) {
      if (e.parameter.hasOwnProperty(k)) p[k] = e.parameter[k];
    }
  }
  return respond(p);
}

function respond(p) {
  var cb = p.callback;
  var result;
  try { ensureSheet(); result = route(p); }
  catch (err) { result = { status: 'error', message: 'Исключение: ' + (err && err.message || err) }; }
  var body = JSON.stringify(result);
  if (cb) {
    return ContentService.createTextOutput(cb + '(' + body + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
}

function route(p) {
  var a = String(p.action || '').trim();
  if (!a) return { status: 'ok', message: 'BrainPay Beta API', version: VERSION };
  if (a === 'ping') return { status: 'ok', message: 'pong', version: VERSION, time: new Date().toISOString() };

  switch (a) {
    // Публичный вход отключён: пароль должен проходить через Worker.
    case 'login':
    case 'register':
      return { status: 'error', message: 'Вход доступен только через защищённый шлюз. Обновите приложение.' };
    case 'authLookup': return actionAuthLookup(p);
    case 'authCreate': return actionAuthCreate(p);
    case 'authSetHash': return actionAuthSetHash(p);
    case 'updateProfile': return actionUpdateProfile(p);
    case 'stats':    return actionStats(p);
    case 'myTasks':  return actionMyTasks(p);
    case 'completeTask': return actionCompleteTask(p);
    case 'adminUsers': return actionAdminUsers(p);
    case 'adminSetRole': return actionAdminSetRole(p);
    case 'deleteAccount': return actionDeleteAccount(p);
    case 'adminDeleteUser': return actionAdminDeleteUser(p);
    case 'adminTasks': return actionAdminTasks(p);
    case 'adminCreateTask': return actionAdminCreateTask(p);
    case 'adminDeleteTask': return actionAdminDeleteTask(p);
    case 'adminSetTaskStatus': return actionAdminSetTaskStatus(p);
    default: return { status: 'error', message: 'Неизвестное действие "' + a + '"' };
  }
}

/* ================= SHEET ================= */

function getSS() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Скрипт не привязан к таблице.');
  return ss;
}

function ensureSheet() {
  // ensureTable дописывает новые колонки (pass_hash, salt, iter, must_change)
  // в уже существующую таблицу, не трогая данные.
  ensureTable(SHEET_NAME, COLS);
}

// Возвращает лист с нужными колонками. Если листа нет — создаёт,
// если старый — дописывает недостающие колонки справа (данные сохраняются).
function ensureTable(name, cols) {
  var ss = getSS();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, cols.length).setValues([cols]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, cols.length).setFontWeight('bold').setBackground('#2563EB').setFontColor('#FFFFFF');
    return sh;
  }

  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, cols.length).setValues([cols]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, cols.length).setFontWeight('bold').setBackground('#2563EB').setFontColor('#FFFFFF');
    return sh;
  }

  var lastCol = Math.max(sh.getLastColumn(), 1);
  var header = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (x) {
    return String(x || '').trim();
  });
  var lower = header.map(function (x) { return x.toLowerCase(); });
  var missing = [];
  for (var i = 0; i < cols.length; i++) {
    if (lower.indexOf(cols[i].toLowerCase()) === -1) missing.push(cols[i]);
  }
  if (missing.length) {
    var start = lastCol + 1;
    sh.getRange(1, start, 1, missing.length).setValues([missing]);
    sh.getRange(1, start, 1, missing.length).setFontWeight('bold').setBackground('#2563EB').setFontColor('#FFFFFF');
  }
  return sh;
}

function ensureTasksSheet() { return ensureTable(TASKS_SHEET, TASK_COLS); }
function ensureCompletionsSheet() { return ensureTable(COMPLETIONS_SHEET, COMPLETION_COLS); }

function newTaskId() {
  return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function taskHeader(sh) {
  var lastCol = Math.max(sh.getLastColumn(), 1);
  return sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (x) {
    return String(x || '').trim().toLowerCase();
  });
}

// Пишем строку по именам колонок, чтобы порядок в таблице мог отличаться.
// Ключи объекта сравниваются без учёта регистра (taskId == taskid).
function appendTaskRow(sh, task) {
  var h = taskHeader(sh);
  var lower = {};
  for (var k in task) {
    if (task.hasOwnProperty(k)) lower[String(k).toLowerCase()] = task[k];
  }
  var row = [];
  for (var i = 0; i < h.length; i++) {
    var v = lower[h[i]];
    row.push(v != null ? v : '');
  }
  sh.appendRow(row);
}

function isTaskDone(status) {
  var st = String(status || '').trim().toLowerCase();
  return st === 'done' || st === 'completed' || st === 'выполнено' || st === 'true';
}

function readCompletions() {
  var sh = ensureCompletionsSheet();
  var v = sh.getDataRange().getValues();
  if (v.length < 2) return [];
  var h = v[0].map(function (x) { return String(x || '').trim().toLowerCase(); });
  var out = [];
  for (var i = 1; i < v.length; i++) {
    var o = { _row: i + 1 };
    for (var j = 0; j < h.length; j++) {
      var val = v[i][j];
      o[h[j]] = (val instanceof Date) ? val.toISOString() : val;
    }
    // Приводим имя колонки к единому виду taskId.
    o.taskId = o.taskId != null ? o.taskId : (o.taskid != null ? o.taskid : '');
    out.push(o);
  }
  return out;
}

// Карта { taskId: completion } для одного ученика.
function completionMapFor(email) {
  var em = canonEmail(email);
  var map = {};
  if (!em) return map;
  var rows = readCompletions();
  for (var i = 0; i < rows.length; i++) {
    if (canonEmail(rows[i].email) !== em) continue;
    var id = String(rows[i].taskId || '').trim();
    if (id) map[id] = rows[i];
  }
  return map;
}

// Пустой email в задании = задание для всех.
function taskVisibleTo(task, email) {
  var rowEmail = canonEmail(task && task.email);
  return !rowEmail || rowEmail === canonEmail(email);
}

// Прошёл ли ученик конкретное задание.
function isTaskCompletedBy(task, email, compMap) {
  var id = String((task && (task.id || task._id)) || '').trim();
  if (id && compMap && compMap[id]) return true;
  // Старые персональные задания хранят отметку прямо в строке.
  return !!canonEmail(task && task.email) &&
    canonEmail(task.email) === canonEmail(email) &&
    isTaskDone(task && task.status);
}

function completionDateFor(task, email, compMap) {
  var id = String((task && (task.id || task._id)) || '').trim();
  if (id && compMap && compMap[id]) return compMap[id].completed || '';
  if (canonEmail(task && task.email) === canonEmail(email)) return task.completed || '';
  return '';
}

function setup() {
  var creatorPass = PropertiesService.getScriptProperties().getProperty('CREATOR_PASS');
  if (!creatorPass || !creatorPass.trim()) {
    throw new Error('В Script Properties не задан CREATOR_PASS.');
  }
  ensureSheet();
  ensureTasksSheet();
  ensureCompletionsSheet();
  var sh = getSS().getSheetByName(SHEET_NAME);
  var data = sh.getDataRange().getValues();
  var found = false;
  for (var i = 1; i < data.length; i++) {
    if (canonEmail(data[i][0]) === CREATOR_EMAIL) { found = true; break; }
  }
  if (!found) {
    // Пока без хеша: Worker захеширует при первом входе и очистит pass.
    appendUserRow({
      email: CREATOR_EMAIL,
      pass: creatorPass,
      name: 'Создатель',
      role: 'Создатель',
      created: new Date(),
      pass_hash: '',
      salt: '',
      iter: '',
      must_change: '',
    });
  }
  try { getSS().toast('Готово', 'BrainPay Beta', 3); } catch (e) {}
}

function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('BrainPay Beta').addItem('Setup', 'setup').addToUi();
  } catch (e) {}
}

/* ================= USERS ================= */

function canonEmail(v) {
  var s = String(v || '').toLowerCase().trim();
  if (s === CREATOR_ALIAS.toLowerCase()) return CREATOR_EMAIL;
  return s;
}

function readAll() {
  var sh = getSS().getSheetByName(SHEET_NAME);
  var v = sh.getDataRange().getValues();
  if (v.length < 2) return [];
  var h = v[0].map(String);
  var out = [];
  for (var i = 1; i < v.length; i++) {
    var o = { _row: i + 1 };
    for (var j = 0; j < h.length; j++) o[h[j]] = v[i][j];
    out.push(o);
  }
  return out;
}

function findUser(email) {
  var em = canonEmail(email);
  if (!em) return null;
  var rows = readAll();
  for (var i = 0; i < rows.length; i++) {
    if (canonEmail(rows[i].email) === em) return rows[i];
  }
  return null;
}

function validEmail(email) {
  return /^[a-z0-9._-]{2,32}@brain\.pay$/.test(email) || email === CREATOR_EMAIL;
}

// Пока временный пароль не заменён, данные ученика не отдаём.
// Это закрывает и старые сессии, выданные до сброса пароля.
function mustChangeError(email) {
  var u = findUser(email);
  if (u && String(u.must_change || '') === '1') {
    return { status: 'error', message: 'Сначала смените временный пароль', mustChange: true };
  }
  return null;
}

/* ================= WORKER AUTH ================= */

function workerSecretOk(p) {
  var secret = PropertiesService.getScriptProperties().getProperty('WORKER_SECRET');
  return !!secret && String((p && p.secret) || '') === secret;
}

function requireWorker(p) {
  if (!workerSecretOk(p)) return { error: { status: 'error', message: 'Нет доступа' } };
  return { ok: true };
}

function userHeader(sh) {
  var lastCol = Math.max(sh.getLastColumn(), 1);
  return sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (x) {
    return String(x || '').trim().toLowerCase();
  });
}

// Пишем пользователя по именам колонок, чтобы порядок можно было менять.
function appendUserRow(user) {
  var sh = ensureTable(SHEET_NAME, COLS);
  var h = userHeader(sh);
  var lower = {};
  for (var k in user) {
    if (user.hasOwnProperty(k)) lower[String(k).toLowerCase()] = user[k];
  }
  var row = [];
  for (var i = 0; i < h.length; i++) {
    var v = lower[h[i]];
    row.push(v != null ? v : '');
  }
  sh.appendRow(row);
}

function setUserFields(rowIndex, fields) {
  var sh = getSS().getSheetByName(SHEET_NAME);
  var h = userHeader(sh);
  for (var k in fields) {
    if (!fields.hasOwnProperty(k)) continue;
    var idx = h.indexOf(String(k).toLowerCase());
    if (idx !== -1) sh.getRange(rowIndex, idx + 1).setValue(fields[k]);
  }
}

function actionAuthLookup(p) {
  var g = requireWorker(p);
  if (g.error) return g.error;
  var email = canonEmail(p.email);
  if (!email) return { status: 'error', message: 'Не указан пользователь' };
  var u = findUser(email);
  if (!u) return { status: 'ok', user: null };
  var role = email === CREATOR_EMAIL ? 'Создатель' : String(u.role || 'Ученик');
  var hash = String(u.pass_hash || '');
  return {
    status: 'ok',
    user: {
      email: String(u.email || email),
      name: String(u.name || ''),
      role: role,
      hash: hash,
      salt: String(u.salt || ''),
      iter: Number(u.iter) || 0,
      mustChange: String(u.must_change || '') === '1',
      // Старый пароль отдаём только пока нет хеша — для миграции.
      legacyPass: hash ? '' : String(u.pass || ''),
    },
  };
}

function actionAuthCreate(p) {
  var g = requireWorker(p);
  if (g.error) return g.error;
  var email = canonEmail(p.email);
  var name = String(p.name || '').trim();
  var hash = String(p.hash || '');
  var salt = String(p.salt || '');
  var iter = Number(p.iter) || 0;
  if (!email || !name || !hash || !salt || !iter) {
    return { status: 'error', message: 'Заполните поля' };
  }
  if (!validEmail(email)) return { status: 'error', message: 'Только ' + EMAIL_DOMAIN };
  if (email === CREATOR_EMAIL) return { status: 'error', message: 'Этот логин зарезервирован' };
  if (findUser(email)) return { status: 'error', message: 'Логин занят' };

  var role = (email === CREATOR_EMAIL) ? 'Создатель' : 'Ученик';
  appendUserRow({
    email: email,
    pass: '',
    name: name,
    role: role,
    created: new Date(),
    pass_hash: hash,
    salt: salt,
    iter: iter,
    must_change: '',
  });
  return { status: 'ok', user: { email: email, name: name, role: role } };
}

function actionAuthSetHash(p) {
  var g = requireWorker(p);
  if (g.error) return g.error;
  var email = canonEmail(p.email);
  var hash = String(p.hash || '');
  var salt = String(p.salt || '');
  var iter = Number(p.iter) || 0;
  if (!email || !hash || !salt || !iter) return { status: 'error', message: 'Некорректные данные пароля' };
  var u = findUser(email);
  if (!u) return { status: 'error', message: 'Пользователь не найден' };
  setUserFields(u._row, {
    pass: '',
    pass_hash: hash,
    salt: salt,
    iter: iter,
    must_change: p.mustChange ? '1' : '',
  });
  return { status: 'ok' };
}

/* ================= ПРОФИЛЬ ================= */

// Переименовываем email в tasks/completions, чтобы история не потерялась.
function renameEmailInTable(name, oldEmail, newEmail) {
  var sh = getSS().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return;
  var values = sh.getDataRange().getValues();
  if (!values.length) return;
  var header = values[0].map(function (x) { return String(x || '').trim().toLowerCase(); });
  var cols = [];
  for (var c = 0; c < header.length; c++) {
    if (header[c] === 'email') cols.push(c);
  }
  if (!cols.length) return;
  var changed = false;
  for (var r = 1; r < values.length; r++) {
    for (var k = 0; k < cols.length; k++) {
      if (canonEmail(values[r][cols[k]]) === oldEmail) {
        values[r][cols[k]] = newEmail;
        changed = true;
      }
    }
  }
  if (changed) sh.getDataRange().setValues(values);
}

function actionUpdateProfile(p) {
  var g = requireWorker(p);
  if (g.error) return g.error;
  var email = canonEmail(p.email);
  var newEmail = canonEmail(p.newEmail || p.email);
  var name = String(p.name || '').trim();
  if (!email) return { status: 'error', message: 'Не указан пользователь' };
  var blockedProfile = mustChangeError(email);
  if (blockedProfile) return blockedProfile;
  if (!name) return { status: 'error', message: 'Укажите имя и фамилию' };

  var u = findUser(email);
  if (!u) return { status: 'error', message: 'Пользователь не найден' };
  if (!newEmail) newEmail = email;
  if (newEmail !== email) {
    if (!validEmail(newEmail)) return { status: 'error', message: 'Только ' + EMAIL_DOMAIN };
    if (newEmail === CREATOR_EMAIL && email !== CREATOR_EMAIL) {
      return { status: 'error', message: 'Этот логин зарезервирован' };
    }
    if (findUser(newEmail)) return { status: 'error', message: 'Логин занят' };
  }

  var sh = getSS().getSheetByName(SHEET_NAME);
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var header = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (x) {
    return String(x || '').trim().toLowerCase();
  });
  var nameCol = header.indexOf('name') + 1;
  var emailCol = header.indexOf('email') + 1;
  if (!nameCol || !emailCol) return { status: 'error', message: 'Повреждена таблица users' };

  sh.getRange(u._row, nameCol).setValue(name);
  if (newEmail !== email) {
    sh.getRange(u._row, emailCol).setValue(newEmail);
    renameEmailInTable(TASKS_SHEET, email, newEmail);
    renameEmailInTable(COMPLETIONS_SHEET, email, newEmail);
  }

  var role = String(u.role || 'Ученик');
  if (newEmail === CREATOR_EMAIL) role = 'Создатель';
  return { status: 'ok', user: { email: newEmail, name: name, role: role } };
}

/* ================= СТАТИСТИКА ================= */

function actionStats(p) {
  var g = requireWorker(p);
  if (g.error) return g.error;
  var email = canonEmail(p.email);
  if (!email) return { status: 'error', message: 'Не указан пользователь' };
  var blockedStats = mustChangeError(email);
  if (blockedStats) return blockedStats;
  var res = { total: 0, today: 0, assigned: 0, balance: 0 };
  var tasks = readTasks();
  var compMap = completionMapFor(email);
  var now = new Date();

  for (var i = 0; i < tasks.length; i++) {
    var t = tasks[i];
    if (!taskVisibleTo(t, email)) continue;
    res.assigned++;
    if (!isTaskCompletedBy(t, email, compMap)) continue;
    res.total++;
    res.balance += Number(t.reward) || 0;
    var d = new Date(completionDateFor(t, email, compMap));
    if (!isNaN(d.getTime()) &&
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()) res.today++;
  }
  return { status: 'ok', stats: res };
}

/* ================= ЗАДАНИЯ УЧЕНИКА ================= */

function calcUserBalance(email) {
  var em = canonEmail(email);
  if (!em) return 0;
  var tasks = readTasks();
  var compMap = completionMapFor(em);
  var sum = 0;
  for (var i = 0; i < tasks.length; i++) {
    if (!taskVisibleTo(tasks[i], em)) continue;
    if (!isTaskCompletedBy(tasks[i], em, compMap)) continue;
    sum += Number(tasks[i].reward) || 0;
  }
  return sum;
}

function actionMyTasks(p) {
  var g = requireWorker(p);
  if (g.error) return g.error;
  var email = canonEmail(p.email);
  if (!email) return { status: 'error', message: 'Не указан пользователь' };
  var blockedTasks = mustChangeError(email);
  if (blockedTasks) return blockedTasks;

  var compMap = completionMapFor(email);
  var tasks = readTasks().filter(function (t) {
    return taskVisibleTo(t, email);
  }).map(function (t) {
    var copy = {};
    for (var k in t) if (t.hasOwnProperty(k)) copy[k] = t[k];
    copy.done = isTaskCompletedBy(t, email, compMap);
    if (copy.done) copy.completed = completionDateFor(t, email, compMap) || t.completed || '';
    return copy;
  });
  tasks.sort(function (a, b) { return Number(b._row || 0) - Number(a._row || 0); });

  return { status: 'ok', tasks: tasks, balance: calcUserBalance(email) };
}

function actionCompleteTask(p) {
  var g = requireWorker(p);
  if (g.error) return g.error;
  var email = canonEmail(p.email);
  var id = String(p.id || '').trim();
  var row = Number(p.row || 0);
  if (!email) return { status: 'error', message: 'Не указан пользователь' };
  var blockedComplete = mustChangeError(email);
  if (blockedComplete) return blockedComplete;

  ensureTasksSheet();
  var sh = getSS().getSheetByName(TASKS_SHEET);
  var h = taskHeader(sh);
  var iId = h.indexOf('id');
  var iEmail = h.indexOf('email');
  var iStatus = h.indexOf('status');
  var iCompleted = h.indexOf('completed');
  var iStarts = h.indexOf('starts');
  var iReward = h.indexOf('reward');
  if (iEmail === -1 || iStatus === -1) {
    return { status: 'error', message: 'Некорректная таблица заданий' };
  }

  // Новые общие задания ищем по устойчивому id, старые — по номеру строки.
  var targetRow = row;
  if (id) {
    targetRow = 0;
    if (iId !== -1 && sh.getLastRow() > 1) {
      var ids = sh.getRange(2, iId + 1, sh.getLastRow() - 1, 1).getValues();
      for (var r = 0; r < ids.length; r++) {
        if (String(ids[r][0] || '').trim() === id) { targetRow = r + 2; break; }
      }
    }
    if (!targetRow) return { status: 'error', message: 'Задание не найдено' };
  }
  if (!targetRow || targetRow < 2 || targetRow > sh.getLastRow()) {
    return { status: 'error', message: 'Задание не найдено' };
  }

  var values = sh.getRange(targetRow, 1, 1, sh.getLastColumn()).getValues()[0];
  var taskEmail = iEmail !== -1 ? canonEmail(values[iEmail]) : '';
  if (taskEmail && taskEmail !== email) {
    return { status: 'error', message: 'Задание не найдено' };
  }
  if (iStarts !== -1 && values[iStarts]) {
    var starts = new Date(values[iStarts]);
    if (!isNaN(starts.getTime()) && starts.getTime() > Date.now()) {
      return { status: 'error', message: 'Задание ещё не открыто' };
    }
  }

  var reward = iReward !== -1 ? (Number(values[iReward]) || 0) : 0;

  if (id) {
    var comp = ensureCompletionsSheet();
    var existing = readCompletions();
    for (var i = 0; i < existing.length; i++) {
      if (canonEmail(existing[i].email) === email && String(existing[i].taskId || '').trim() === id) {
        return { status: 'ok', alreadyDone: true, balance: calcUserBalance(email) };
      }
    }
    appendTaskRow(comp, { email: email, taskId: id, reward: reward, completed: new Date() });
    return { status: 'ok', reward: reward, balance: calcUserBalance(email) };
  }

  // Старое персональное задание: отметка в самой строке.
  if (isTaskDone(values[iStatus])) {
    return { status: 'ok', alreadyDone: true, balance: calcUserBalance(email) };
  }
  sh.getRange(targetRow, iStatus + 1).setValue('done');
  if (iCompleted !== -1) sh.getRange(targetRow, iCompleted + 1).setValue(new Date());
  return { status: 'ok', reward: reward, balance: calcUserBalance(email) };
}

/* ================= АДМИН-ПАНЕЛЬ ================= */

var ADMIN_ROLES = ['Ученик', 'Учитель', 'Создатель'];

function requireAdmin(p) {
  // Доверяем только Worker: он проверил сессию и передал actorEmail.
  if (!workerSecretOk(p)) return { error: { status: 'error', message: 'Нет доступа' } };
  var email = canonEmail(p.actorEmail || p.adminEmail);
  if (!email) return { error: { status: 'error', message: 'Нет доступа' } };
  var u = findUser(email);
  if (!u) return { error: { status: 'error', message: 'Нет доступа' } };
  var role = email === CREATOR_EMAIL ? 'Создатель' : String(u.role || '');
  if (role !== 'Создатель') return { error: { status: 'error', message: 'Доступ только для создателей' } };
  return { user: u, email: email };
}

function readTasks() {
  ensureTasksSheet();
  var sh = getSS().getSheetByName(TASKS_SHEET);
  var v = sh.getDataRange().getValues();
  if (v.length < 2) return [];
  var h = v[0].map(function (x) { return String(x || '').trim().toLowerCase(); });
  var out = [];
  for (var i = 1; i < v.length; i++) {
    var o = { _row: i + 1 };
    for (var j = 0; j < h.length; j++) {
      var val = v[i][j];
      o[h[j]] = (val instanceof Date) ? val.toISOString() : val;
    }
    out.push(o);
  }
  return out;
}

function actionAdminUsers(p) {
  var guard = requireAdmin(p);
  if (guard.error) return guard.error;
  var rows = readAll();
  var users = [];
  for (var i = 0; i < rows.length; i++) {
    var email = canonEmail(rows[i].email);
    users.push({
      email: String(rows[i].email || ''),
      name: String(rows[i].name || ''),
      role: email === CREATOR_EMAIL ? 'Создатель' : String(rows[i].role || 'Ученик'),
      created: rows[i].created instanceof Date ? rows[i].created.toISOString() : String(rows[i].created || ''),
      mustChange: String(rows[i].must_change || '') === '1',
    });
  }
  return { status: 'ok', users: users };
}

function actionAdminSetRole(p) {
  var guard = requireAdmin(p);
  if (guard.error) return guard.error;
  var email = canonEmail(p.targetEmail || p.target);
  var role = String(p.role || '').trim();
  if (ADMIN_ROLES.indexOf(role) === -1) return { status: 'error', message: 'Неизвестная роль' };
  var target = findUser(email);
  if (!target) return { status: 'error', message: 'Пользователь не найден' };
  if (email === CREATOR_EMAIL && role !== 'Создатель') {
    return { status: 'error', message: 'Нельзя изменить роль создателя' };
  }
  var sh = getSS().getSheetByName(SHEET_NAME);
  var h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  var idx = h.indexOf('role');
  if (idx === -1) return { status: 'error', message: 'Нет колонки role' };
  sh.getRange(target._row, idx + 1).setValue(role);
  return { status: 'ok', email: email, role: role };
}

function deleteUserByEmail_(email) {
  var target = findUser(email);
  if (!target) return { status: 'error', message: 'Пользователь не найден' };
  if (email === CREATOR_EMAIL) return { status: 'error', message: 'Нельзя удалить создателя' };

  var sh = getSS().getSheetByName(SHEET_NAME);
  sh.deleteRow(target._row);

  ensureTasksSheet();
  var ts = getSS().getSheetByName(TASKS_SHEET);
  var v = ts.getDataRange().getValues();
  if (v.length > 1) {
    var h = v[0].map(function (x) { return String(x || '').trim().toLowerCase(); });
    var ie = h.indexOf('email');
    if (ie !== -1) {
      for (var i = v.length - 1; i >= 1; i--) {
        if (canonEmail(v[i][ie]) === email) ts.deleteRow(i + 1);
      }
    }
  }

  // Убираем отметки о выполнении этого ученика.
  ensureCompletionsSheet();
  var cs = getSS().getSheetByName(COMPLETIONS_SHEET);
  var cv = cs.getDataRange().getValues();
  if (cv.length > 1) {
    var ch = cv[0].map(function (x) { return String(x || '').trim().toLowerCase(); });
    var ce = ch.indexOf('email');
    if (ce !== -1) {
      for (var k = cv.length - 1; k >= 1; k--) {
        if (canonEmail(cv[k][ce]) === email) cs.deleteRow(k + 1);
      }
    }
  }
  return { status: 'ok', email: email };
}

function actionDeleteAccount(p) {
  if (!workerSecretOk(p)) return { status: 'error', message: 'Нет доступа' };
  var email = canonEmail(p.email);
  if (!email) return { status: 'error', message: 'Не указан пользователь' };
  return deleteUserByEmail_(email);
}

function actionAdminDeleteUser(p) {
  var guard = requireAdmin(p);
  if (guard.error) return guard.error;
  var email = canonEmail(p.targetEmail || p.target);
  if (!email) return { status: 'error', message: 'Не указан пользователь' };
  if (email === guard.email) return { status: 'error', message: 'Нельзя удалить себя' };
  return deleteUserByEmail_(email);
}

function actionAdminTasks(p) {
  var guard = requireAdmin(p);
  if (guard.error) return guard.error;
  var filter = canonEmail(p.filterEmail || '');
  var tasks = readTasks();
  if (filter) {
    tasks = tasks.filter(function (t) { return canonEmail(t.email) === filter; });
  }

  // Считаем, сколько учеников прошло каждое задание.
  var counts = {};
  var comps = readCompletions();
  for (var i = 0; i < comps.length; i++) {
    var tid = String(comps[i].taskId || '').trim();
    if (!tid) continue;
    counts[tid] = (counts[tid] || 0) + 1;
  }
  for (var j = 0; j < tasks.length; j++) {
    var id = String(tasks[j].id || '').trim();
    var n = id ? (counts[id] || 0) : 0;
    if (!n && canonEmail(tasks[j].email) && isTaskDone(tasks[j].status)) n = 1;
    tasks[j].doneCount = n;
  }

  return { status: 'ok', tasks: tasks };
}

function actionAdminCreateTask(p) {
  var guard = requireAdmin(p);
  if (guard.error) return guard.error;
  var title = String(p.title || '').trim();
  var subject = String(p.subject || '').trim();
  var reward = Number(p.reward);
  if (!title) return { status: 'error', message: 'Укажите задание' };
  if (SUBJECTS.indexOf(subject) === -1) return { status: 'error', message: 'Выберите предмет' };
  if (!isFinite(reward) || reward < 0) reward = 0;

  var starts = '';
  if (p.starts) {
    var sd = new Date(String(p.starts));
    if (!isNaN(sd.getTime())) starts = sd;
  }

  // email пустой = задание для всех учеников.
  var targetEmail = '';
  var target = p.targetEmail ? findUser(canonEmail(p.targetEmail)) : null;
  if (p.targetEmail && !target) return { status: 'error', message: 'Пользователь не найден' };
  if (target) targetEmail = String(target.email);

  var sh = ensureTasksSheet();
  var id = newTaskId();
  appendTaskRow(sh, {
    id: id,
    email: targetEmail,
    title: title,
    status: 'assigned',
    assigned: new Date(),
    completed: '',
    created: new Date(),
    subject: subject,
    reward: reward,
    starts: starts,
    description: String(p.description || '').trim(),
    answer: String(p.answer || '').trim(),
    answerType: String(p.answerType || 'text').trim(),
    options: JSON.stringify(p.options || []),
    sections: JSON.stringify(p.sections || []),
    bannerTitle: String(p.bannerTitle || title).trim(),
    bannerSub: String(p.bannerSub || '').trim(),
    bannerColor: '#1a73e8',
  });
  return { status: 'ok', id: id, forAll: !targetEmail };
}

function actionAdminDeleteTask(p) {
  var guard = requireAdmin(p);
  if (guard.error) return guard.error;
  var row = Number(p.row || 0);
  ensureTasksSheet();
  var sh = getSS().getSheetByName(TASKS_SHEET);
  if (!row || row < 2 || row > sh.getLastRow()) return { status: 'error', message: 'Задание не найдено' };

  // Удаляем отметки о выполнении, привязанные к id задания.
  var h = taskHeader(sh);
  var iId = h.indexOf('id');
  var id = '';
  if (iId !== -1) {
    id = String(sh.getRange(row, iId + 1).getValue() || '').trim();
  }
  if (id) {
    ensureCompletionsSheet();
    var cs = getSS().getSheetByName(COMPLETIONS_SHEET);
    var cv = cs.getDataRange().getValues();
    if (cv.length > 1) {
      var ch = cv[0].map(function (x) { return String(x || '').trim().toLowerCase(); });
      var ct = ch.indexOf('taskid');
      if (ct !== -1) {
        for (var i = cv.length - 1; i >= 1; i--) {
          if (String(cv[i][ct] || '').trim() === id) cs.deleteRow(i + 1);
        }
      }
    }
  }

  sh.deleteRow(row);
  return { status: 'ok' };
}

function actionAdminSetTaskStatus(p) {
  var guard = requireAdmin(p);
  if (guard.error) return guard.error;
  var row = Number(p.row || 0);
  var done = String(p.done) === 'true' || p.done === true;
  ensureTasksSheet();
  var sh = getSS().getSheetByName(TASKS_SHEET);
  if (!row || row < 2 || row > sh.getLastRow()) return { status: 'error', message: 'Задание не найдено' };
  var h = taskHeader(sh);
  var iStatus = h.indexOf('status');
  var iCompleted = h.indexOf('completed');
  if (iStatus === -1) return { status: 'error', message: 'Нет колонки status' };
  sh.getRange(row, iStatus + 1).setValue(done ? 'done' : 'assigned');
  if (iCompleted !== -1) sh.getRange(row, iCompleted + 1).setValue(done ? new Date() : '');
  return { status: 'ok', row: row, done: done };
}
