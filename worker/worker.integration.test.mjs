import assert from 'node:assert/strict';
import worker from './worker.js';

const db = new Map();
let lastGas = null;

function ok(data) {
  return { status: 'ok', ...data };
}

function jsonResponse(data) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

globalThis.fetch = async (url, opts) => {
  const p = JSON.parse(opts.body || '{}');
  lastGas = p;
  if (p.secret !== 'gas-secret') return jsonResponse({ status: 'error', message: 'Нет доступа' });

  switch (p.action) {
    case 'authLookup': {
      const u = db.get(p.email);
      if (!u) return jsonResponse(ok({ user: null }));
      return jsonResponse(ok({
        user: {
          email: u.email,
          name: u.name,
          role: u.role,
          hash: u.hash || '',
          salt: u.salt || '',
          iter: u.iter || 0,
          mustChange: !!u.mustChange,
          legacyPass: u.hash ? '' : (u.pass || ''),
        },
      }));
    }
    case 'authCreate': {
      if (db.has(p.email)) return jsonResponse({ status: 'error', message: 'Логин занят' });
      const role = p.email === 'creator@example.invalid' ? 'Создатель' : 'Ученик';
      const u = { email: p.email, name: p.name, role, hash: p.hash, salt: p.salt, iter: p.iter, mustChange: false };
      db.set(p.email, u);
      return jsonResponse(ok({ user: { email: u.email, name: u.name, role: u.role } }));
    }
    case 'authSetHash': {
      const u = db.get(p.email);
      if (!u) return jsonResponse({ status: 'error', message: 'Пользователь не найден' });
      u.hash = p.hash;
      u.salt = p.salt;
      u.iter = p.iter;
      u.mustChange = !!p.mustChange;
      delete u.pass;
      return jsonResponse(ok({}));
    }
    case 'updateProfile': {
      const u = db.get(p.email);
      if (!u) return jsonResponse({ status: 'error', message: 'Пользователь не найден' });
      if (p.newEmail && p.newEmail !== p.email) {
        if (db.has(p.newEmail)) return jsonResponse({ status: 'error', message: 'Логин занят' });
        db.delete(p.email);
        u.email = p.newEmail;
        db.set(p.newEmail, u);
      }
      u.name = p.name;
      return jsonResponse(ok({ user: { email: u.email, name: u.name, role: u.role } }));
    }
    case 'stats':
      return jsonResponse(ok({ stats: { total: 1, today: 0, assigned: 1, balance: 10 } }));
    case 'myTasks':
      return jsonResponse(ok({ tasks: [], balance: 0 }));
    case 'adminUsers':
      return jsonResponse(ok({ users: [...db.values()].map((u) => ({ email: u.email, name: u.name, role: u.role })) }));
    default:
      return jsonResponse(ok({}));
  }
};

const env = {
  GAS_URL: 'https://gas.test/exec',
  WORKER_SECRET: 'gas-secret',
  SESSION_SECRET: 'session-secret',
  PBKDF2_ITERATIONS: '10000',
  MAX_LOGIN_ATTEMPTS: '10',
  ALLOWED_ORIGINS: '*',
};

async function call(body, cookie, ip, token) {
  const headers = {
    'Content-Type': 'application/json',
    'CF-Connecting-IP': ip || '1.2.3.4',
  };
  if (cookie) headers.Cookie = cookie;
  if (token) headers.Authorization = 'Bearer ' + token;
  const req = new Request('https://api.test/', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const res = await worker.fetch(req, env);
  const data = await res.json();
  return {
    status: res.status,
    data,
    cookie: res.headers.get('Set-Cookie') || '',
  };
}

function cookieValue(setCookie) {
  return String(setCookie || '').split(';')[0];
}

let passed = 0;
async function okTest(name, fn) {
  await fn();
  passed++;
  console.log('  ok  ' + name);
}

async function main() {
  let sessionCookie = '';

  await okTest('регистрация создаёт сессию', async () => {
    const r = await call({ action: 'register', name: 'Иван', email: 'ivan', password: 'secret1' });
    assert.equal(r.status, 200);
    assert.equal(r.data.status, 'ok');
    assert.equal(r.data.user.email, 'ivan@brain.pay');
    assert.match(r.cookie, /bp_session=/);
    sessionCookie = cookieValue(r.cookie);
    assert.equal(lastGas.action, 'authCreate');
    assert.ok(lastGas.hash && lastGas.salt && lastGas.iter === 10000);
    assert.equal(lastGas.pass, undefined);
  });

  let savedToken = '';
  await okTest('сессия восстанавливается и продлевается на 30 дней', async () => {
    const r = await call({ action: 'session' }, sessionCookie);
    assert.equal(r.status, 200);
    assert.equal(r.data.user.email, 'ivan@brain.pay');
    assert.match(r.cookie, /bp_session=/);
    assert.match(r.cookie, /Max-Age=2592000/);
    assert.ok(r.data.token);
    savedToken = r.data.token;
    sessionCookie = cookieValue(r.cookie);
  });

  await okTest('испорченная cookie не мешает токену из localStorage', async () => {
    const r = await call({ action: 'session' }, 'bp_session=stale-invalid-cookie', '1.2.3.4', savedToken);
    assert.equal(r.status, 200);
    assert.equal(r.data.user.email, 'ivan@brain.pay');
    assert.match(r.cookie, /bp_session=/);
    sessionCookie = cookieValue(r.cookie);
    savedToken = r.data.token;
  });

  await okTest('сессия живёт и без cookie, только по токену', async () => {
    const r = await call({ action: 'session' }, '', '1.2.3.4', savedToken);
    assert.equal(r.status, 200);
    assert.equal(r.data.user.email, 'ivan@brain.pay');
    assert.match(r.cookie, /bp_session=/);
    sessionCookie = cookieValue(r.cookie);
    savedToken = r.data.token;
  });

  await okTest('без cookie данные недоступны', async () => {
    const r = await call({ action: 'stats' });
    assert.equal(r.status, 401);
  });

  await okTest('email подставляется из сессии, а не из запроса', async () => {
    const r = await call({ action: 'stats', email: 'hacker@brain.pay' }, sessionCookie);
    assert.equal(r.status, 200);
    assert.equal(lastGas.email, 'ivan@brain.pay');
  });

  await okTest('неверный пароль даёт общую ошибку', async () => {
    const r = await call({ action: 'login', email: 'ivan', password: 'wrongpass' });
    assert.equal(r.status, 401);
    assert.equal(r.data.message, 'Неверный логин или пароль');
  });

  await okTest('правильный пароль пускает', async () => {
    const r = await call({ action: 'login', email: 'ivan', password: 'secret1' });
    assert.equal(r.status, 200);
    assert.equal(r.data.status, 'ok');
  });

  await okTest('смена логина перевыпускает сессию', async () => {
    const r = await call({ action: 'updateProfile', name: 'Иван Петров', newEmail: 'ivan2' }, sessionCookie);
    assert.equal(r.status, 200);
    assert.equal(r.data.user.email, 'ivan2@brain.pay');
    assert.match(r.cookie, /bp_session=/);
    sessionCookie = cookieValue(r.cookie);
    const s = await call({ action: 'session' }, sessionCookie);
    assert.equal(s.data.user.email, 'ivan2@brain.pay');
  });

  await okTest('нельзя переименоваться в создателя', async () => {
    const r = await call({ action: 'updateProfile', name: 'Хакер', newEmail: 'creator@example.invalid' }, sessionCookie);
    assert.equal(r.status, 403);
    const r2 = await call({ action: 'updateProfile', name: 'Хакер', newEmail: 'creator@brain.pay' }, sessionCookie);
    assert.equal(r2.status, 403);
  });

  await okTest('ученик не может войти в админку', async () => {
    const r = await call({ action: 'adminLogin', email: 'ivan2', password: 'secret1' });
    assert.equal(r.status, 403);
  });

  await okTest('создатель входит в админку', async () => {
    // Создатель создаётся через setup() в таблице, публичная регистрация запрещена.
    db.set('creator@example.invalid', {
      email: 'creator@example.invalid',
      name: 'Создатель',
      role: 'Создатель',
      pass: 'creator1',
    });
    const reg = await call({ action: 'register', name: 'Хакер', email: 'creator@example.invalid', password: 'hacked1' });
    assert.equal(reg.status, 403);
    const r = await call({ action: 'adminLogin', email: 'creator@example.invalid', password: 'creator1' });
    assert.equal(r.status, 200);
    assert.match(r.cookie, /bp_admin_session=/);
    const adminCookie = cookieValue(r.cookie);
    const users = await call({ action: 'adminUsers' }, adminCookie);
    assert.equal(users.status, 200);
    assert.ok(users.data.users.some((u) => u.email === 'ivan2@brain.pay'));
  });

  await okTest('сброс пароля выдаёт временный и требует смену', async () => {
    const admin = await call({ action: 'adminLogin', email: 'creator@example.invalid', password: 'creator1' });
    const adminCookie = cookieValue(admin.cookie);
    const r = await call({ action: 'adminResetPassword', email: 'ivan2' }, adminCookie);
    assert.equal(r.status, 200);
    assert.equal(r.data.tempPassword.length, 10);
    const login = await call({ action: 'login', email: 'ivan2', password: r.data.tempPassword });
    assert.equal(login.status, 200);
    assert.equal(login.data.mustChange, true);

    const tempCookie = cookieValue(login.cookie);
    const blocked = await call({ action: 'stats' }, tempCookie);
    assert.equal(blocked.status, 403);
    assert.equal(blocked.data.mustChange, true);

    const changed = await call({
      action: 'changePassword',
      oldPass: r.data.tempPassword,
      newPass: 'newsecret1',
    }, tempCookie);
    assert.equal(changed.status, 200);
    const freshCookie = cookieValue(changed.cookie);
    assert.ok(freshCookie);

    const session = await call({ action: 'session' }, freshCookie);
    assert.equal(session.data.mustChange, false);
    const stats = await call({ action: 'stats' }, freshCookie);
    assert.equal(stats.status, 200);
  });

  await okTest('после 10 неудач вход блокируется', async () => {
    for (let i = 0; i < 10; i++) {
      const r = await call({ action: 'login', email: 'brute', password: 'nope' }, '', '9.9.9.9');
      assert.equal(r.status, 401);
    }
    const blocked = await call({ action: 'login', email: 'brute', password: 'nope' }, '', '9.9.9.9');
    assert.equal(blocked.status, 429);
  });

  console.log('\nИнтеграционные тесты пройдены: ' + passed);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
