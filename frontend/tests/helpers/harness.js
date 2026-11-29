'use strict';
// Мини-«браузер» для запуска js/*.js фронтенда без установки jsdom/Jest.
// Работает на встроенном node:test (Node 18+).
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const JS_DIR = process.env.FRONTEND_JS_DIR || path.resolve(__dirname, '../../js');

class FakeElement {
  constructor(id) {
    this.id = id;
    this.style = {};
    this.textContent = '';
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.className = '';
    this.children = [];
    this.listeners = {};
    this._inner = '';
    this.dataset = {};
    const set = new Set();
    this.classList = {
      add: c => set.add(c),
      remove: c => set.delete(c),
      toggle: (c, force) => {
        if (force === undefined) {
          if (set.has(c)) set.delete(c);
          else set.add(c);
        } else if (force) {
          set.add(c);
        } else {
          set.delete(c);
        }
      },
      contains: c => set.has(c),
    };
    this.onInnerHTML = null;
  }
  click() {
    if (typeof this.onclick === 'function') this.onclick();
    this.dispatch('click');
  }
  insertAdjacentHTML(_position, html) {
      this._inner += html;
  }
  get innerHTML() {
    const childrenHtml = this.children.map(c => {
      if (typeof c === 'string') return c;
      const inner = c.innerHTML || c.textContent || '';
      return c.className ? `<div class="${c.className}">${inner}</div>` : inner;
    }).join('');
    return this._inner + childrenHtml;
  }
  set innerHTML(v) {
    this._inner = v;
    this.children = [];
    if (this.onInnerHTML) this.onInnerHTML(v);
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  dispatch(type, ev = {}) {
    const e = Object.assign({ preventDefault() { e.defaultPrevented = true; }, target: this }, ev);
    for (const fn of this.listeners[type] || []) fn(e);
    return e;
  }
  appendChild(child) { this.children.push(child); return child; }
  prepend(child) { this.children.unshift(child); return child; }
  remove() {}
  setPointerCapture() {}
  closest(selector) {
      if (this._closest) return this._closest;
      if (!selector) return null;
      const cls = selector.startsWith('.') ? selector.slice(1) : null;
      if (cls && ((this.className || '').split(/\s+/).includes(cls) || this.classList.contains(cls))) {
        return this;
      }
      return null;
  }
  querySelector(selector) {
    const matches = (el) => {
      if (!el || typeof el !== 'object') return false;
      if (selector.startsWith('.')) {
        const cls = selector.slice(1);
        return (el.className || '').split(/\s+/).includes(cls) || (el.classList && el.classList.contains(cls));
      }
      if (selector.startsWith('#')) {
        return el.id === selector.slice(1);
      }
      if (el.id === selector) return true;
      return typeof el._inner === 'string' && el._inner.includes(`<${selector}`);
    };
    if (matches(this)) return new FakeElement(selector);
    for (const child of this.children) {
      if (child && typeof child.querySelector === 'function') {
        const found = child.querySelector(selector);
        if (found) return found;
      }
    }
    return null;
  }
  querySelectorAll() {
    return [];
  }
}

function makeResponse({ status = 200, body = '' } = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: name => (String(name).toLowerCase() === 'content-length' ? String(Buffer.byteLength(text)) : null) },
    text: async () => text,
    json: async () => JSON.parse(text),
  };
}

function makeJwt(payload = { sub: 'user@example.com', exp: Math.floor(Date.now() / 1000) + 3600 }) {
  const b64 = s => Buffer.from(JSON.stringify(s)).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.sig`;
}

/**
 * @param {string|string[]} scripts
 * @param {object} opts { token, fetchImpl, confirmResult, pathname }
 */
function load(scripts, opts = {}) {
  const scriptList = Array.isArray(scripts) ? scripts : [scripts];
  const els = new Map();
  const timers = [];
  const alerts = [];
  const toasts = [];
  const fetchCalls = [];
  const storage = new Map();
  if (opts.token) storage.set('token', opts.token);
  const location = { href: '', pathname: opts.pathname || '/meal-plan.html' };
  const checked = { allergens: [], preferences: [] };

  const doc = new FakeElement('document');
  const card = { current: null };
  doc.body = new FakeElement('body');
  doc.getElementById = id => {
    if (id === 'currentCard') {
      const w = els.get('cardWrapper');
      if (!w || !w.innerHTML.includes('id="currentCard"')) return null;
      return card.current;
    }
    if (!els.has(id)) {
      const e = new FakeElement(id);
      els.set(id, e);
      if (id === 'cardWrapper') e.onInnerHTML = () => { card.current = new FakeElement('currentCard'); };
    }
    return els.get(id);
  };
  doc.createElement = tag => new FakeElement(tag);
  doc.querySelector = sel => doc.querySelectorAll(sel)[0] || null;
  doc.querySelectorAll = sel => {
    const m = /name="(\w+)"/.exec(sel);
    return m ? (checked[m[1]] || []) : [];
  };

  const fetchImpl = opts.fetchImpl || (async () => makeResponse({ status: 200, body: [] }));
  const winListeners = {};
  const urlObj = { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} };
  const windowObj = {
    location,
    URL: urlObj,
    showRecipeModal: recipe => { windowObj._lastRecipeModal = recipe; },
    showConfirmModal: async () => (opts.confirmResult !== undefined ? opts.confirmResult : true),
    addEventListener(type, fn) { (winListeners[type] ||= []).push(fn); },
    dispatch(type, ev = {}) {
      for (const fn of winListeners[type] || []) fn(ev);
    },
  };

  const ctx = vm.createContext({
    atob: typeof atob === 'function' ? atob : (s => Buffer.from(s, 'base64').toString('binary')),
    btoa: typeof btoa === 'function' ? btoa : (s => Buffer.from(s, 'binary').toString('base64')),
    URL: { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} },
    Blob: class Blob { constructor(parts) { this.parts = parts; } },
    Date, RegExp, Map, setImmediate, clearTimeout, AbortController,
    document: doc,
    URL: urlObj,
    window: windowObj,
    localStorage: {
      getItem: k => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: k => storage.delete(k),
    },
    fetch: (...a) => {
      fetchCalls.push({ url: a[0], options: a[1] || {} });
      return fetchImpl(...a);
    },
    alert: m => alerts.push(m),
    showToast: (message, type = 'info') => toasts.push({ message, type }),
    renderAuthRequired: (container, desc) => {
      if (container) {
        container.innerHTML = `<div class="auth-required-box"><h2>Требуется авторизация</h2><p>${desc || ''}</p></div>`;
      }
    },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    console: { log() {}, error() {}, warn() {} },
    parseInt, parseFloat, Math, JSON, Array, Object, Number, String, Boolean, Set, Error,
  });
  windowObj.self = windowObj;

  for (const script of scriptList) {
    const fullPath = path.join(JS_DIR, script);
    const code = fs.readFileSync(fullPath, 'utf8');
    vm.runInContext(code, ctx, { filename: require('node:url').pathToFileURL(fullPath).href });
  }

  return {
    ctx,
    doc,
    el: id => doc.getElementById(id),
    card: () => doc.getElementById('currentCard'),
    fetchCalls,
    alerts,
    toasts,
    location,
    storage,
    checked,
    get: expr => vm.runInContext(expr, ctx),
    run: expr => vm.runInContext(expr, ctx),
    async domReady() {
      doc.dispatch('DOMContentLoaded');
      await this.settle();
    },
    async settle(n = 8) { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); },
    async flushTimers() {
      let guard = 0;
      while (timers.length && guard++ < 50) { const t = timers.shift(); t.fn(); await this.settle(); }
    },
  };
}

module.exports = { load, makeResponse, FakeElement, makeJwt };