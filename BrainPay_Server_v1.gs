/**
 * BrainPay Server v1 — сервер на Google Sheets.
 * Структура вкладки users не меняется:
 *   email, pass, name, role, created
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
 * Перед запуском setup задайте Script Property CREATOR_PASS со
 * случайным уникальным паролем. Затем запустите setup один раз.
 * Адрес деплоя вставить в BrainPay/script.js (GAS_URL).
 * Если адрес отличается от текущего — замените GAS_URL.
 */

var VERSION = 'v1';
var CREATOR_EMAIL = 'creator@example.invalid';
var CREATOR_ALIAS = 'creator@brain.pay';
var EMAIL_DOMAIN = '@brain.pay';
var SHEET_NAME = 'users';
var COLS = ['email', 'pass', 'name', 'role', 'created'];
var TASKS_SHEET = 'tasks';
var TASK_COLS = ['id', 'email', 'title', 'status', 'assigned', 'completed', 'created', 'subject', 'reward', 'starts'];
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
  if (!a) return { status: 'ok', message: 'BrainPay API', version: VERSION };
  if (a === 'ping') return { status: 'ok', message: 'pong', version: VERSION, time: new Date().toISOString() };

  switch (a) {
    case 'login':    return actionLogin(p);
    case 'register': return actionRegister(p);
    case 'stats':    return actionStats(p);
    case 'myTasks':  return actionMyTasks(p);
    case 'completeTask': return actionCompleteTask(p);
    case 'adminUsers': return actionAdminUsers(p);
    case 'adminSetRole': return actionAdminSetRole(p);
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
  var ss = getSS();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange(1, 1, 1, COLS.length).setValues([COLS]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, COLS.length).setFontWeight('bold').setBackground('#00838F').setFontColor('#FFFFFF');
  }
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
    sh.appendRow([CREATOR_EMAIL, creatorPass, 'Создатель', 'Создатель', new Date()]);
  }
  try { getSS().toast('Готово', 'BrainPay', 3); } catch (e) {}
}

function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('BrainPay').addItem('Setup', 'setup').addToUi();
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

function actionLogin(p) {
  var email = canonEmail(p.email);
  var pass = String(p.pass || '');
  if (!email || !pass) return { status: 'error', message: 'Введите логин и пароль' };
  var u = findUser(email);
  if (!u) return { status: 'error', message: 'Пользователь не найден' };
  if (String(u.pass) !== pass) return { status: 'error', message: 'Неверный пароль' };
  var role = String(u.role || 'Ученик');
  if (email === CREATOR_EMAIL) role = 'Создатель';
  return { status: 'ok', user: { email: String(u.email), name: String(u.name || ''), role: role } };
}

function actionRegister(p) {
  var email = canonEmail(p.email);
  var name = String(p.name || '').trim();
  var pass = String(p.pass || '');
  if (!email || !name || !pass) return { status: 'error', message: 'Заполните поля' };
  if (pass.length < 6) return { status: 'error', message: 'Пароль минимум 6 символов' };
  if (!validEmail(email)) return { status: 'error', message: 'Только ' + EMAIL_DOMAIN };
  if (findUser(email)) return { status: 'error', message: 'Логин занят' };

  var role = (email === CREATOR_EMAIL) ? 'Создатель' : 'Ученик';
  var sh = getSS().getSheetByName(SHEET_NAME);
  sh.appendRow([email, pass, name, role, new Date()]);
  return { status: 'ok', user: { email: email, name: name, role: role } };
}

/* ================= СТАТИСТИКА ================= */

function actionStats(p) {
  var email = canonEmail(p.email);
  if (!email) return { status: 'error', message: 'Не указан пользователь' };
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
  var email = canonEmail(p.email);
  if (!email) return { status: 'error', message: 'Не указан пользователь' };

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
  var email = canonEmail(p.email);
  var id = String(p.id || '').trim();
  var row = Number(p.row || 0);
  if (!email) return { status: 'error', message: 'Не указан пользователь' };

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
  var email = canonEmail(p.adminEmail || p.email);
  var pass = String(p.adminPass || p.pass || '');
  if (!email || !pass) return { error: { status: 'error', message: 'Нет доступа' } };
  var u = findUser(email);
  if (!u || String(u.pass) !== pass) return { error: { status: 'error', message: 'Нет доступа' } };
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

function actionAdminDeleteUser(p) {
  var guard = requireAdmin(p);
  if (guard.error) return guard.error;
  var email = canonEmail(p.targetEmail || p.target);
  var target = findUser(email);
  if (!target) return { status: 'error', message: 'Пользователь не найден' };
  if (email === CREATOR_EMAIL) return { status: 'error', message: 'Нельзя удалить создателя' };
  if (email === guard.email) return { status: 'error', message: 'Нельзя удалить себя' };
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
