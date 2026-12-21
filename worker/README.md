# BrainPay Beta API Worker

Один Worker делает две вещи:

- отдаёт сайт BrainPay Beta и админку (папка `../app/`);
- принимает запросы к API по пути `/api` и передаёт их в Google Apps Script.

Пароли не передаются в URL: только POST, хеширование PBKDF2-SHA256,
подписанные HttpOnly-сессии и проверка ролей на сервере.

```
https://<worker>.workers.dev/            — сайт для учеников
https://<worker>.workers.dev/admin/      — панель создателя
https://<worker>.workers.dev/api         — API
```

## Что нужно сделать один раз

### 1. Google Apps Script

1. Вставь `BrainPay_Server_v1.gs` в Apps Script, привязанный к таблице.
2. В **Project Settings → Script Properties** добавь:
   - `WORKER_SECRET` — длинная случайная строка (64 символа);
   - `CREATOR_PASS` — нужен только для первого `setup`, если аккаунта
     создателя ещё нет. После первого входа пароль превращается в хеш.
3. Запусти `setup` один раз.
4. Сделай **Deploy → New deployment → Web app**:
   - Execute as: **Me**;
   - Who has access: **Anyone**.
5. Скопируй URL вида `https://script.google.com/macros/s/.../exec`.

Старые открытые пароли автоматически превращаются в хеш при первом входе,
а колонка `pass` очищается.

### 2. Cloudflare Worker

Нужен бесплатный аккаунт Cloudflare (карта не требуется).

```powershell
cd worker
npm install -g wrangler
wrangler login
```

Создай KV для ограничения попыток (необязательно, но рекомендуется):

```powershell
wrangler kv namespace create RATE
```

Вставь полученный `id` в `wrangler.toml` и раскомментируй блок
`[[kv_namespaces]]`.

Задай секреты:

```powershell
wrangler secret put GAS_URL
wrangler secret put WORKER_SECRET
wrangler secret put SESSION_SECRET
```

- `GAS_URL` — URL из шага 1.
- `WORKER_SECRET` — тот же секрет, что в Script Properties.
- `SESSION_SECRET` — другая случайная строка:
  `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

## Структура папок

```
BrainPay/
├─ app/        — сайт, стили, скрипты, иконки и админка (всё в одном месте)
├─ worker/     — API Worker, тесты и настройки деплоя
└─ BrainPay_Server_v1.gs — исходник для Google Apps Script
```

Дублирующей папки `worker/public` больше нет: Worker отдаёт файлы прямо из
`app/`.

## Как обновить сайт

```powershell
cd worker
npm run deploy
```

Для локальной проверки — `npm run dev`.

`app/config.js` указывает на этот же Worker с путём `/api`. Менять его нужно
только если адрес Worker изменится.

## Ограничения Cloudflare

- PBKDF2 на бесплатном тарифе поддерживает не больше **100 000** итераций.
  Это значение уже стоит в `wrangler.toml`; больше ставить нельзя — Worker
  вернёт ошибку `iteration counts above 100000 are not supported`.
- Старые хеши проверяются со своим числом итераций, поэтому уменьшать
  значение безопасно.

## Сессии

- Основная сессия — HttpOnly cookie `bp_session` (и `bp_admin_session`).
- Запасной способ — тот же подписанный токен в `Authorization: Bearer ...`.
  Он нужен браузерам, которые блокируют cookie. Токен хранится в
  `localStorage` и удаляется при выходе.
- Сайт, API и админка живут на одном домене, поэтому cookie считается
  «своей» и не блокируется.
- Открывать `index.html` как файл (`file://`) нельзя: вход не сохранится.
  Используй адрес Worker.

## Удаление аккаунта учеником

В настройках есть «Опасная зона» → «Удалить аккаунт». Worker вызывает
действие `deleteAccount` в Apps Script; оно удаляет строку пользователя,
его задания и отметки о выполнении. Локальный `BrainPay_Server_v1.gs`
обновлён — после следующей публикации Apps Script удаление заработает и в облаке.
Создателя удалить нельзя.

## Проверка

```powershell
cd worker
npm test
```

Первый тест проверяет хеширование, подпись сессии и генерацию временного
пароля. Второй прогоняет весь путь через Worker с мок-сервером:
регистрацию, вход, сессию, смену логина, роли, сброс пароля, блокировку
данных до смены временного пароля и rate limit.

## Что теперь безопасно

- Пароль не попадает в URL, логи и историю.
- В таблице нет открытых паролей — только `pass_hash`, `salt`, `iter`.
- Сессию нельзя подделать без `SESSION_SECRET`.
- Роль берётся из подписанной сессии, а не из запроса.
- Данные ученика отдаются только по сессии: чужой `email` подставить нельзя.
- После 10 неудачных попыток вход временно блокируется.
- Создатель не может «посмотреть» пароль, только **сбросить** его:
  админка покажет временный пароль один раз и попросит сменить при входе.
- Переименоваться в логин создателя через API нельзя.
