'use strict';

/**
 * Background-worker tests with a mocked chrome.* surface.
 *
 * Each "worker" is a fresh VM context running lib/time.js + background.js,
 * sharing one pair of storage areas — exactly what a Manifest V3
 * service-worker restart looks like: all in-memory state is gone, only
 * chrome.storage survives. The headline test proves time totals keep
 * accumulating across such restarts.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const TIME_SRC = fs.readFileSync(path.join(ROOT, 'lib/time.js'), 'utf8');
const BACKGROUND_SRC = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');

function makeStorageArea(store) {
  return {
    async get(keys) {
      if (keys == null) return structuredClone(store);
      const list = Array.isArray(keys) ? keys : [keys];
      const out = {};
      for (const key of list) {
        if (key in store) out[key] = structuredClone(store[key]);
      }
      return out;
    },
    async set(items) {
      for (const [key, value] of Object.entries(items)) {
        store[key] = structuredClone(value);
      }
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const key of list) delete store[key];
    }
  };
}

/** A tiny fake browser: one focused window, a set of tabs, shared storage. */
function makeBrowser() {
  const browser = {
    localStore: {},
    sessionStore: {},
    now: Date.now(),
    windowFocused: true,
    tabs: new Map(),
    activeTabId: null,
    sentMessages: [],
    removedTabs: []
  };

  browser.addTab = (id, url, windowId = 1) => {
    browser.tabs.set(id, { id, url, windowId, active: false });
  };
  browser.activate = (id) => {
    for (const tab of browser.tabs.values()) tab.active = tab.id === id;
    browser.activeTabId = id;
  };

  browser.makeChrome = (listeners) => {
    const on = (name) => ({
      addListener(fn) { listeners[name] = fn; }
    });
    return {
      storage: {
        local: makeStorageArea(browser.localStore),
        session: makeStorageArea(browser.sessionStore)
      },
      alarms: {
        async create() {},
        onAlarm: on('alarm')
      },
      tabs: {
        async query(query) {
          return [...browser.tabs.values()].filter((tab) => {
            if (query.active && !tab.active) return false;
            if (query.windowId != null && tab.windowId !== query.windowId) return false;
            return true;
          });
        },
        async get(id) {
          const tab = browser.tabs.get(id);
          if (!tab) throw new Error('No tab with id ' + id);
          return tab;
        },
        async sendMessage(id, message) {
          browser.sentMessages.push({ id, message });
        },
        async remove(id) {
          browser.removedTabs.push(id);
          browser.tabs.delete(id);
        },
        onActivated: on('tabActivated'),
        onUpdated: on('tabUpdated'),
        onRemoved: on('tabRemoved')
      },
      windows: {
        WINDOW_ID_NONE: -1,
        async getLastFocused() {
          return { id: 1, focused: browser.windowFocused };
        },
        onFocusChanged: on('focusChanged')
      },
      runtime: {
        onInstalled: on('installed'),
        onStartup: on('startup'),
        onMessage: on('message')
      }
    };
  };

  /** Start a fresh worker (new VM context) against the shared browser. */
  browser.startWorker = () => {
    const listeners = {};
    const fakeNow = () => browser.now;
    class FakeDate extends Date {
      constructor(...args) {
        super(...(args.length ? args : [fakeNow()]));
      }
      static now() { return fakeNow(); }
    }
    const context = {
      chrome: browser.makeChrome(listeners),
      console,
      Date: FakeDate,
      URL,
      setTimeout,
      clearTimeout
    };
    context.self = context;
    context.globalThis = context;
    vm.createContext(context);
    vm.runInContext(TIME_SRC, context, { filename: 'lib/time.js' });
    vm.runInContext(BACKGROUND_SRC, context, { filename: 'background.js' });
    return listeners;
  };

  browser.totals = () => (browser.localStore.usage || {}).totals || {};
  browser.tick = async (listeners) => {
    await listeners.alarm({ name: 'gentle-focus-tick' });
  };

  return browser;
}

test('time accumulates across service-worker restarts', async () => {
  const browser = makeBrowser();
  browser.addTab(1, 'https://www.youtube.com/watch?v=abc');
  browser.activate(1);

  // Worker A: install, then start timing the YouTube tab.
  let worker = browser.startWorker();
  await worker.installed();
  await worker.tabActivated({ tabId: 1 });
  assert.equal(browser.sessionStore.currentSegment.domain, 'youtube.com',
    'segment is persisted to session storage when timing starts');

  // 90 seconds of browsing, then Chrome kills the idle worker.
  browser.now += 90_000;

  // Worker B: brand-new memory, same storage. Its first tick must credit
  // the 90 seconds the dead worker never flushed.
  worker = browser.startWorker();
  await browser.tick(worker);
  assert.equal(browser.totals()['youtube.com'], 90);

  // Steady browsing across another restart keeps accumulating.
  browser.now += 60_000;
  worker = browser.startWorker();
  await browser.tick(worker);
  assert.equal(browser.totals()['youtube.com'], 150);
});

test('timing stops while Chrome is unfocused and resumes on focus', async () => {
  const browser = makeBrowser();
  browser.addTab(1, 'https://www.youtube.com/');
  browser.activate(1);

  const worker = browser.startWorker();
  await worker.installed();
  await worker.tabActivated({ tabId: 1 });

  browser.now += 60_000;
  browser.windowFocused = false;
  await worker.focusChanged(-1); // WINDOW_ID_NONE
  assert.equal(browser.totals()['youtube.com'], 60);
  assert.equal(browser.sessionStore.currentSegment, undefined,
    'segment is cleared when the window loses focus');

  // Two minutes away from Chrome: ticks must not restart timing.
  browser.now += 120_000;
  await browser.tick(worker);
  assert.equal(browser.totals()['youtube.com'], 60);

  browser.windowFocused = true;
  await worker.focusChanged(1);
  browser.now += 30_000;
  await browser.tick(worker);
  assert.equal(browser.totals()['youtube.com'], 90);
});

test('subdomains aggregate into one registrable-domain total', async () => {
  const browser = makeBrowser();
  browser.addTab(1, 'https://m.youtube.com/');
  browser.addTab(2, 'https://music.youtube.com/');
  browser.activate(1);

  const worker = browser.startWorker();
  await worker.installed();
  await worker.tabActivated({ tabId: 1 });
  browser.now += 40_000;

  browser.activate(2);
  await worker.tabActivated({ tabId: 2 });
  browser.now += 20_000;
  await browser.tick(worker);

  assert.deepEqual(browser.totals(), { 'youtube.com': 60 });
});

test('a segment whose tab vanished during downtime is discarded, not credited', async () => {
  const browser = makeBrowser();
  browser.addTab(1, 'https://www.youtube.com/');
  browser.activate(1);

  let worker = browser.startWorker();
  await worker.installed();
  await worker.tabActivated({ tabId: 1 });
  browser.now += 600_000; // 10 minutes pass with the worker dead
  browser.tabs.delete(1); // tab closed meanwhile

  worker = browser.startWorker();
  await browser.tick(worker);
  assert.equal(browser.totals()['youtube.com'] || 0, 0);
});

test('concurrent ticks and snoozes cannot clobber each other', async () => {
  const browser = makeBrowser();
  browser.addTab(1, 'https://www.youtube.com/');
  browser.activate(1);

  const worker = browser.startWorker();
  await worker.installed();
  await worker.tabActivated({ tabId: 1 });
  browser.now += 120_000;

  const snooze = new Promise((resolve) => {
    worker.message(
      { type: 'snooze', domain: 'm.youtube.com', minutes: 10 },
      { tab: { id: 1 } },
      resolve
    );
  });
  await Promise.all([browser.tick(worker), browser.tick(worker), snooze]);

  assert.equal(browser.totals()['youtube.com'], 120,
    'elapsed time is credited exactly once');
  assert.ok(browser.localStore.usage.snoozes['youtube.com'] > browser.now,
    'snooze is stored under the registrable domain');
});

test('nudge fires at the threshold using the restored segment', async () => {
  const browser = makeBrowser();
  browser.addTab(1, 'https://www.youtube.com/');
  browser.activate(1);
  browser.localStore.settings = {
    thresholdMinutes: 2,
    watchlist: ['youtube.com'],
    paused: false
  };

  let worker = browser.startWorker();
  await worker.installed();
  await worker.tabActivated({ tabId: 1 });
  browser.now += 130_000; // past the 2-minute threshold, worker dead

  worker = browser.startWorker();
  await browser.tick(worker);
  const nudge = browser.sentMessages.find((m) => m.message.type === 'gentle-nudge');
  assert.ok(nudge, 'a nudge was sent after the restart');
  assert.equal(nudge.message.domain, 'youtube.com');
  assert.equal(nudge.message.minutes, 2);
});
