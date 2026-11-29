'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, makeResponse } = require('./helpers/harness');

const r1 = { id: 1, name: 'Овсянка', totalCalories: 300, totalProtein: 10, totalFat: 6, totalCarbohydrates: 50, time: 10 };
const r2 = { id: 2, name: 'Салат', totalCalories: 220, totalProtein: 5, totalFat: 15, totalCarbohydrates: 12, time: 15 };
async function flushAll(p, rounds = 40) {
  for (let i = 0; i < rounds; i++) {
    await new Promise(r => setImmediate(r));
  }
}
async function waitUntil(fn, timeoutMs = 1500, label = 'условие') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return;
    await new Promise(r => setImmediate(r));
  }
  assert.fail(`Таймаут (${timeoutMs} мс) в ожидании: ${label}`);
}

function captureToasts(p) {
  const captured = [];
  const orig = p.ctx.showToast;
  p.ctx.showToast = (message, type = 'info') => {
    captured.push({ message, type });
    if (typeof orig === 'function') orig(message, type);
  };
  return captured;
}

test('meal-plan.js: без токена рендерит блок авторизации', async () => {
  const p = load(['api.js', 'meal-plan.js'], {
    fetchImpl: async () => makeResponse({ status: 401, body: 'Unauthorized' }),
  });
  await p.domReady();
  assert.match(p.el('planWrapper').innerHTML, /Требуется авторизация/);
  assert.equal(p.fetchCalls.length, 0);
});

test('meal-plan.js: загрузка коллекции (Лайки + Избранное) в сайдбар ячейки', async () => {
  const p = load(['api.js', 'meal-plan.js'], {
    token: 'TKN',
    fetchImpl: async (url) => {
      if (String(url).endsWith('/meal-plans')) return makeResponse({ status: 200, body: [] });
      if (String(url).endsWith('/recipes/collection')) return makeResponse({ status: 200, body: [r1, r2] });
      return makeResponse({ status: 200, body: {} });
    },
  });
  await p.domReady();
  await p.run('openCellModal(1, "BREAKFAST")');
  await p.settle();
  assert.equal(p.el('collection-list').children.length, 2);
});

test('meal-plan.js: сохранение плана, перезапись и поддержка дублирующегося recipeId', async () => {
  let storedPlan = [];
  const p = load(['api.js', 'meal-plan.js'], {
    token: 'TKN',
    fetchImpl: async (url, opts = {}) => {
      const u = String(url);
      const method = (opts.method || 'GET').toUpperCase();
      if (u.endsWith('/meal-plans') && method === 'GET') {
        return makeResponse({ status: 200, body: storedPlan });
      }
      if (u.endsWith('/meal-plans') && method === 'POST') {
        const body = JSON.parse(opts.body);
        storedPlan = body.cells.map(c => ({
          dayNumber: c.dayNumber,
          mealType: c.mealType,
          recipeId: c.recipeId,
          recipe: c.recipeId === 2 ? r2 : r1,
        }));
        return makeResponse({ status: 200, body: { ok: true } });
      }
      return makeResponse({ status: 200, body: [] });
    },
  });
  await p.domReady();
  await p.run('initGrid(1)');

  // Сохранение с дубликатом recipeId: 1 в двух приёмах пищи
  p.run('mealPlanData = [{ dayNumber: 1, mealType: "BREAKFAST", recipeId: 1, recipe: ' + JSON.stringify(r1) + ' }, { dayNumber: 1, mealType: "DINNER", recipeId: 1, recipe: ' + JSON.stringify(r1) + ' }]');
  const savedOk = await p.run('savePlan(true)');
  assert.equal(savedOk, true);
  assert.equal(storedPlan.length, 2);

  // Перезапись другим набором ячеек
  p.run('mealPlanData = [{ dayNumber: 1, mealType: "LUNCH", recipeId: 2, recipe: ' + JSON.stringify(r2) + ' }]');
  await p.run('savePlan(true)');
  assert.equal(storedPlan.length, 1);
  assert.equal(storedPlan[0].mealType, 'LUNCH');
  assert.equal(storedPlan[0].recipeId, 2);
});

test('meal-plan.js: при 400 на несуществующем recipeId сохранение возвращает false и показывает ошибку', async () => {
  const initialCells = [{ dayNumber: 1, mealType: 'BREAKFAST', recipeId: 1, recipe: r1 }];
  const p = load(['api.js', 'meal-plan.js'], {
    token: 'TKN',
    fetchImpl: async (url, opts = {}) => {
      const u = String(url);
      const method = (opts.method || 'GET').toUpperCase();
      if (u.endsWith('/meal-plans') && method === 'GET') return makeResponse({ status: 200, body: initialCells });
      if (u.endsWith('/meal-plans') && method === 'POST') {
        return makeResponse({ status: 400, body: { message: 'Рецепт не найден' } });
      }
      return makeResponse({ status: 200, body: [] });
    },
  });
  const toasts = captureToasts(p);

  await p.domReady();
  await waitUntil(() => p.get('mealPlanData').length === 1, 1500, 'загрузка начального плана');
  assert.equal(p.get('mealPlanData')[0].recipeId, 1);

  p.run('mealPlanData = [{ dayNumber: 1, mealType: "BREAKFAST", recipeId: 999999 }]');
  const res = await p.run('savePlan(true)');
  await p.settle(12);
  await waitUntil(() => toasts.length > 0, 1500, 'появление toast-ошибки');

  assert.equal(res, false);
  assert.equal(toasts.some(t => t.type === 'error'), true);
});

test('meal-plan.js: DELETE плана работает на существующем и пустом плане', async () => {
  let deleteCalls = 0;
  const p = load(['api.js', 'meal-plan.js'], {
    token: 'TKN',
    confirmResult: true,
    fetchImpl: async (url, opts = {}) => {
      const u = String(url);
      const method = (opts.method || 'GET').toUpperCase();
      if (u.endsWith('/meal-plans') && method === 'GET') {
        return makeResponse({ status: 200, body: [{ dayNumber: 1, mealType: 'BREAKFAST', recipeId: 1, recipe: r1 }] });
      }
      if (u.endsWith('/meal-plans') && method === 'DELETE') {
        deleteCalls++;
        return makeResponse({ status: 200, body: '' });
      }
      return makeResponse({ status: 200, body: [] });
    },
  });
  await p.domReady();
  await p.run('resetPlan()');
  assert.equal(deleteCalls, 1);
  assert.equal(p.get('mealPlanData').length, 0);

  // Повторный сброс пустого плана также проходит без ошибки
  await p.run('resetPlan()');
  assert.equal(deleteCalls, 2);
});

test('meal-plan.js: suggest исключает skippedRecipeIds и при 400 идёт по второму кругу', async () => {
  let suggestCount = 0;
  const p = load(['api.js', 'meal-plan.js'], {
    token: 'TKN',
    fetchImpl: async (url, opts = {}) => {
      if (String(url).endsWith('/meal-plans')) return makeResponse({ status: 200, body: [] });
      if (String(url).endsWith('/meal-plans/suggest')) {
        suggestCount++;
        const body = JSON.parse(opts.body);
        if (suggestCount === 1) return makeResponse({ status: 200, body: r1 });
        if (suggestCount === 2) {
          assert.deepEqual(body.skippedRecipeIds, [1]);
          return makeResponse({ status: 400, body: { message: 'Больше нет подходящих рецептов для этого приема пищи' } });
        }
        assert.deepEqual(body.skippedRecipeIds, []);
        return makeResponse({ status: 200, body: r2 });
      }
      return makeResponse({ status: 200, body: [] });
    },
  });
  await p.domReady();
  p.run('currentCell = { dayNumber: 1, mealType: "BREAKFAST" }');

  await p.run('suggestRecipe()');
  assert.equal(p.get('currentSuggestedRecipe').id, 1);

  await p.run('suggestRecipe()');
  assert.equal(p.get('currentSuggestedRecipe').id, 2);
  assert.equal(suggestCount, 3);
});


test('meal-plan.js: shopping-list проверяет пустой план и группировку/суммирование граммовок', async () => {
  const p = load(['api.js', 'meal-plan.js'], {
    token: 'TKN',
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.endsWith('/meal-plans/shopping-list')) {
        return makeResponse({
          status: 200,
          body: {
            totalPrice: 245.5,
            items: [{ ingredientName: 'Яйца', totalGrams: 180, estimatedPrice: 245.5 }],
          },
        });
      }
      if (u.endsWith('/meal-plans')) {
        return makeResponse({ status: 200, body: [{ dayNumber: 1, mealType: 'BREAKFAST', recipeId: 1, recipe: r1 }] });
      }
      return makeResponse({ status: 200, body: [] });
    },
  });
  const toasts = captureToasts(p);

  await p.domReady();
  await waitUntil(() => p.get('mealPlanData').length === 1, 1500, 'загрузка плана');

  p.ctx.testR1 = r1;
  p.run('mealPlanData = [{ dayNumber: 1, mealType: "BREAKFAST", recipeId: 1, recipe: testR1 }]');
  p.run('setUnsavedState(false)');
  await p.run('openShoppingList()');
  await p.settle(25);

  const errToast = toasts.find(t => t.type === 'error');
  assert.equal(errToast, undefined, `Неожиданная ошибка openShoppingList: ${errToast && errToast.message}`);

  assert.equal(p.el('shopping-total-price').textContent, 'Итого: 245.50 ₽');
  assert.match(p.el('shopping-items-list').innerHTML, /Яйца.*180 г/s);
});

test('meal-plan.js: renderGrid считает КБЖУ за день и clearCurrentCell очищает ячейку', async () => {
  const p = load(['api.js', 'meal-plan.js'], {
    token: 'TKN',
    fetchImpl: async () => makeResponse({ status: 200, body: [] }),
  });
  await p.domReady();
  await flushAll(p);
  p.run('initGrid(3)');
  assert.match(p.el('grid-header').innerHTML, /День 3/);
  assert.doesNotMatch(p.el('grid-header').innerHTML, /День 4/);

  p.ctx.testR1 = r1;
  p.ctx.testR2 = r2;
  p.run(`mealPlanData = [
    { dayNumber: 1, mealType: 'BREAKFAST', recipeId: 1, recipe: testR1 },
    { dayNumber: 1, mealType: 'LUNCH', recipeId: 2, recipe: testR2 }
  ]`);
  p.run('renderGrid(3)');
  const bodyHtml = p.el('grid-body').innerHTML;
  assert.match(bodyHtml, /520 ккал/);

  p.run('currentCell = { dayNumber: 1, mealType: "BREAKFAST" }');
  p.run('clearCurrentCell()');
  assert.equal(p.get('mealPlanData').length, 1);
  assert.equal(p.get('hasUnsavedChanges'), true);
});