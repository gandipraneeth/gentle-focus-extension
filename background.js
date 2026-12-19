/**
 * Gentle Focus — background service worker (Manifest V3).
 *
 * Tracks how long the active tab spends on each domain, stores daily totals
 * in chrome.storage.local, and asks the content script to show a gentle
 * nudge when a watchlisted site passes the user's threshold.
 * Everything stays on this device: no network requests are made.
 *
 * MV3 service workers are killed when idle, so the in-progress timing
 * segment is persisted in chrome.storage.session and restored when the
 * worker wakes. All state changes run through a single queue so storage
 * read-modify-write cycles can never race each other.
 */
'use strict';

// Chromium runs this file as a service worker, where importScripts loads
// the helpers. Firefox runs it as an event page (no importScripts) and
// loads lib/time.js first via background.scripts in the manifest.
if (typeof importScripts === 'function' && typeof self.GentleTime === 'undefined') {
  importScripts('lib/time.js');
}
const T = self.GentleTime;

const STORAGE_KEYS = ['settings', 'usage'];
const TICK_ALARM = 'gentle-focus-tick';
const SEGMENT_KEY = 'currentSegment';
// A segment restored after the tab moved on is flushed with this cap, so a
// long-dead worker can never credit hours to a site the user left.
const MAX_RESTORED_FLUSH_SECONDS = 300;

// chrome.storage.session survives service-worker restarts but is cleared
// when the browser closes — exactly the lifetime a timing segment needs.
// Fall back to local storage only where session storage is unavailable;
// the restore validation below keeps that fallback from overcounting.
const sessionStore = (chrome.storage && chrome.storage.session)
  ? chrome.storage.session
  : chrome.storage.local;

// The segment currently being timed: { tabId, domain, startedAt }.
let current = null;

// Single-writer queue: every handler that touches storage runs here, one
// at a time, so flush/snooze/tick cycles cannot clobber each other.
let queue = Promise.resolve();
function enqueue(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

// Segment restore runs once per worker lifetime, before any handler acts.
let readyPromise = null;
function ready() {
  if (!readyPromise) readyPromise = restoreSegment();
  return readyPromise;
}

async function loadState() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS);
  const settings = Object.assign({}, T.DEFAULT_SETTINGS, stored.settings || {});
  let usage = stored.usage;
  if (!usage || T.shouldReset(usage.date)) {
    usage = { date: T.todayKey(), totals: {}, snoozes: {} };
    await chrome.storage.local.set({ usage });
  } else {
    // Fold any pre-aggregation subdomain keys into registrable domains.
    usage.totals = T.aggregateTotals(usage.totals);
    usage.snoozes = usage.snoozes || {};
  }
  return { settings, usage };
}

async function saveUsage(usage) {
  await chrome.storage.local.set({ usage });
}

async function persistSegment() {
  if (current) {
    await sessionStore.set({ [SEGMENT_KEY]: current });
  } else {
    await sessionStore.remove(SEGMENT_KEY);
  }
}

/** Registrable domain for a tab URL, or null for non-web pages. */
function tabDomain(tab) {
  if (!tab) return null;
  return T.registrableDomain(T.getDomain(tab.url));
}

/** The active tab of the focused window, or null when Chrome is unfocused. */
async function focusedActiveTab() {
  const win = await chrome.windows.getLastFocused().catch(() => null);
  if (!win || !win.focused) return null;
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  return tab || null;
}

/** Seconds of `segment` that fall inside today (segments never span days). */
function segmentSecondsToday(segment, nowMs) {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const from = Math.max(segment.startedAt, startOfToday.getTime());
  return Math.max(0, Math.floor((nowMs - from) / 1000));
}

/**
 * Flush elapsed seconds for the current segment into daily totals.
 * `capSeconds` bounds restored segments whose tab has moved on.
 */
async function flushCurrent(capSeconds) {
  if (!current) return;
  const segment = current;
  current = null;
  await persistSegment();
  if (!segment.domain) return;

  let elapsed = segmentSecondsToday(segment, Date.now());
  if (typeof capSeconds === 'number') elapsed = Math.min(elapsed, capSeconds);
  if (elapsed <= 0) return;

  const { settings, usage } = await loadState();
  if (settings.paused) return;
  usage.totals = T.addSeconds(usage.totals, segment.domain, elapsed);
  await saveUsage(usage);
}

/**
 * Restore the persisted segment after a worker restart and reconcile it
 * with reality: keep it running only if its tab is still the active tab
 * of the focused window on the same domain; flush it (capped) if the tab
 * still exists but moved on; discard it if the tab is gone.
 */
async function restoreSegment() {
  let stored = null;
  try {
    const data = await sessionStore.get(SEGMENT_KEY);
    stored = data ? data[SEGMENT_KEY] : null;
  } catch (e) {
    stored = null;
  }
  if (!stored || typeof stored.tabId !== 'number' || !stored.domain
      || typeof stored.startedAt !== 'number') {
    current = null;
    return;
  }

  const tab = await chrome.tabs.get(stored.tabId).catch(() => null);
  if (!tab) {
    current = null;
    await persistSegment();
    return;
  }

  const active = await focusedActiveTab();
  const samePlace = active && active.id === stored.tabId
    && tabDomain(tab) === stored.domain;
  current = stored;
  if (!samePlace) {
    await flushCurrent(MAX_RESTORED_FLUSH_SECONDS);
  }
}

/** Begin timing a tab (if it is a normal web page in the focused window). */
async function startTiming(tab) {
  await flushCurrent();
  if (!tab || typeof tab.id !== 'number') return;
  const domain = tabDomain(tab);
  if (!domain) return;
  current = { tabId: tab.id, domain, startedAt: Date.now() };
  await persistSegment();
}

async function startTimingActiveTab() {
  const tab = await focusedActiveTab();
  await startTiming(tab);
}

/** Should this tab get a nudge right now? Returns a payload or null. */
async function nudgePayloadFor(tab) {
  if (!tab || typeof tab.id !== 'number') return null;
  const domain = tabDomain(tab);
  if (!domain) return null;

  const { settings, usage } = await loadState();
  if (settings.paused) return null;
  if (!T.isWatchlisted(domain, settings.watchlist)) return null;
  if (T.isSnoozed(usage.snoozes, domain)) return null;

  // Include the in-progress segment so the check is accurate mid-visit.
  let seconds = Number(usage.totals[domain]) || 0;
  if (current && current.tabId === tab.id && current.domain === domain) {
    seconds += segmentSecondsToday(current, Date.now());
  }
  if (!T.hasReachedThreshold(seconds, settings.thresholdMinutes)) return null;

  return {
    type: 'gentle-nudge',
    domain,
    minutes: Math.floor(seconds / 60),
    thresholdMinutes: settings.thresholdMinutes
  };
}

async function maybeNudge(tab) {
  const payload = await nudgePayloadFor(tab);
  if (!payload) return;
  try {
    await chrome.tabs.sendMessage(tab.id, payload);
  } catch (e) {
    // Content script not ready on this page yet; the next tick will retry.
  }
}

/**
 * Periodic tick: save progress, roll the day over, and check for nudges.
 * When no Chrome window is focused, timing stops instead of restarting
 * on the last-focused window's tab.
 */
async function tick() {
  const tab = await focusedActiveTab();
  if (!tab) {
    await flushCurrent();
    return;
  }
  await flushCurrent();
  const domain = tabDomain(tab);
  if (domain) {
    current = { tabId: tab.id, domain, startedAt: Date.now() };
    await persistSegment();
  }
  await maybeNudge(tab);
}

chrome.runtime.onInstalled.addListener(() => enqueue(async () => {
  await ready();
  const { settings } = await loadState();
  await chrome.storage.local.set({ settings });
  await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 1 });
  await startTimingActiveTab();
}));

chrome.runtime.onStartup.addListener(() => enqueue(async () => {
  await ready();
  await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 1 });
  await startTimingActiveTab();
}));

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== TICK_ALARM) return;
  return enqueue(async () => {
    await ready();
    await tick();
  });
});

chrome.tabs.onActivated.addListener(({ tabId }) => enqueue(async () => {
  await ready();
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  await startTiming(tab);
  await maybeNudge(tab);
}));

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete' && !changeInfo.url) return;
  return enqueue(async () => {
    await ready();
    if (tab && tab.active) {
      await startTiming(tab);
      await maybeNudge(tab);
    }
  });
});

chrome.windows.onFocusChanged.addListener((windowId) => enqueue(async () => {
  await ready();
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    await flushCurrent();
    return;
  }
  await startTimingActiveTab();
}));

chrome.tabs.onRemoved.addListener((tabId) => enqueue(async () => {
  await ready();
  if (current && current.tabId === tabId) await flushCurrent();
}));

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  enqueue(async () => {
    await ready();
    if (!message || typeof message.type !== 'string') return;

    if (message.type === 'get-status') {
      const payload = await nudgePayloadFor(sender.tab);
      sendResponse({ nudge: payload });
      return;
    }

    if (message.type === 'snooze') {
      const { usage } = await loadState();
      const minutes = Math.max(1, Number(message.minutes) || 10);
      const domain = T.registrableDomain(message.domain);
      if (domain) {
        usage.snoozes[domain] = Date.now() + minutes * 60 * 1000;
        await saveUsage(usage);
      }
      sendResponse({ ok: true });
      return;
    }

    if (message.type === 'close-tab') {
      if (sender.tab && typeof sender.tab.id === 'number') {
        await chrome.tabs.remove(sender.tab.id);
      }
      sendResponse({ ok: true });
    }
  });
  return true; // keep the message channel open for the async response
});
