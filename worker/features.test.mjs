import assert from 'node:assert/strict';
import worker, { _test as T } from './worker.js';

const kv = new Map();
const gasCalls = [];
let gasReply = { status: 'ok' };
let aiInput = null;
let aiReply = {
  choices: [{ message: { content: JSON.stringify({ results: [{ i: 0, correct: true, score: 1, comment: 'Смысл верный' }] }) } }],
};

globalThis.fetch = async (url, opts) => {
  const p = JSON.parse(opts.body || '{}');
  gasCalls.push(p);
  return new Response(JSON.stringify(gasReply), { status: 200, headers: { 'Content-Type': 'application/json' } });
};

const KV = {
  async get(key) { return kv.has(key) ? kv.get(key) : null; },
  async put(key, value) { kv.set(key, String(value)); },
  async delete(key) { kv.delete(key); },
};

const aiCalls = [];
const env = {
  GAS_URL: 'https://gas.test/exec',
  WORKER_SECRET: 'gas-secret',
  SESSION_SECRET: 'session-secret',
  PBKDF2_ITERATIONS: '10000',
  MAX_LOGIN_ATTEMPTS: '10',
  ALLOWED_ORIGINS: '*',
  TASK_ANSWERS: KV,
  AI: { async run(model, input) { aiCalls.push({ model, input }); aiInput = input; return aiReply; } },
};

async function call(payload, token) {
  const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const req = new Request('https://api.test/', { method: 'POST', headers, body: JSON.stringify(payload) });
  const res = await worker.fetch(req, env);
  return { status: res.status, data: await res.json() };
}

async function tokenFor(kind, role = 'Ученик') {
  const now = Math.floor(Date.now() / 1000);
  return T.signToken({ sub: 'ivan@brain.pay', name: 'Иван', role, kind, mc: 0, iat: now, exp: now + 600 }, env.SESSION_SECRET);
}

let passed = 0;
async function ok(name, fn) { await fn(); passed++; console.log('  ok  ' + name); }

async function main() {
  await ok('ping отвечает', async () => {
    const r = await call({ action: 'ping' });
    assert.equal(r.data.status, 'ok');
  });

  await ok('текст и фото задания доходят до ученика без эталонных ответов', async () => {
    kv.set('task:t1', JSON.stringify({
      description: 'Опишите диффузию',
      bannerTitle: 'Олимпиада',
      bannerSub: 'Естествознание',
      photo: 'data:image/png;base64,iVBORw0KGgo=',
      sections: [{
        name: 'Задача 1', points: 10, body: 'Опишите диффузию', type: 'text',
        answer: 'диффузия', options: [{ text: 'диффузия', correct: true }], photo: '',
      }],
    }));
    gasReply = { status: 'ok', tasks: [{ id: 't1', title: 'Олимпиада', reward: 10 }], balance: 0 };
    const r = await call({ action: 'myTasks', email: 'ivan@brain.pay' }, await tokenFor('user'));
    assert.equal(r.status, 200);
    const task = r.data.tasks[0];
    assert.equal(task.description, 'Опишите диффузию');
    assert.equal(task.bannerTitle, 'Олимпиада');
    assert.match(task.photo, /^data:image\/png;base64,/);
    assert.equal(task.sections[0].body, 'Опишите диффузию');
    const dumped = JSON.stringify(r.data);
    assert.equal(dumped.includes('"correct"'), false);
    assert.equal(dumped.includes('диффузия') && dumped.includes('"answer"'), false);
  });

  await ok('AI проверяет ответ и возвращает баллы', async () => {
    kv.set('answer:t1', JSON.stringify({ sections: [{
      name: 'Задача 1', points: 10, body: 'Опишите диффузию', answer: 'диффузия',
      type: 'text', options: [], correctOption: -1,
    }] }));
    gasReply = { status: 'ok' };
    const r = await call({ action: 'checkAnswers', id: 't1', answers: ['перемещение частиц'] }, await tokenFor('user'));
    assert.equal(r.status, 200);
    assert.equal(r.data.status, 'ok');
    assert.equal(r.data.correct, 1);
    assert.equal(r.data.earned, 10);
    assert.equal(r.data.results[0].comment, 'Смысл верный');
    assert.ok(aiInput.messages[1].content.includes('диффузия'));
    assert.equal(aiCalls[0].model, '@cf/mistralai/mistral-small-3.1-24b-instruct');
  });

  await ok('публикация задания сохраняет эталон и контент в KV', async () => {
    gasReply = { status: 'ok', id: 't2' };
    const r = await call({
      action: 'adminCreateTask', title: ' Новая ', subject: 'Естествознание', reward: 5,
      description: 'Тест', bannerTitle: 'Новая', bannerSub: 'Естествознание',
      photo: 'data:image/png;base64,iVBORw0KGgo=',
      sections: [{ name: 'Задача', points: 5, body: 'Тест', answer: 'ответ', type: 'text', options: [] }],
    }, await tokenFor('admin', 'Создатель'));
    assert.equal(r.data.status, 'ok');
    assert.ok(kv.has('answer:t2'));
    assert.ok(kv.has('task:t2'));
    assert.ok(JSON.parse(kv.get('answer:t2')).sections[0].answer === 'ответ');
    assert.ok(JSON.parse(kv.get('task:t2')).photo.startsWith('data:image/png'));
  });

  console.log('\nДополнительные тесты пройдены: ' + passed);
}

main().catch((err) => { console.error(err); process.exit(1); });
