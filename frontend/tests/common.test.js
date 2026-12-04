'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/harness');

function loadWithModals() {
  const p = load(['api.js', 'common.js']);
  const origGetById = p.doc.getElementById.bind(p.doc);
  let modalsCreated = false;

  p.doc.getElementById = (id) => {
    if (id === 'global-recipe-modal' && !modalsCreated) {
      modalsCreated = true;
      return null;
    }
    return origGetById(id);
  };

  return p;
}

test('common.js: для гостя рендерит «Гость» и кнопку «Войти», а по logout ведёт на login.html', async () => {
  const p = load(['api.js', 'common.js'], { pathname: '/saved.html' });
  await p.domReady();
  assert.match(p.el('header-root').innerHTML, /Гость/);
  assert.match(p.el('header-root').innerHTML, /Войти/);

  p.run('logout()');
  assert.equal(p.location.href, 'login.html');
});

test('common.js: для авторизованного пользователя отображает email и кнопку «Выйти»', async () => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: 'user@test.ru', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  const p = load(['api.js', 'common.js'], { token: `${header}.${payload}.sig`, pathname: '/main.html' });
  await p.domReady();
  assert.match(p.el('header-root').innerHTML, /user@test\.ru/);
  assert.match(p.el('header-root').innerHTML, /Выйти/);
});

test('common.js: renderAuthRequired выводит заглушку и кнопку перехода на login.html', () => {
  const p = load(['api.js', 'common.js']);
  const box = p.el('box');
  p.run(`renderAuthRequired(document.getElementById('box'), 'Нужен вход')`);
  assert.match(box.innerHTML, /Требуется авторизация/);
  assert.match(box.innerHTML, /Нужен вход/);
});

test('common.js: showRecipeModal заполняет название, КБЖУ, ингредиенты и открывает модалку', async () => {
  const p = load(['api.js', 'common.js']);
  await p.domReady();
  const sample = {
    name: 'Суп',
    photoUrl: '/img/soup.jpg',
    time: 30,
    difficulty: 3,
    totalCalories: 250.4,
    totalProtein: 12,
    totalFat: 8,
    totalCarbohydrates: 30,
    instruction: 'Варить 30 минут.',
    ingredients: [{ name: 'Вода', amountGrams: 500 }],
  };
  p.run(`window.showRecipeModal(${JSON.stringify(sample)})`);
  assert.equal(p.el('global-recipe-modal').style.display, 'flex');
  assert.match(p.el('global-recipe-content').innerHTML, /Суп/);
  assert.match(p.el('global-recipe-content').innerHTML, /Вода/);
  assert.match(p.el('global-recipe-content').innerHTML, /500 г/);
});
test('common.js: закрытие модального окна рецепта по крестику, клику по фону и клавише Escape', async () => {
  const p = loadWithModals();
  await p.domReady();

  const modal = p.el('global-recipe-modal');

  p.run('window.showRecipeModal(null)');
  assert.notEqual(modal.style.display, 'flex');

  p.run('window.showRecipeModal({})');
  assert.equal(modal.style.display, 'flex');
  assert.match(p.el('global-recipe-content').innerHTML, /Без названия/);
  assert.match(p.el('global-recipe-content').innerHTML, /Ингредиенты не указаны/);

  p.el('global-recipe-close').click();
  assert.equal(modal.style.display, 'none');

  p.run('window.showRecipeModal({ name: "Тест" })');
  modal.dispatch('click', { target: p.el('global-recipe-content') });
  assert.equal(modal.style.display, 'flex');
  modal.dispatch('click', { target: modal });
  assert.equal(modal.style.display, 'none');

  p.run('window.showRecipeModal({ name: "Тест 2" })');
  assert.equal(modal.style.display, 'flex');
  p.doc.dispatch('keydown', { key: 'Escape' });
  assert.equal(modal.style.display, 'none');
});

test('common.js: showConfirmModal возвращает true при подтверждении и false при отмене, клике по фону или Escape', async () => {
  const p = loadWithModals();
  await p.domReady();

  const modal = p.el('global-confirm-modal');
  const okBtn = p.el('global-confirm-ok');
  const cancelBtn = p.el('global-confirm-cancel');

  const p1 = p.run(`window.showConfirmModal('Удалить?', 'Точно удалить?', 'Да')`);
  assert.equal(modal.style.display, 'flex');
  assert.equal(p.el('global-confirm-title').textContent, 'Удалить?');
  assert.equal(p.el('global-confirm-text').textContent, 'Точно удалить?');
  assert.equal(okBtn.textContent, 'Да');
  okBtn.click();
  assert.equal(await p1, true);
  assert.equal(modal.style.display, 'none');

  const p2 = p.run(`window.showConfirmModal('Заголовок', 'Текст')`);
  assert.equal(okBtn.textContent, 'Подтвердить');
  cancelBtn.click();
  assert.equal(await p2, false);
  assert.equal(modal.style.display, 'none');

  const p3 = p.run(`window.showConfirmModal('Заголовок', 'Текст')`);
  modal.onclick({ target: modal });
  assert.equal(await p3, false);
  assert.equal(modal.style.display, 'none');

  const p4 = p.run(`window.showConfirmModal('Заголовок', 'Текст')`);
  p.doc.dispatch('keydown', { key: 'Escape' });
  assert.equal(await p4, false);
  assert.equal(modal.style.display, 'none');
});