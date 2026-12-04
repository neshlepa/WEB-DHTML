'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, makeResponse } = require('./helpers/harness');

function makeJwt(payloadObj) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  return `${header}.${payload}.sig`;
}

test('api.js: escapeHtml экранирует спецсимволы и безопасно обрабатывает null/undefined', () => {
  const p = load('api.js');
  assert.equal(p.run('escapeHtml(null)'), '');
  assert.equal(p.run('escapeHtml(undefined)'), '');
  assert.equal(
    p.run(`escapeHtml('<script>alert("x")</script>&\\'')`),
    '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&amp;&#39;'
  );
});

test('api.js: getToken и getUserEmail читают валидный токен и удаляют просроченный', () => {
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  const validToken = makeJwt({ sub: 'qa@example.com', exp: futureExp });
  const p1 = load('api.js', { token: validToken });
  assert.equal(p1.run('getToken()'), validToken);
  assert.equal(p1.run('getUserEmail()'), 'qa@example.com');

  const pastExp = Math.floor(Date.now() / 1000) - 60;
  const expiredToken = makeJwt({ sub: 'qa@example.com', exp: pastExp });
  const p2 = load('api.js', { token: expiredToken });
  assert.equal(p2.run('getToken()'), null);
  assert.equal(p2.storage.has('token'), false);
});

test('api.js: fetchApi отправляет JSON и Bearer-токен и разбирает ответ', async () => {
  const p = load('api.js', {
    token: 'TKN_123',
    fetchImpl: async () => makeResponse({ status: 200, body: { ok: true } }),
  });
  const res = await p.run(`fetchApi('/meal-plans', { method: 'POST', body: { a: 1 } })`);
  assert.deepEqual(res, { ok: true });
  assert.equal(p.fetchCalls[0].url, '/api/meal-plans');
  assert.equal(p.fetchCalls[0].options.method, 'POST');
  assert.equal(p.fetchCalls[0].options.headers.Authorization, 'Bearer TKN_123');
  assert.equal(p.fetchCalls[0].options.body, '{"a":1}');
});

test('api.js: 401/403 очищает токен и редиректит на login.html с приватных страниц', async () => {
  const p = load('api.js', {
    token: 'BAD_TKN',
    pathname: '/meal-plan.html',
    fetchImpl: async () => makeResponse({ status: 403, body: '{"message":"Forbidden"}' }),
  });
  const res = await p.run(`fetchApi('/meal-plans')`);
  assert.equal(res, null);
  assert.equal(p.storage.has('token'), false);
  assert.equal(p.location.href, 'login.html');
});

test('api.js: normalizeArray достаёт массив из объекта по ключам и возвращает [] при промахе', () => {
  const p = load('api.js');
  assert.deepEqual(JSON.parse(JSON.stringify(p.run('normalizeArray([1, 2])'))), [1, 2]);
  assert.deepEqual(JSON.parse(JSON.stringify(p.run('normalizeArray({ cells: [{ id: 1 }] })'))), [{ id: 1 }]);
  assert.deepEqual(JSON.parse(JSON.stringify(p.run('normalizeArray({ other: 123 })'))), []);
});

test('api.js: fetchApi обрабатывает 204 No Content и не редиректит с main.html при 401', async () => {
  const p204 = load('api.js', {
    token: 'TKN',
    fetchImpl: async () => makeResponse({ status: 204, body: '' }),
  });
  const emptyRes = await p204.run(`fetchApi('/meal-plans', { method: 'DELETE' })`);
  assert.equal(emptyRes, null);

  const pPub = load('api.js', {
    token: 'BAD',
    pathname: '/main.html',
    fetchImpl: async () => makeResponse({ status: 401, body: '{"message":"Expired"}' }),
  });
  await assert.rejects(
    () => pPub.run(`fetchApi('/recipes/favorites')`),
    (err) => err && err.status === 401
  );
  assert.equal(pPub.location.href, '');
});

test('api.js: 401 на /users/login пробрасывает ошибку с сообщением без редиректа', async () => {
  const p = load('api.js', {
    pathname: '/login.html',
    fetchImpl: async () => makeResponse({ status: 401, body: { message: 'Неверный пароль' } }),
  });
  await assert.rejects(
    () => p.run(`fetchApi('/users/login', { method: 'POST', body: {} })`),
    (err) => err && err.status === 401 && err.message === 'Неверный пароль'
  );
  assert.equal(p.location.href, '');
});

test('api.js: downloadPdf скачивает файл при 200 OK и редиректит без токена', async () => {
  const pNoAuth = load('api.js');
  await pNoAuth.run(`downloadPdf('/meal-plans/pdf', 'plan.pdf')`);
  assert.equal(pNoAuth.location.href, 'login.html');

  const pOk = load('api.js', {
    token: 'TKN',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      blob: async () => new pOk.ctx.Blob(['%PDF']),
      text: async () => '%PDF',
    }),
  });
  let clickedLink = null;
  const origCreate = pOk.doc.createElement.bind(pOk.doc);
  pOk.doc.createElement = (tag) => {
    const el = origCreate(tag);
    if (tag === 'a') {
      clickedLink = el;
      el.click = () => { clickedLink._clicked = true; };
    }
    return el;
  };

  await pOk.run(`downloadPdf('/meal-plans/pdf', 'plan.pdf')`);
  assert.equal(pOk.fetchCalls[0].url, '/api/meal-plans/pdf');
  assert.equal(pOk.fetchCalls[0].options.headers.Authorization, 'Bearer TKN');
  assert.ok(clickedLink, 'должна создаваться ссылка <a>');
  assert.equal(clickedLink.download, 'plan.pdf');
  assert.equal(clickedLink.href, 'blob:mock');
  assert.equal(clickedLink._clicked, true);
});