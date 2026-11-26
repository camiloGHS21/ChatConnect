import assert from 'node:assert/strict';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { createSsrLoader } from './viteSsr.js';

export const sessionKey = '_REBACK_AUTH_KEY_';

export const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

/** A separate harness: existing suites keep their original loader and globals. */
export async function createFunctionalHarness() {
  // Bootstrap's transition helper expects computed CSS durations, absent in bare jsdom.
    const dom = new JSDOM('<!doctype html><html><head><style>* { transition-duration: 0s; transition-delay: 0s; }</style></head><body></body></html>', {
    url: 'http://localhost/', pretendToBeVisual: true,
  });
  const descriptors = new Map();
  const globals = {
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element, Node: dom.window.Node,
    MutationObserver: dom.window.MutationObserver,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [key, value] of Object.entries(globals)) {
    descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  const { createRoot } = await import('react-dom/client');
  const { MemoryRouter, useLocation } = await import('react-router-dom');
  const loader = await createSsrLoader();
  const { AuthProvider, useAuthContext } = await loader.load('/src/context/useAuthContext.jsx');
  const { NotificationProvider } = await loader.load('/src/context/useNotificationContext.jsx');
  const { default: http } = await loader.load('/src/helpers/httpClient.js');
  let root;
  let container;
  let restoreTimers;
  let unexpectedRequests = [];

  function SessionProbe() {
    const { user, isAuthenticated } = useAuthContext();
    const location = useLocation();
    return React.createElement('output', { 'data-testid': 'session' }, JSON.stringify({
      user: user ?? null, isAuthenticated, path: location.pathname + location.search,
    }));
  }

  function wrap(element, { route = '/', notifications = true } = {}) {
    const content = React.createElement(AuthProvider, null,
      React.createElement(SessionProbe), element);
    return React.createElement(MemoryRouter, {
      initialEntries: [route], future: { v7_startTransition: true, v7_relativeSplatPath: true },
    }, notifications ? React.createElement(NotificationProvider, null, content) : content);
  }

  function begin(t) {
    unexpectedRequests = [];
    document.body.innerHTML = '';
    localStorage.clear();
    for (const cookie of document.cookie.split(';')) {
      document.cookie = `${cookie.split('=')[0].trim()}=; Max-Age=0; path=/`;
    }
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    // NotificationProvider and Bootstrap schedule timers outside React effects.
    // Track them per test and cancel after unmount, before restoring the globals.
    const timers = new Set();
    const intervals = new Set();
    const { setTimeout, clearTimeout, setInterval, clearInterval } = globalThis;
    const timeoutMock = t.mock.method(globalThis, 'setTimeout', (callback, delay, ...args) => {
      const id = setTimeout(() => { timers.delete(id); callback(...args); }, delay);
      timers.add(id);
      return id;
    });
    const intervalMock = t.mock.method(globalThis, 'setInterval', (...args) => {
      const id = setInterval(...args);
      intervals.add(id);
      return id;
    });
    restoreTimers = () => {
      for (const id of timers) clearTimeout(id);
      for (const id of intervals) clearInterval(id);
      timeoutMock.mock.restore();
      intervalMock.mock.restore();
    };
    // Any unconfigured HTTP operation is a test failure, never real I/O.
    for (const method of ['get', 'post', 'patch', 'put', 'delete']) {
      t.mock.method(http, method, async (url) => {
              const message = `Unexpected ${method.toUpperCase()} ${url}`;
              unexpectedRequests.push(message);
              throw new Error(message);
            });
    }
  }

  const render = async (element) => {
    await act(async () => { root.render(element); });
  };
  const query = (selector) => {
    const element = document.querySelector(selector);
    assert.ok(element, `Missing element: ${selector}`);
    return element;
  };
  const button = (text) => {
    const element = [...document.querySelectorAll('button')].find((node) => node.textContent.includes(text));
    assert.ok(element, `Missing button: ${text}`);
    return element;
  };
  const click = async (element) => {
    await act(async () => { (typeof element === 'string' ? button(element) : element).click(); });
  };
  const change = async (element, value) => {
    if (typeof element === 'string') element = query(element);
    const prototype = element.tagName === 'SELECT'
      ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype;
    // Bypass React's value tracker to model a browser-originated change.
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
    await act(async () => {
      element.dispatchEvent(new dom.window.Event(element.tagName === 'SELECT' ? 'change' : 'input', {
        bubbles: true,
      }));
    });
  };
  const submit = async () => {
    await act(async () => {
      query('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    });
  };
  const cleanup = async () => {
    try { if (root) await act(async () => { root.unmount(); }); }
    finally {
      root = null;
      container?.remove();
      restoreTimers?.();
      restoreTimers = null;
    }
    const unexpected = unexpectedRequests;
    unexpectedRequests = [];
    assert.deepEqual(unexpected, [], 'Unconfigured HTTP requests must not be swallowed by UI error handlers');
  };
  const close = async () => {
    try {
      try { await cleanup(); } finally { await loader.close(); }
    }
    finally {
      dom.window.close();
      for (const [key, descriptor] of descriptors) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      }
    }
  };
  return {
    begin, render, wrap, query, button, click, change, submit, cleanup, close, http,
    load: loader.load,
    read: (selector) => JSON.parse(query(selector).textContent),
    session: () => JSON.parse(query('[data-testid="session"]').textContent),
    text: () => document.body.textContent,
  };
}
