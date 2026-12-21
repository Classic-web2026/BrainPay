/* =========================================================
   BrainPay Beta API Worker
   ---------------------------------------------------------
   Задачи:
   - принимает пароли только по POST (не в URL);
   - хеширует пароли PBKDF2-SHA256 с солью;
   - выдаёт подписанные HttpOnly-сессии;
   - проверяет роль на сервере;
   - проксирует данные в Google Apps Script с секретом;
   - ограничивает попытки входа.

   Секреты (wrangler secret put):
   GAS_URL, WORKER_SECRET, SESSION_SECRET.
   Переменные (wrangler.toml):
   ALLOWED_ORIGINS, PBKDF2_ITERATIONS, MAX_LOGIN_ATTEMPTS.
   ========================================================= */

const EMAIL_DOMAIN = '@brain.pay';
const CREATOR_EMAIL = 'creator@example.invalid';
const CREATOR_ALIAS = 'creator@brain.pay';
const DEFAULT_ITERATIONS = 100000;
const USER_SESSION_SECONDS = 30 * 24 * 60 * 60;
const ADMIN_SESSION_SECONDS = 12 * 60 * 60;
const USER_COOKIE = 'bp_session';
const ADMIN_COOKIE = 'bp_admin_session';
const RATE_TTL = 15 * 60;
const AI_MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct';
const AI_MAX_ITEMS = 12;

const enc = new TextEncoder();
const dec = new TextDecoder();

/* ---------------- базовые ответы ---------------- */

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...headers,
    },
  });
}

function resolveOrigin(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return '';
  const list = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.includes('*') || list.includes(origin)) return origin;
  return '';
}

function corsHeaders(origin) {
  if (!origin) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

/* ---------------- base64 / токены ---------------- */

function bytesToB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function b64ToBytes(value) {
  const bin = atob(String(value || ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64url(bytes) {
  return bytesToB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlToBytes(value) {
  const s = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
  return b64ToBytes(s + '='.repeat((4 - (s.length % 4)) % 4));
}

function strToB64url(value) {
  return bytesToB64url(enc.encode(String(value)));
}

function b64urlToStr(value) {
  return dec.decode(b64urlToBytes(value));
}

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    'raw',
    enc.encode(String(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function signToken(payload, secret) {
  const body = strToB64url(JSON.stringify(payload));
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  return body + '.' + bytesToB64url(new Uint8Array(sig));
}

async function verifyToken(token, secret) {
  if (!token || token.indexOf('.') === -1) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const key = await hmacKey(secret);
  const ok = await crypto.subtle.verify(
    'HMAC',
    key,
    b64urlToBytes(parts[1]),
    enc.encode(parts[0])
  );
  if (!ok) return null;
  let payload = null;
  try { payload = JSON.parse(b64urlToStr(parts[0])); } catch (e) { return null; }
  if (!payload || !payload.exp) return null;
  if (Number(payload.exp) < Math.floor(Date.now() / 1000)) return null;
  return payload;
}

/* ---------------- пароли ---------------- */

function randomBytes(length) {
  const out = new Uint8Array(length);
  crypto.getRandomValues(out);
  return out;
}

function randomSalt() {
  return bytesToB64(randomBytes(16));
}

function randomPassword(length) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function iterations(env) {
  const n = Number(env.PBKDF2_ITERATIONS);
  return Number.isFinite(n) && n >= 10000 ? Math.min(Math.floor(n), 100000) : DEFAULT_ITERATIONS;
}

async function pbkdf2(password, saltB64, iter) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(password)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: b64ToBytes(saltB64),
      iterations: Number(iter) || DEFAULT_ITERATIONS,
      hash: 'SHA-256',
    },
    key,
    256
  );
  return bytesToB64(new Uint8Array(bits));
}

function safeEqual(a, b) {
  a = String(a == null ? '' : a);
  b = String(b == null ? '' : b);
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/* ---------------- cookies / сессия ---------------- */

function getCookie(request, name) {
  const raw = request.headers.get('Cookie') || '';
  const parts = raw.split(';');
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try { return decodeURIComponent(part.slice(eq + 1).trim()); } catch (e) { return ''; }
    }
  }
  return '';
}

function sameSiteMode(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return 'Lax';
  try {
    const o = new URL(origin);
    const h = new URL(request.url);
    return o.hostname === h.hostname ? 'Lax' : 'None';
  } catch (e) {
    return 'Lax';
  }
}

function buildCookie(request, name, value, maxAge) {
  const secure = new URL(request.url).protocol === 'https:';
  const parts = [
    name + '=' + encodeURIComponent(value),
    'Path=/',
    'HttpOnly',
    'SameSite=' + sameSiteMode(request),
    'Max-Age=' + maxAge,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

async function issueSession(request, env, user, kind, mustChange) {
  if (!env.SESSION_SECRET) throw new Error('SESSION_SECRET не задан');
  const ttl = kind === 'admin' ? ADMIN_SESSION_SECONDS : USER_SESSION_SECONDS;
  const now = Math.floor(Date.now() / 1000);
  const token = await signToken({
    sub: user.email,
    name: user.name || '',
    role: user.role || 'Ученик',
    kind: kind,
    mc: mustChange ? 1 : 0,
    iat: now,
    exp: now + ttl,
  }, env.SESSION_SECRET);
  const cookieName = kind === 'admin' ? ADMIN_COOKIE : USER_COOKIE;
  return { cookie: buildCookie(request, cookieName, token, ttl), token: token };
}

async function readSession(request, env, kind) {
  if (!env.SESSION_SECRET) return null;
  const name = kind === 'admin' ? ADMIN_COOKIE : USER_COOKIE;

  // Сначала пробуем cookie. Если её нет, она испорчена или просрочена —
  // используем подписанный токен из Authorization. Раньше presence cookie
  // блокировала запасной токен, из-за чего после перезагрузки выкидывало.
  const candidates = [];
  const cookieToken = getCookie(request, name);
  if (cookieToken) candidates.push(cookieToken);
  const auth = request.headers.get('Authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(auth);
  if (m && m[1].trim()) candidates.push(m[1].trim());

  for (const token of candidates) {
    const payload = await verifyToken(token, env.SESSION_SECRET);
    if (payload && payload.kind === kind) return payload;
  }
  return null;
}

function clearCookie(request, name) {
  return buildCookie(request, name, '', 0);
}

function sessionUser(session) {
  return {
    email: session.sub,
    name: session.name || '',
    role: session.role || 'Ученик',
  };
}

// Пока пароль не сменён, данные и профиль закрыты.
function mustChangeBlocked(request, env, session, origin) {
  if (!session.mc) return null;
  return json({
    status: 'error',
    message: 'Сначала смените временный пароль',
    mustChange: true,
  }, 403, corsHeaders(origin));
}

/* ---------------- GAS ---------------- */

async function gas(env, payload) {
  if (!env.GAS_URL) throw new Error('GAS_URL не задан');
  if (!env.WORKER_SECRET) throw new Error('WORKER_SECRET не задан');
  const res = await fetch(env.GAS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, secret: env.WORKER_SECRET }),
    redirect: 'follow',
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error('Некорректный ответ Google Apps Script');
  }
}

/* ---------------- AI-проверка ответов ---------------- */

function answerKey(id) {
  return 'answer:' + String(id || '').trim();
}

function cleanReference(sections) {
  if (!Array.isArray(sections)) return [];
  return sections.slice(0, AI_MAX_ITEMS).map((s) => {
    const item = s && typeof s === 'object' ? s : {};
    const options = Array.isArray(item.options) ? item.options.slice(0, 8).map((o) => {
      if (o && typeof o === 'object') return { text: String(o.text || o.label || o.value || '').slice(0, 300), correct: !!o.correct };
      return { text: String(o || '').slice(0, 300), correct: false };
    }) : [];
    let correctOption = -1;
    options.forEach((o, i) => { if (o.correct && correctOption < 0) correctOption = i; });
    return {
      name: String(item.name || '').slice(0, 200),
      body: String(item.body || '').slice(0, 1500),
      answer: String(item.answer || '').slice(0, 1500),
      type: item.type === 'choice' ? 'choice' : 'text',
      options: options,
      correctOption: correctOption,
      points: Number(item.points) || 0,
    };
  });
}

async function saveReferenceAnswers(env, id, sections) {
  if (!id || !env.TASK_ANSWERS) return;
  const clean = cleanReference(sections);
  if (!clean.length) return;
  await env.TASK_ANSWERS.put(
    answerKey(id),
    JSON.stringify({ sections: clean, updated: Date.now() }),
    { expirationTtl: 60 * 60 * 24 * 365 }
  );
}

function taskKey(id) {
  return 'task:' + String(id || '').trim();
}

function safePhoto(value) {
  const v = String(value || '');
  if (v.length > 2100000) return '';
  if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/.test(v)) return '';
  return v;
}

async function saveTaskContent(env, id, payload) {
  if (!id || !env.TASK_ANSWERS) return;
  const sections = Array.isArray(payload.sections) ? payload.sections.slice(0, AI_MAX_ITEMS).map((s) => {
    const item = s && typeof s === 'object' ? s : {};
    return {
      name: String(item.name || '').slice(0, 200),
      points: item.points,
      body: String(item.body || '').slice(0, 4000),
      type: item.type === 'choice' ? 'choice' : 'text',
      options: Array.isArray(item.options) ? item.options.slice(0, 8).map((o) => {
        if (o && typeof o === 'object') return { text: String(o.text || '').slice(0, 300), correct: !!o.correct };
        return { text: String(o || '').slice(0, 300), correct: false };
      }) : [],
      photo: safePhoto(item.photo),
    };
  }) : [];
  await env.TASK_ANSWERS.put(
    taskKey(id),
    JSON.stringify({
      title: String(payload.title || '').slice(0, 200),
      description: String(payload.description || '').slice(0, 4000),
      bannerTitle: String(payload.bannerTitle || '').slice(0, 200),
      bannerSub: String(payload.bannerSub || '').slice(0, 200),
      photo: safePhoto(payload.photo),
      sections: sections,
      updated: Date.now(),
    }),
    { expirationTtl: 60 * 60 * 24 * 365 }
  );
}

async function loadTaskContent(env, id) {
  if (!id || !env.TASK_ANSWERS || typeof env.TASK_ANSWERS.get !== 'function') return null;
  const raw = await env.TASK_ANSWERS.get(taskKey(id), 'text');
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

// Ученику отдаём только текст/картинку — без эталонных ответов и флагов «правильно».
function publicTaskContent(content) {
  if (!content) return null;
  const sections = Array.isArray(content.sections) ? content.sections.map((s) => {
    const item = s && typeof s === 'object' ? s : {};
    return {
      name: String(item.name || ''),
      points: item.points,
      body: String(item.body || ''),
      type: item.type === 'choice' ? 'choice' : 'text',
      options: Array.isArray(item.options)
        ? item.options.map((o) => (o && typeof o === 'object' ? String(o.text || '') : String(o || '')))
        : [],
      photo: safePhoto(item.photo),
    };
  }) : [];
  return {
    description: String(content.description || ''),
    bannerTitle: String(content.bannerTitle || ''),
    bannerSub: String(content.bannerSub || ''),
    photo: safePhoto(content.photo),
    sections: sections,
  };
}

async function loadReferenceAnswers(env, id) {
  if (!id || !env.TASK_ANSWERS || typeof env.TASK_ANSWERS.get !== 'function') return [];
  const raw = await env.TASK_ANSWERS.get(answerKey(id), 'text');
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    return cleanReference(data && data.sections);
  } catch (e) {
    return [];
  }
}

function extractAiText(out, depth) {
  if (typeof out === 'string') return out;
  if (!out || depth > 4) return '';
  if (typeof out.response === 'string') return out.response;
  if (typeof out.content === 'string') return out.content;
  if (out.output && typeof out.output.text === 'string') return out.output.text;
  if (Array.isArray(out.choices) && out.choices.length) {
    const c = out.choices[0];
    if (c && c.message && typeof c.message.content === 'string') return c.message.content;
    if (c && typeof c.text === 'string') return c.text;
  }
  if (out.result) return extractAiText(out.result, depth + 1);
  if (Array.isArray(out)) return extractAiText(out[0], depth + 1);
  return '';
}

function aiResultFrom(text, items) {
  const raw = extractAiText(text, 0);
  const match = String(raw).match(/\{[\s\S]*\}/);
  let parsed = {};
  if (match) { try { parsed = JSON.parse(match[0]); } catch (e) { parsed = {}; } }
  const list = Array.isArray(parsed.results) ? parsed.results : [];
  return items.map((item, i) => {
    const found = list.find((r) => r && Number(r.i) === i) || list[i] || {};
    const fallback = found.correct === true ? 1 : 0;
    const score = Math.max(0, Math.min(1, Number(found.score != null ? found.score : fallback) || 0));
    return {
      i: i,
      correct: found.correct == null ? score >= 0.5 : !!found.correct,
      score: score,
      comment: String(found.comment || '').slice(0, 300),
      points: item.points,
    };
  });
}

async function aiCheckAnswers(env, reference, answers) {
  if (!env.AI || typeof env.AI.run !== 'function') throw new Error('AI недоступен');
  const items = reference.map((s, i) => ({
    i: i,
    type: s.type,
    question: s.body || s.name || '',
    referenceAnswer: s.answer || '',
    correctOption: s.correctOption,
    options: s.options || [],
    studentAnswer: String(answers[i] == null ? '' : answers[i]),
    points: s.points,
  }));

  const system = [
    'Ты беспристрастный учитель. Проверь каждый ответ ученика по эталонному ответу создателя задания.',
    'Понимай смысл, а не только совпадение слов: допустимы синонимы, другая формулировка, разные единицы и порядок слов.',
    'Для типа choice ответ ученика — это номер выбранного варианта (индекс с 0). Сверь его с correctOption.',
    'score: 1 — полностью верно, 0.5 — частично верно, 0 — неверно. correct: true только если score >= 0.5.',
    'Верни ТОЛЬКО валидный JSON WITHOUT markdown: {"results":[{"i":0,"correct":true,"score":1,"comment":"кратко по-русски"}]}.',
    'В results должны быть все индексы i от 0 до N-1. Без текста вне JSON.',
  ].join(' ');

  const payload = {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: JSON.stringify({ items: items }) },
    ],
    max_tokens: 1200,
    temperature: 0.1,
    response_format: { type: 'json_object' },
  };

  let out;
  try {
    out = await env.AI.run(AI_MODEL, payload);
  } catch (e) {
    delete payload.response_format;
    out = await env.AI.run(AI_MODEL, payload);
  }
  return aiResultFrom(out, items);
}

async function handleCheckAnswers(request, env, payload) {
  const origin = resolveOrigin(request, env);
  const session = await readSession(request, env, 'user');
  if (!session) return json({ status: 'error', message: 'Сессия истекла' }, 401, corsHeaders(origin));
  const blocked = mustChangeBlocked(request, env, session, origin);
  if (blocked) return blocked;

  const answers = Array.isArray(payload.answers) ? payload.answers.slice(0, AI_MAX_ITEMS).map((a) => String(a == null ? '' : a).slice(0, 2000)) : [];
  if (!answers.length) return json({ status: 'error', message: 'Ответы не заполнены' }, 400, corsHeaders(origin));

  const isDraft = payload.mode === 'draft';
  const reference = isDraft
    ? cleanReference(payload.reference)
    : await loadReferenceAnswers(env, payload.id);
  if (!reference.length) {
    return json({ status: 'error', message: 'Эталонные ответы не сохранены. Попросите создателя заново опубликовать задание.' }, 404, corsHeaders(origin));
  }

  try {
    const results = await aiCheckAnswers(env, reference, answers);
    let correct = 0;
    let earned = 0;
    let max = 0;
    results.forEach((r) => {
      if (r.correct) correct += 1;
      max += r.points;
      earned += r.points * r.score;
    });
    earned = Math.round(earned * 10) / 10;
    return json({
      status: 'ok',
      source: 'ai',
      results: results,
      correct: correct,
      total: results.length,
      earned: earned,
      max: max,
    }, 200, corsHeaders(origin));
  } catch (e) {
    return json({ status: 'error', message: 'Проверка временно недоступна' }, 503, corsHeaders(origin));
  }
}

/* ---------------- rate limit ---------------- */

const memoryRate = new Map();

function memoryGet(key) {
  const item = memoryRate.get(key);
  if (!item) return 0;
  if (item.expires < Date.now()) {
    memoryRate.delete(key);
    return 0;
  }
  return item.count;
}

async function rateCount(env, key) {
  if (env.RATE && typeof env.RATE.get === 'function') {
    return Number(await env.RATE.get(key)) || 0;
  }
  return memoryGet(key);
}

async function rateSet(env, key, count) {
  if (env.RATE && typeof env.RATE.put === 'function') {
    await env.RATE.put(key, String(count), { expirationTtl: RATE_TTL });
    return;
  }
  memoryRate.set(key, { count: count, expires: Date.now() + RATE_TTL * 1000 });
}

async function rateClear(env, key) {
  if (env.RATE && typeof env.RATE.delete === 'function') {
    await env.RATE.delete(key);
    return;
  }
  memoryRate.delete(key);
}

function maxAttempts(env) {
  const n = Number(env.MAX_LOGIN_ATTEMPTS);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 10;
}

function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || 'unknown';
}

async function isBlocked(env, email, ip) {
  const max = maxAttempts(env);
  const byEmail = await rateCount(env, 'e:' + email);
  const byIp = await rateCount(env, 'i:' + ip);
  return byEmail >= max || byIp >= max;
}

async function noteFailure(env, email, ip) {
  const max = maxAttempts(env);
  const eKey = 'e:' + email;
  const iKey = 'i:' + ip;
  const e = await rateCount(env, eKey);
  const i = await rateCount(env, iKey);
  await Promise.all([
    rateSet(env, eKey, Math.min(max + 1, e + 1)),
    rateSet(env, iKey, Math.min(max + 1, i + 1)),
  ]);
}

async function clearFailures(env, email, ip) {
  await Promise.all([
    rateClear(env, 'e:' + email),
    rateClear(env, 'i:' + ip),
  ]);
}

/* ---------------- нормализация ---------------- */

function normalizeLogin(value) {
  let s = String(value == null ? '' : value).trim().toLowerCase();
  if (!s) return '';
  if (s.indexOf('@') === -1) s += EMAIL_DOMAIN;
  return s;
}

// Логин создателя нельзя занять или переименовать в него.
function isCreatorLogin(email) {
  return email === CREATOR_EMAIL || email === CREATOR_ALIAS;
}

function validLogin(email) {
  if (!email) return false;  if (email === CREATOR_EMAIL) return true;
  return /^[a-z0-9._-]{2,32}@brain\.pay$/.test(email);
}

function validateName(name) {
  const s = String(name || '').trim();
  if (!s) return '';
  if (s.length > 80) return '';
  return s;
}

/* ---------------- вход ---------------- */

async function verifyCredentials(env, email, password) {
  const lookup = await gas(env, { action: 'authLookup', email: email });
  if (!lookup || lookup.status !== 'ok' || !lookup.user) {
    return { ok: false, message: 'Неверный логин или пароль' };
  }
  const u = lookup.user;
  let valid = false;
  let upgrade = false;

  if (u.hash && u.salt) {
    const hash = await pbkdf2(password, u.salt, Number(u.iter) || iterations(env));
    valid = safeEqual(hash, u.hash);
  } else if (u.legacyPass) {
    // Миграция старого открытого пароля при первом успешном входе.
    valid = safeEqual(u.legacyPass, password);
    upgrade = valid;
  }

  if (!valid) return { ok: false, message: 'Неверный логин или пароль' };

  if (upgrade) {
    const salt = randomSalt();
    const iter = iterations(env);
    const hash = await pbkdf2(password, salt, iter);
    await gas(env, {
      action: 'authSetHash',
      email: u.email,
      hash: hash,
      salt: salt,
      iter: iter,
      mustChange: false,
    });
  }

  return {
    ok: true,
    user: { email: u.email, name: u.name || '', role: u.role || 'Ученик' },
    mustChange: !!u.mustChange,
  };
}

async function handleLogin(request, env, payload) {
  const email = normalizeLogin(payload.email || payload.login);
  const password = String(payload.password != null ? payload.password : payload.pass || '');
  if (!email || !password) {
    return json({ status: 'error', message: 'Введите логин и пароль' }, 400, corsHeaders(resolveOrigin(request, env)));
  }
  const ip = clientIp(request);
  if (await isBlocked(env, email, ip)) {
    return json({ status: 'error', message: 'Слишком много попыток. Попробуйте позже.' }, 429, corsHeaders(resolveOrigin(request, env)));
  }

  const result = await verifyCredentials(env, email, password);
  if (!result.ok) {
    await noteFailure(env, email, ip);
    return json({ status: 'error', message: result.message }, 401, corsHeaders(resolveOrigin(request, env)));
  }

  await clearFailures(env, email, ip);
  const issued = await issueSession(request, env, result.user, 'user', result.mustChange);
  return json({
    status: 'ok',
    user: result.user,
    mustChange: result.mustChange,
    token: issued.token,
  }, 200, {
    ...corsHeaders(resolveOrigin(request, env)),
    'Set-Cookie': issued.cookie,
  });
}

async function handleRegister(request, env, payload) {
  const origin = resolveOrigin(request, env);
  const name = validateName(payload.name);
  const email = normalizeLogin(payload.email || payload.login);
  const password = String(payload.password != null ? payload.password : payload.pass || '');
  if (!name || !email || !password) {
    return json({ status: 'error', message: 'Заполните поля' }, 400, corsHeaders(origin));
  }
  if (!validLogin(email)) {
    return json({ status: 'error', message: 'Только ' + EMAIL_DOMAIN }, 400, corsHeaders(origin));
  }
  if (isCreatorLogin(email)) {
    return json({ status: 'error', message: 'Этот логин зарезервирован' }, 403, corsHeaders(origin));
  }
  if (password.length < 6) {
    return json({ status: 'error', message: 'Пароль минимум 6 символов' }, 400, corsHeaders(origin));
  }

  const ip = clientIp(request);
  if (await isBlocked(env, email, ip)) {
    return json({ status: 'error', message: 'Слишком много попыток. Попробуйте позже.' }, 429, corsHeaders(origin));
  }

  const existing = await gas(env, { action: 'authLookup', email: email });
  if (existing && existing.status === 'ok' && existing.user) {
    return json({ status: 'error', message: 'Логин занят' }, 409, corsHeaders(origin));
  }

  const salt = randomSalt();
  const iter = iterations(env);
  const hash = await pbkdf2(password, salt, iter);
  const created = await gas(env, {
    action: 'authCreate',
    email: email,
    name: name,
    hash: hash,
    salt: salt,
    iter: iter,
  });
  if (!created || created.status !== 'ok') {
    return json({ status: 'error', message: (created && created.message) || 'Не удалось создать аккаунт' }, 400, corsHeaders(origin));
  }

  await clearFailures(env, email, ip);
  const user = created.user || { email: email, name: name, role: 'Ученик' };
  const issued = await issueSession(request, env, user, 'user', false);
  return json({ status: 'ok', user: user, token: issued.token }, 200, {
    ...corsHeaders(origin),
    'Set-Cookie': issued.cookie,
  });
}

/* ---------------- профиль ---------------- */

async function handleUpdateProfile(request, env, payload) {
  const origin = resolveOrigin(request, env);
  const session = await readSession(request, env, 'user');
  if (!session) return json({ status: 'error', message: 'Сессия истекла' }, 401, corsHeaders(origin));
  const blockedProfile = mustChangeBlocked(request, env, session, origin);
  if (blockedProfile) return blockedProfile;

  const name = validateName(payload.name);
  const newEmail = normalizeLogin(payload.newEmail || payload.newLogin || session.sub);
  if (!name) return json({ status: 'error', message: 'Укажите имя и фамилию' }, 400, corsHeaders(origin));
  if (!validLogin(newEmail)) {
    return json({ status: 'error', message: 'Только ' + EMAIL_DOMAIN }, 400, corsHeaders(origin));
  }
  if (isCreatorLogin(newEmail) && session.sub !== CREATOR_EMAIL) {
    return json({ status: 'error', message: 'Этот логин зарезервирован' }, 403, corsHeaders(origin));
  }

  const res = await gas(env, {
    action: 'updateProfile',
    email: session.sub,
    newEmail: newEmail,
    name: name,
  });
  if (!res || res.status !== 'ok') {
    return json({ status: 'error', message: (res && res.message) || 'Не удалось сохранить' }, 400, corsHeaders(origin));
  }

  const user = res.user || { email: newEmail, name: name, role: session.role };
  const issued = await issueSession(request, env, user, 'user', false);
  return json({ status: 'ok', user: user, token: issued.token }, 200, {
    ...corsHeaders(origin),
    'Set-Cookie': issued.cookie,
  });
}

async function handleChangePassword(request, env, payload) {
  const origin = resolveOrigin(request, env);
  const session = await readSession(request, env, 'user');
  if (!session) return json({ status: 'error', message: 'Сессия истекла' }, 401, corsHeaders(origin));

  const oldPass = String(payload.oldPass || payload.oldPassword || '');
  const newPass = String(payload.newPass || payload.newPassword || '');
  if (!oldPass || !newPass) {
    return json({ status: 'error', message: 'Заполните поля' }, 400, corsHeaders(origin));
  }
  if (newPass.length < 6) {
    return json({ status: 'error', message: 'Пароль минимум 6 символов' }, 400, corsHeaders(origin));
  }

  const lookup = await gas(env, { action: 'authLookup', email: session.sub });
  if (!lookup || lookup.status !== 'ok' || !lookup.user) {
    return json({ status: 'error', message: 'Пользователь не найден' }, 404, corsHeaders(origin));
  }
  const u = lookup.user;
  let valid = false;
  if (u.hash && u.salt) {
    const hash = await pbkdf2(oldPass, u.salt, Number(u.iter) || iterations(env));
    valid = safeEqual(hash, u.hash);
  } else if (u.legacyPass) {
    valid = safeEqual(u.legacyPass, oldPass);
  }
  if (!valid) {
    return json({ status: 'error', message: 'Старый пароль неверный' }, 400, corsHeaders(origin));
  }

  const salt = randomSalt();
  const iter = iterations(env);
  const hash = await pbkdf2(newPass, salt, iter);
  const saved = await gas(env, {
    action: 'authSetHash',
    email: session.sub,
    hash: hash,
    salt: salt,
    iter: iter,
    mustChange: false,
  });
  if (!saved || saved.status !== 'ok') {
    return json({ status: 'error', message: (saved && saved.message) || 'Не удалось сохранить' }, 400, corsHeaders(origin));
  }

  const user = { email: session.sub, name: session.name || '', role: session.role || 'Ученик' };
  const issued = await issueSession(request, env, user, 'user', false);
  return json({ status: 'ok', user: user, token: issued.token }, 200, {
    ...corsHeaders(origin),
    'Set-Cookie': issued.cookie,
  });
}

/* ---------------- данные ученика ---------------- */

async function handleUserData(request, env, payload, action) {
  const origin = resolveOrigin(request, env);
  const session = await readSession(request, env, 'user');
  if (!session) return json({ status: 'error', message: 'Сессия истекла' }, 401, corsHeaders(origin));
  const blockedData = mustChangeBlocked(request, env, session, origin);
  if (blockedData) return blockedData;

  const clean = { ...payload, action: action, email: session.sub };
  delete clean.password;
  delete clean.pass;
  delete clean.secret;
  delete clean.adminEmail;
  delete clean.adminPass;

  const res = await gas(env, clean);
  if (action === 'myTasks' && res && Array.isArray(res.tasks)) {
    res.tasks = await Promise.all(res.tasks.map(async (task) => {
      const content = await loadTaskContent(env, task && task.id);
      const publicPart = publicTaskContent(content);
      return publicPart ? { ...task, ...publicPart } : task;
    }));
  }
  return json(res, 200, corsHeaders(origin));
}

/* ---------------- админ ---------------- */

async function handleAdminLogin(request, env, payload) {
  const origin = resolveOrigin(request, env);
  const email = normalizeLogin(payload.email || payload.login);
  const password = String(payload.password != null ? payload.password : payload.pass || '');
  if (!email || !password) {
    return json({ status: 'error', message: 'Введите логин и пароль' }, 400, corsHeaders(origin));
  }
  const ip = clientIp(request);
  if (await isBlocked(env, email, ip)) {
    return json({ status: 'error', message: 'Слишком много попыток. Попробуйте позже.' }, 429, corsHeaders(origin));
  }

  const result = await verifyCredentials(env, email, password);
  if (!result.ok) {
    await noteFailure(env, email, ip);
    return json({ status: 'error', message: result.message }, 401, corsHeaders(origin));
  }
  if (result.user.role !== 'Создатель') {
    return json({ status: 'error', message: 'Доступ только для создателей' }, 403, corsHeaders(origin));
  }

  await clearFailures(env, email, ip);
  const cookie = await issueSession(request, env, result.user, 'admin', false);
  return json({ status: 'ok', user: result.user, token: cookie.token }, 200, {
    ...corsHeaders(origin),
    'Set-Cookie': cookie.cookie,
  });
}

async function handleAdminSession(request, env) {
  const origin = resolveOrigin(request, env);
  const session = await readSession(request, env, 'admin');
  if (!session || session.role !== 'Создатель') {
    return json({ status: 'error', message: 'Нет доступа' }, 401, corsHeaders(origin));
  }
  return json({ status: 'ok', user: sessionUser(session) }, 200, corsHeaders(origin));
}

async function handleAdminData(request, env, payload, action, onResult) {
  const origin = resolveOrigin(request, env);
  const session = await readSession(request, env, 'admin');
  if (!session || session.role !== 'Создатель') {
    return json({ status: 'error', message: 'Нет доступа' }, 401, corsHeaders(origin));
  }

  const clean = { ...payload, action: action, actorEmail: session.sub };
  delete clean.password;
  delete clean.pass;
  delete clean.secret;
  delete clean.adminEmail;
  delete clean.adminPass;

  const res = await gas(env, clean);
  if (onResult) {
    try { await onResult(res, clean); } catch (e) { /* проверка не должна ломать публикацию */ }
  }
  return json(res, 200, corsHeaders(origin));
}

async function handleAdminResetPassword(request, env, payload) {
  const origin = resolveOrigin(request, env);
  const session = await readSession(request, env, 'admin');
  if (!session || session.role !== 'Создатель') {
    return json({ status: 'error', message: 'Нет доступа' }, 401, corsHeaders(origin));
  }

  const email = normalizeLogin(payload.email || payload.targetEmail);
  if (!validLogin(email)) {
    return json({ status: 'error', message: 'Пользователь не найден' }, 404, corsHeaders(origin));
  }

  const tempPassword = randomPassword(10);
  const salt = randomSalt();
  const iter = iterations(env);
  const hash = await pbkdf2(tempPassword, salt, iter);
  const saved = await gas(env, {
    action: 'authSetHash',
    email: email,
    hash: hash,
    salt: salt,
    iter: iter,
    mustChange: true,
  });
  if (!saved || saved.status !== 'ok') {
    return json({ status: 'error', message: (saved && saved.message) || 'Не удалось сбросить пароль' }, 400, corsHeaders(origin));
  }
  return json({ status: 'ok', email: email, tempPassword: tempPassword }, 200, corsHeaders(origin));
}

/* ---------------- маршрутизация ---------------- */

const ADMIN_ACTIONS = {
  adminUsers: 'adminUsers',
  adminSetRole: 'adminSetRole',
  adminDeleteUser: 'adminDeleteUser',
  adminTasks: 'adminTasks',
  adminCreateTask: 'adminCreateTask',
  adminDeleteTask: 'adminDeleteTask',
  adminSetTaskStatus: 'adminSetTaskStatus',
};

async function handle(request, env, payload) {
  const action = String(payload.action || '').trim();

  if (action === 'ping') {
    return json({ status: 'ok', message: 'pong' }, 200, corsHeaders(resolveOrigin(request, env)));
  }
  if (action === 'health') {
    const cors = corsHeaders(resolveOrigin(request, env));
    try {
      // Пустой email: при верном WORKER_SECRET таблица ответит
      // «Не указан пользователь», а при неверном — «Нет доступа».
      const probe = await gas(env, { action: 'authLookup', email: '' });
      const message = probe && probe.message ? String(probe.message) : '';
      const gasReady = message === 'Не указан пользователь' || (probe && probe.status === 'ok');
      return json({ status: 'ok', gas: gasReady ? 'ready' : 'no-secret' }, 200, cors);
    } catch (e) {
      return json({ status: 'ok', gas: 'unreachable' }, 200, cors);
    }
  }
  if (action === 'login') return handleLogin(request, env, payload);
  if (action === 'register') return handleRegister(request, env, payload);
  if (action === 'session') {
    const session = await readSession(request, env, 'user');
    const origin = resolveOrigin(request, env);
    if (!session) return json({ status: 'error', message: 'Нет сессии' }, 401, corsHeaders(origin));
    // Каждый заход продлевает сессию ещё на 30 дней.
    const renewed = await issueSession(request, env, sessionUser(session), 'user', !!session.mc);
    return json({
      status: 'ok',
      user: sessionUser(session),
      mustChange: !!session.mc,
      token: renewed.token,
    }, 200, {
      ...corsHeaders(origin),
      'Set-Cookie': renewed.cookie,
    });
  }
  if (action === 'logout') {
    return json({ status: 'ok' }, 200, {
      ...corsHeaders(resolveOrigin(request, env)),
      'Set-Cookie': clearCookie(request, USER_COOKIE),
    });
  }
  if (action === 'updateProfile') return handleUpdateProfile(request, env, payload);
  if (action === 'changePassword') return handleChangePassword(request, env, payload);
  if (action === 'deleteAccount') return handleDeleteAccount(request, env);

  if (action === 'adminLogin' || action === 'admin/login') return handleAdminLogin(request, env, payload);
  if (action === 'adminSession' || action === 'admin/session') return handleAdminSession(request, env);
  if (action === 'adminLogout' || action === 'admin/logout') {
    return json({ status: 'ok' }, 200, {
      ...corsHeaders(resolveOrigin(request, env)),
      'Set-Cookie': clearCookie(request, ADMIN_COOKIE),
    });
  }
  if (action === 'adminResetPassword' || action === 'admin/resetPassword') {
    return handleAdminResetPassword(request, env, payload);
  }
  if (action === 'checkAnswers') return handleCheckAnswers(request, env, payload);

  if (action === 'adminCreateTask') {
    return handleAdminData(request, env, payload, 'adminCreateTask', async (res) => {
      if (res && res.status === 'ok' && res.id) {
        await saveReferenceAnswers(env, res.id, payload.sections || []);
        await saveTaskContent(env, res.id, payload);
      }
    });
  }
  if (ADMIN_ACTIONS[action]) {
    return handleAdminData(request, env, payload, ADMIN_ACTIONS[action]);
  }

  if (action === 'stats' || action === 'myTasks' || action === 'completeTask') {
    return handleUserData(request, env, payload, action);
  }

  return json({ status: 'error', message: 'Неизвестное действие' }, 404, corsHeaders(resolveOrigin(request, env)));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    const isApi = path === '/api' || path === '';
    const origin = resolveOrigin(request, env);
    const cors = corsHeaders(origin);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (!isApi) {
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return new Response('Not found', { status: 404 });
    }

    if (request.method !== 'POST') {
      return json({ status: 'error', message: 'Метод не поддерживается' }, 405, cors);
    }

    let payload = null;
    try {
      payload = await request.json();
    } catch (e) {
      return json({ status: 'error', message: 'Некорректный запрос' }, 400, cors);
    }
    if (!payload || typeof payload !== 'object') {
      return json({ status: 'error', message: 'Некорректный запрос' }, 400, cors);
    }

    try {
      return await handle(request, env, payload);
    } catch (err) {
      const message = err && err.message ? err.message : 'Ошибка сервера';
      return json({ status: 'error', message: message }, 500, cors);
    }
  },
};

/* Экспорт для локальных тестов (Node). */
export const _test = {
  normalizeLogin,
  validLogin,
  pbkdf2,
  randomSalt,
  randomPassword,
  signToken,
  verifyToken,
  safeEqual,
  cleanReference,
  aiResultFrom,
  bytesToB64,
  b64ToBytes,
};
