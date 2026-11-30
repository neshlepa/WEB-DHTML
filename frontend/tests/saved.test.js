'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, makeResponse } = require('./helpers/harness');

const makeRecipe = (id, over = {}) => ({
  id,
  name: `Блюдо ${id}`,
  photoUrl: `/images/${id}.jpg`,
  time: 25,
  difficulty: 2,
  totalCalories: 410,
  totalProtein: 22,
  totalFat: 14,
  totalCarbohydrates: 48,
  ingredients: [{ name: 'Рис', amountGrams: 150 }],
  ...over,
});

test('saved.js: без токена показывает заглушку авторизации и не шлёт запросы', async () => {
  const p = load(['api.js', 'saved.js'], {
    fetchImpl: async () => makeResponse({ status: 401, body: 'Unauthorized' }),
  });
  await p.domReady();
  assert.match(p.el('savedWrapper').innerHTML, /Требуется авторизация/);
  assert.equal(p.fetchCalls.length, 0);
});

test('saved.js: новый пользователь — пустой список в избранном и лайках (200 OK)', async () => {
  const p = load(['api.js', 'saved.js'], {
    token: 'VALID_TOKEN',
    fetchImpl: async () => makeResponse({ status: 200, body: [] }),
  });
  await p.domReady();
  assert.equal(p.fetchCalls[0].url, '/api/recipes/favorites');
  assert.equal(p.fetchCalls[0].options.headers.Authorization, 'Bearer VALID_TOKEN');
  assert.match(p.el('savedContent').innerHTML, /В избранном пока пусто/);

  await p.run("switchTab('likes')");
  await p.settle();
  assert.equal(p.fetchCalls[1].url, '/api/recipes/likes');
  assert.match(p.el('savedContent').innerHTML, /Вы еще не поставили лайк/);
});

test('saved.js: сохраняет порядок сортировки с сервера (свежие первыми) и рендерит КБЖУ', async () => {
  const newestFirst = [makeRecipe(10, { name: 'Свежее' }), makeRecipe(5, { name: 'Старое' })];
  const p = load(['api.js', 'saved.js'], {
    token: 'VALID_TOKEN',
    fetchImpl: async () => makeResponse({ status: 200, body: newestFirst }),
  });
  await p.domReady();
  await p.settle(30);
  const html = p.el('savedContent').innerHTML;
  assert.ok(html.indexOf('Свежее') !== -1 && html.indexOf('Старое') !== -1, 'оба рецепта должны отрендериться');
  assert.ok(html.indexOf('Свежее') < html.indexOf('Старое'), 'свежий рецепт должен идти первым');
  assert.match(html, /<b>410<\/b> ккал/);
});

test('saved.js: при 25 лайках с бэкенда (LIMIT 20) отображаются ровно 20 карточек', async () => {
  const twentyRecipes = Array.from({ length: 20 }, (_, i) => makeRecipe(25 - i, { name: `Лайк #${25 - i}` }));
  const p = load(['api.js', 'saved.js'], {
    token: 'VALID_TOKEN',
    fetchImpl: async (url) => {
      if (String(url).endsWith('/likes')) return makeResponse({ status: 200, body: twentyRecipes });
      return makeResponse({ status: 200, body: [] });
    },
  });
  await p.domReady();
  await p.run("switchTab('likes')");
  await p.settle();
  const grid = p.el('savedContent').children[0];
  assert.equal(grid.children.length, 20);
  assert.doesNotMatch(p.el('savedContent').innerHTML, /Лайк #1\b/);
});

test('saved.js: при 401/403 на непубличной странице сбрасывает токен и ведёт на login.html', async () => {
  const p = load(['api.js', 'saved.js'], {
    token: 'EXPIRED_TOKEN',
    pathname: '/saved.html',
    fetchImpl: async () => makeResponse({ status: 403, body: 'Forbidden' }),
  });
  await p.domReady();
  assert.equal(p.storage.has('token'), false);
  assert.equal(p.location.href, 'login.html');
});
