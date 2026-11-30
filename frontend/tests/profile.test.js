'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, makeResponse, FakeElement } = require('./helpers/harness');

const PROFILE = {
  email: 'u@mail.ru',
  gender: 'FEMALE',
  age: 30,
  height: 170,
  weight: 60.5,
  allergens: ['LACTOSE', 'EGGS'],
  preferences: ['VEGAN'],
};
const get = (status, body) => async () => makeResponse({ status, body });

function fillFormStrings(p, vals = {}) {
  p.el('gender').value = vals.gender ?? 'FEMALE';
  p.el('age').value = vals.age ?? '30';
  p.el('height').value = vals.height ?? '170';
  p.el('weight').value = vals.weight ?? '60.5';
}

async function boot(opts) {
  const p = load(['api.js', 'common.js', 'profile.js'], {
    pathname: '/profile.html',
    ...opts,
  });
  await p.domReady();
  await p.settle(12);
  return p;
}

test('profile.js: без токена рендерит блок авторизации и не шлёт запросы', async () => {
  const p = await boot({ fetchImpl: get(401, '') });
  assert.match(p.el('profileWrapper').innerHTML, /Требуется авторизация/);
  assert.equal(p.fetchCalls.length, 0);
});

test('profile.js: профиль загружается с Bearer-токеном, поля заполняются', async () => {
  const p = await boot({ token: 'T', fetchImpl: get(200, PROFILE) });
  assert.equal(p.fetchCalls[0].url, '/api/users/profile');
  assert.equal(p.fetchCalls[0].options.headers.Authorization, 'Bearer T');
  assert.equal(p.el('email').value, 'u@mail.ru');
  assert.equal(p.el('gender').value, 'FEMALE');
  assert.equal(p.el('age').value, 30);
  assert.equal(p.el('height').value, 170);
  assert.equal(p.el('weight').value, 60.5);
});

test('profile.js: отмеченные аллергены (включая CITRUSES) и предпочтения рисуются как checked', async () => {
  const p = await boot({
    token: 'T',
    fetchImpl: get(200, { ...PROFILE, allergens: ['LACTOSE', 'EGGS', 'CITRUSES'] }),
  });
  const a = p.el('allergens-container').innerHTML;
  assert.match(a, /value="LACTOSE"\s+checked/);
  assert.match(a, /value="EGGS"\s+checked/);
  assert.match(a, /value="CITRUSES"\s+checked/);
  assert.doesNotMatch(a, /value="GLUTEN"\s+checked/);
  assert.match(p.el('preferences-container').innerHTML, /value="VEGAN"\s+checked/);
});

test('profile.js: новый пользователь (пустой профиль) — поля пустые', async () => {
  const p = await boot({
    token: 'T',
    fetchImpl: get(200, { email: 'n@n.ru', gender: null, age: null, height: null, weight: null, allergens: [], preferences: [] }),
  });
  assert.equal(p.el('gender').value, '');
  assert.equal(p.el('age').value, '');
  assert.equal(p.el('height').value, '');
  assert.equal(p.el('weight').value, '');
});

test('profile.js: 401/403 — токен удаляется, редирект на login.html', async () => {
  const p = await boot({ token: 'OLD', fetchImpl: get(403, 'x') });
  assert.equal(p.storage.has('token'), false);
  assert.equal(p.location.href, 'login.html');
});

test('profile.js: сетевая ошибка при загрузке — сообщение об ошибке', async () => {
  const p = await boot({ token: 'T', fetchImpl: async () => { throw new Error('Сбой сети'); } });
  assert.match(p.el('statusMessage').textContent, /Сбой сети/);
  assert.equal(p.el('statusMessage').className, 'error-message');
});

test('profile.js: сохранение — PUT с выбранными чекбоксами, числами и null для пустых полей', async () => {
  const p = await boot({
    token: 'T',
    fetchImpl: async () => makeResponse({ status: 200, body: PROFILE }),
  });
  fillFormStrings(p, { gender: 'MALE', age: '25', height: '180', weight: '75.5' });
  p.checked.allergens = [{ value: 'GLUTEN' }, { value: 'SOY' }];
  p.checked.preferences = [{ value: 'HIGH_PROTEIN' }];

  const ev = p.el('profileForm').dispatch('submit');
  await p.settle(12);

  assert.equal(ev.defaultPrevented, true);
  const put = p.fetchCalls.find(c => c.options.method === 'PUT');
  assert.equal(put.options.headers.Authorization, 'Bearer T');
  assert.deepEqual(JSON.parse(put.options.body), {
    gender: 'MALE',
    age: 25,
    height: 180,
    weight: 75.5,
    allergens: ['GLUTEN', 'SOY'],
    preferences: ['HIGH_PROTEIN'],
  });
  assert.equal(p.el('statusMessage').textContent, 'Профиль успешно сохранён!');
  assert.equal(p.el('statusMessage').className, 'success-message');
  assert.equal(p.el('saveBtn').disabled, false);

  fillFormStrings(p, { gender: '', age: '', height: '', weight: '' });
  p.el('profileForm').dispatch('submit');
  await p.settle(12);
  const puts = p.fetchCalls.filter(c => c.options.method === 'PUT');
  const secondBody = JSON.parse(puts[1].options.body);
  assert.equal(secondBody.gender, null);
  assert.equal(secondBody.age, null);
  assert.equal(secondBody.height, null);
  assert.equal(secondBody.weight, null);
});

test('profile.js: ошибка сохранения — показывается текст сервера', async () => {
  const p = await boot({
    token: 'T',
    fetchImpl: async (u, o) => (o && o.method === 'PUT'
      ? makeResponse({ status: 400, body: { message: 'Неверные данные' } })
      : makeResponse({ status: 200, body: PROFILE })),
  });
  fillFormStrings(p);
  p.el('profileForm').dispatch('submit');
  await p.settle(12);
  assert.equal(p.el('statusMessage').textContent, 'Неверные данные');
  assert.equal(p.el('statusMessage').className, 'error-message');
});

test('profile.js: сообщение скрывается через 3.5 секунды', async () => {
  const p = await boot({ token: 'T', fetchImpl: get(200, PROFILE) });
  fillFormStrings(p);
  p.el('profileForm').dispatch('submit');
  await p.settle(12);
  await p.flushTimers();
  assert.equal(p.el('statusMessage').style.display, 'none');
});

test('profile.js: клик по чекбоксу переключает класс checked у плашки', async () => {
  const p = await boot({ token: 'T', fetchImpl: get(200, PROFILE) });
  const label = new FakeElement('label');
  const cb = { type: 'checkbox', checked: true, closest: () => label };
  p.doc.dispatch('change', { target: cb });
  assert.ok(label.classList.contains('checked'));
  cb.checked = false;
  p.doc.dispatch('change', { target: cb });
  assert.ok(!label.classList.contains('checked'));
});