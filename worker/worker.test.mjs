import assert from 'node:assert/strict';
import { _test as T } from './worker.js';

let passed = 0;
function ok(name, fn) {
  return Promise.resolve(fn()).then(() => {
    passed++;
    console.log('  ok  ' + name);
  });
}

async function main() {
  await ok('normalizeLogin добавляет домен', () => {
    assert.equal(T.normalizeLogin('Ivan'), 'ivan@brain.pay');
    assert.equal(T.normalizeLogin('ivan@brain.pay'), 'ivan@brain.pay');
    assert.equal(T.normalizeLogin('  IVAN@BRAIN.PAY '), 'ivan@brain.pay');
  });

  await ok('validLogin принимает только brain.pay', () => {
    assert.equal(T.validLogin('ivan@brain.pay'), true);
    assert.equal(T.validLogin('ivan@mail.ru'), false);
    assert.equal(T.validLogin('a@brain.pay'), false);
  });

  await ok('PBKDF2 стабилен и различает пароли', async () => {
    const salt = T.randomSalt();
    const a = await T.pbkdf2('password1', salt, 10000);
    const b = await T.pbkdf2('password1', salt, 10000);
    const c = await T.pbkdf2('password2', salt, 10000);
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.equal(T.safeEqual(a, b), true);
    assert.equal(T.safeEqual(a, c), false);
  });

  await ok('соль разная для каждого пароля', () => {
    assert.notEqual(T.randomSalt(), T.randomSalt());
  });

  await ok('токен подписывается и проверяется', async () => {
    const secret = 'test-secret';
    const token = await T.signToken({ sub: 'ivan@brain.pay', exp: Math.floor(Date.now() / 1000) + 60 }, secret);
    const payload = await T.verifyToken(token, secret);
    assert.equal(payload.sub, 'ivan@brain.pay');
    assert.equal(await T.verifyToken(token, 'other-secret'), null);
    assert.equal(await T.verifyToken(token + 'x', secret), null);
  });

  await ok('истёкший токен отклоняется', async () => {
    const secret = 'test-secret';
    const token = await T.signToken({ sub: 'ivan@brain.pay', exp: Math.floor(Date.now() / 1000) - 1 }, secret);
    assert.equal(await T.verifyToken(token, secret), null);
  });

  await ok('временный пароль нужной длины', () => {
    const p = T.randomPassword(10);
    assert.equal(p.length, 10);
    assert.match(p, /^[A-Za-z0-9]+$/);
    assert.notEqual(p, T.randomPassword(10));
  });

  console.log('\nВсе тесты пройдены: ' + passed);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
