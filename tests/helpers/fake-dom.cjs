// script.js・lp.js をそのまま vm で動かすための、最小限の DOM。
// tests/*.cjs だけを node --test が拾うので、helpers/ の下に置く。
class FakeElement {
  constructor(attrs = {}) {
    this.attrs = new Map(Object.entries(attrs).filter(([key]) => key !== "text"));
    this.listeners = {};
    this.classes = new Set();
    this.classList = {
      add: (...names) => names.forEach((n) => this.classes.add(n)),
      remove: (...names) => names.forEach((n) => this.classes.delete(n)),
      contains: (name) => this.classes.has(name),
      toggle: (name, force = !this.classes.has(name)) => {
        if (force) this.classes.add(name);
        else this.classes.delete(name);
        return force;
      },
    };
    this.hidden = false;
    this.textContent = attrs.text || "";
    this.open = false;
    this.id = attrs.id || "";
    this.selectors = {};
    this.lists = {};
  }
  getAttribute(name) {
    return this.attrs.has(name) ? this.attrs.get(name) : null;
  }
  setAttribute(name, value) {
    this.attrs.set(name, String(value));
  }
  hasAttribute(name) {
    return this.attrs.has(name);
  }
  removeAttribute(name) {
    this.attrs.delete(name);
  }
  addEventListener(type, handler) {
    (this.listeners[type] ||= []).push(handler);
  }
  fire(type, extra = {}) {
    const event = { target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...extra };
    (this.listeners[type] || []).forEach((handler) => handler(event));
    return event;
  }
  querySelector(selector) {
    return this.selectors[selector] || null;
  }
  querySelectorAll(selector) {
    return this.lists[selector] || [];
  }
  focus() {}
}

// vm 側で作ったオブジェクトはプロトタイプが違うので、JSON で写してから比べる
function recorder() {
  const events = [];
  return {
    events,
    va: (type, payload) => events.push(JSON.parse(JSON.stringify([type, payload]))),
    gtag: (...args) => events.push(JSON.parse(JSON.stringify(args))),
    fbq: (...args) => events.push(JSON.parse(JSON.stringify(args))),
  };
}

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

// IntersectionObserver の代わり。emit([[要素, 見えているか], ...]) で呼び出す
function fakeObserverClass(observers) {
  return class {
    constructor(callback) {
      this.callback = callback;
      this.targets = [];
      observers.push(this);
    }
    observe(target) {
      this.targets.push(target);
    }
    unobserve() {}
    disconnect() {}
    emit(entries) {
      this.callback(entries.map(([target, isIntersecting]) => ({ target, isIntersecting })));
    }
  };
}

module.exports = { FakeElement, recorder, memoryStorage, fakeObserverClass };
