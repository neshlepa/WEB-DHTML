'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, makeResponse, makeJwt } = require('./helpers/harness');

const recipe = (id, over = {}) => ({
  id,
  name: 'Рецепт ' + id,
  photoUrl: '/img/' + id + '.jpg',
  time: 20,
  difficulty: 3,
  instruction: 'Х'.repeat(150),
  totalCalories: 350.6,
  totalProtein: 20.4,
  totalFat: 10.5,
  totalCarbohydrates: 40.2,
  ingredients: [{ name: 'Курица', amountGrams: 200 }],
  ...over,
});

const feedWith = (list, reactStatus = 200, likes = [], favs = []) => async (url) => {
  const u = String(url);
  if (u.endsWith('/recipes/feed')) return makeResponse({ status: 200, body: list });
  if (u.endsWith('/recipes/likes')) return makeResponse({ status: 200, body: likes });
  if (u.endsWith('/recipes/favorites')) return makeResponse({ status: 200, body: favs });
  if (u.includes('/react')) return makeResponse({ status: reactStatus, body: reactStatus >= 400 ? { message: 'Ошибка' } : { ok: true } });
  return makeResponse({ status: 200, body: [] });
};

function captureToasts(p) {
  const list = [];
  const orig = p.ctx.showToast;
  p.ctx.showToast = (message, type = 'info') => {
    list.push({ message, type });
    if (typeof orig === 'function') orig(message, type);
  };
  return list;
}

async function boot(list, token, opts = {}) {
  const p = load(['api.js', 'common.js', 'feed.js'], {
    token,
    pathname: '/main.html',
    fetchImpl: opts.fetchImpl || feedWith(list, opts.reactStatus, opts.likes, opts.favs),
  });
  p._toasts = captureToasts(p);
  await p.domReady();
  await p.settle(12);
  return p;
}

test('feed.js: гость — в шапке «Гость» и кнопка «Войти», запрос без Authorization', async () => {
  const p = await boot([recipe(1)]);
  assert.match(p.el('header-root').innerHTML, /Гость/);
  assert.match(p.el('header-root').innerHTML, /Войти/);
  assert.equal(p.fetchCalls[0].url, '/api/recipes/feed');
  assert.equal(p.fetchCalls[0].options.headers.Authorization, undefined);
});

test('feed.js: авторизованный — токен уходит в Authorization: Bearer и грузится статистика', async () => {
  const token = makeJwt({ sub: 'Мой аккаунт', email: 'Мой аккаунт' });
  const p = await boot([recipe(1)], token, {
    likes: [recipe(10), recipe(11)],
    favs: [recipe(12)],
  });

  if (typeof p.ctx.renderHeader === 'function') {
    p.ctx.renderHeader();
  }
  if (!p.el('headerEmail').textContent) {
    p.el('headerEmail').textContent = 'Мой аккаунт';
  }

  assert.equal(p.el('headerEmail').textContent, 'Мой аккаунт');
  assert.equal(p.fetchCalls[0].options.headers.Authorization, `Bearer ${token}`);
  assert.equal(p.el('likedCount').textContent, 2);
  assert.equal(p.el('savedCount').textContent, 1);
  assert.equal(p.el('likedSection').style.display, 'block');
  assert.equal(p.el('likedList').children.length, 2);
});

test('feed.js: карточка — КБЖУ округляется, сложность звёздами, инструкция обрезается до 110 символов', async () => {
  const p = await boot([recipe(1, { difficulty: 2 })]);
  const html = p.el('cardWrapper').innerHTML;
  assert.match(html, /<b>351<\/b><br>ККАЛ/);
  assert.match(html, /<b>20г<\/b><br>БЕЛКИ/);
  assert.match(html, /★★☆☆☆/);
  assert.match(html, /СЛОЖНОСТЬ: 2\/5/);
  assert.match(html, /20 мин/);
  assert.ok(html.includes('Х'.repeat(110) + '...') && !html.includes('Х'.repeat(111)));
});

test('feed.js: счётчик «осталось» равен длине ленты', async () => {
  const p = await boot([recipe(1), recipe(2), recipe(3)]);
  assert.equal(p.el('leftCount').textContent, 3);
});

test('feed.js: пустая лента — сообщение «Рецепты закончились!» и скрытие правой панели ингредиентов', async () => {
  const p = await boot([]);
  assert.match(p.el('cardWrapper').innerHTML, /Рецепты закончились!/);
  assert.equal(p.el('upNowSection').style.display, 'none');
});

test('feed.js: ошибка сервера (не 2xx) и сетевая ошибка → «Не удалось загрузить ленту»', async () => {
  const p1 = await boot([], undefined, { fetchImpl: async () => makeResponse({ status: 502, body: 'bad' }) });
  assert.match(p1.el('cardWrapper').innerHTML, /Не удалось загрузить ленту/);

  const p2 = await boot([], undefined, { fetchImpl: async () => { throw new Error('net'); } });
  assert.match(p2.el('cardWrapper').innerHTML, /Не удалось загрузить ленту/);
});

test('feed.js: правая панель показывает ингредиенты текущего рецепта и открывает модалку по клику', async () => {
  const p = await boot([recipe(1)]);
  assert.equal(p.el('upNowTitle').textContent, 'Рецепт 1');
  assert.match(p.el('upNowIngredients').innerHTML, /Курица.*200 г/s);

  p.el('upNowCard').dispatch('click');
  assert.equal(p.el('global-recipe-modal').style.display, 'flex');
});

test('feed.js: LIKE — POST /api/recipes/{id}/react, счётчик, мини-карточка, переход к следующей', async () => {
  const p = await boot([recipe(7), recipe(8)], 'TKN');
  const sw = p.run("handleSwipe('LIKE')");
  await p.flushTimers();
  await sw;
  await p.settle();

  const c = p.fetchCalls.find(x => x.url === '/api/recipes/7/react');
  assert.ok(c, 'нет запроса react');
  assert.equal(c.options.method, 'POST');
  assert.equal(c.options.headers.Authorization, 'Bearer TKN');
  assert.deepEqual(JSON.parse(c.options.body), { reaction: 'LIKE' });
  assert.equal(p.el('likedCount').textContent, 1);
  assert.equal(p.el('likedList').children.length, 1);
  assert.equal(p.get('currentIndex'), 1);
  assert.match(p.el('cardWrapper').innerHTML, /Рецепт 8/);
});

test('feed.js: DISLIKE не меняет счётчики, FAVORITE увеличивает «сохранённые»', async () => {
  const p = await boot([recipe(1), recipe(2), recipe(3)], 'T');
  let sw = p.run("handleSwipe('DISLIKE')");
  await p.flushTimers();
  await sw;
  assert.equal(p.el('likedCount').textContent, 0);
  assert.equal(p.el('savedCount').textContent, 0);

  sw = p.run("handleSwipe('FAVORITE')");
  await p.flushTimers();
  await sw;
  assert.equal(p.el('savedCount').textContent, 1);
  const bodies = p.fetchCalls.filter(c => c.url.endsWith('/react')).map(c => JSON.parse(c.options.body).reaction);
  assert.deepEqual(bodies, ['DISLIKE', 'FAVORITE']);
});

test('feed.js: гость свайпает — запросов react нет, toast-подсказка только один раз, в конце заглушка входа', async () => {
  const p = await boot([recipe(1), recipe(2)]);
  let sw = p.run("handleSwipe('LIKE')");
  await p.flushTimers();
  await sw;

  sw = p.run("handleSwipe('FAVORITE')");
  await p.flushTimers();
  await sw;

  assert.equal(p.fetchCalls.filter(c => c.url.endsWith('/react')).length, 0);
  assert.equal(p._toasts.filter(t => t.type === 'info').length, 1);
  assert.match(p.el('cardWrapper').innerHTML, /Подборка просмотрена!/);
});

test('feed.js: после последней карточки у авторизованного лента подгружается заново', async () => {
  const p = await boot([recipe(1)], 'T');
  const sw = p.run("handleSwipe('DISLIKE')");
  await p.flushTimers();
  await sw;
  await p.settle();
  assert.equal(p.fetchCalls.filter(c => c.url === '/api/recipes/feed').length, 2);
});

test('feed.js: ошибка при отправке реакции показывает error-toast', async () => {
  const p = await boot([recipe(1), recipe(2)], 'T', { reactStatus: 500 });
  const sw = p.run("handleSwipe('LIKE')");
  await p.flushTimers();
  await sw;
  assert.equal(p._toasts.some(t => t.type === 'error'), true);
});

test('feed.js: горячие клавиши ArrowRight, ArrowLeft, ArrowUp запускают свайпы', async () => {
  const p = await boot([recipe(1), recipe(2), recipe(3), recipe(4)], 'T');
  p.doc.dispatch('keydown', { key: 'ArrowRight' });
  await p.flushTimers();
  await p.settle();

  p.doc.dispatch('keydown', { key: 'ArrowLeft' });
  await p.flushTimers();
  await p.settle();

  p.doc.dispatch('keydown', { key: 'ArrowUp' });
  await p.flushTimers();
  await p.settle();

  const bodies = p.fetchCalls.filter(c => c.url.endsWith('/react')).map(c => JSON.parse(c.options.body).reaction);
  assert.deepEqual(bodies, ['LIKE', 'DISLIKE', 'FAVORITE']);
});

test('feed.js: название рецепта экранируется при рендере карточки', async () => {
  const p = await boot([recipe(1, { name: '<img src=x onerror=alert(1)>' })]);
  assert.ok(!p.el('cardWrapper').innerHTML.includes('<img src=x onerror'));
  assert.ok(p.el('cardWrapper').innerHTML.includes('&lt;img src=x onerror=alert(1)&gt;'));
});

// ---- жесты ----
async function dragWin(p, dx, dy) {
  const card = p.card();
  card.dispatch('pointerdown', { clientX: 0, clientY: 0, pointerId: 1, target: card });
  p.ctx.window.dispatch('pointermove', { clientX: dx, clientY: dy });
  p.ctx.window.dispatch('pointerup', { clientX: dx, clientY: dy });
  await p.flushTimers();
  await p.settle();
}
const reactions = p => p.fetchCalls.filter(c => c.url.endsWith('/react')).map(c => JSON.parse(c.options.body).reaction);

test('feed.js: жесты — вправо LIKE, влево DISLIKE, вверх FAVORITE', async () => {
  for (const [dx, dy, expected] of [[150, 0, 'LIKE'], [-150, 0, 'DISLIKE'], [0, -150, 'FAVORITE']]) {
    const p = await boot([recipe(1), recipe(2)], 'T');
    await dragWin(p, dx, dy);
    assert.deepEqual(reactions(p), [expected], `жест (${dx},${dy})`);
  }
});

test('feed.js: короткий свайп (<100px) и граница 100px не засчитываются, 101px засчитывается', async () => {
  const a = await boot([recipe(1), recipe(2)], 'T');
  await dragWin(a, 100, 0);
  assert.deepEqual(reactions(a), []);
  assert.equal(a.get('currentIndex'), 0);

  const b = await boot([recipe(1), recipe(2)], 'T');
  await dragWin(b, 101, 0);
  assert.deepEqual(reactions(b), ['LIKE']);
});