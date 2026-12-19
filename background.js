/**
 * Gentle Focus — background service worker (Manifest V3).
 *
 * Tracks how long the active tab spends on each domain, stores daily totals
 * in chrome.storage.local, and asks the content script to show a gentle
 * nudge when a watchlisted site passes the user's threshold.
 * Everything stays on this device: no network requests are made.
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

// The segment currently being timed: { tabId, domain, startedAt }.
let current = null;

async function loadState() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS);
  const settings = Object.assign({}, T.DEFAULT_SETTINGS, stored.settings || {});
  let usage = stored.usage;
  if (!usage || T.shouldReset(usage.date)) {
    usage = { date: T.todayKey(), totals: {}, snoozes: {} };
    await chrome.storage.local.set({ usage });
  }
  return { settings, usage };
}

async function saveUsage(usage) {
  await chrome.storage.local.set({ usage });
}

/** Flush elapsed seconds for the current segment into daily totals. */
async function flushCurrent() {
  if (!current) return;
  const elapsed = Math.floor((Date.now() - current.startedAt) / 1000);
  const segment = current;
  current = null;
  if (elapsed <= 0 || !segment.domain) return;

  const { settings, usage } = await loadState();
  if (settings.paused) return;
  usage.totals = T.addSeconds(usage.totals, segment.domain, elapsed);
  await saveUsage(usage);
}

/** Begin timing a tab (if it is a normal web page). */
async function startTiming(tab) {
  await flushCurrent();
  if (!tab || typeof tab.id !== 'number') return;
  const domain = T.getDomain(tab.url);
  if (!domain) return;
  current = { tabId: tab.id, domain, startedAt: Date.now() };
}

async function startTimingActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await startTiming(tab);
}

/** Should this tab get a nudge right now? Returns a payload or null. */
async function nudgePayloadFor(tab) {
  if (!tab || typeof tab.id !== 'number') return null;
  const domain = T.getDomain(tab.url);
  if (!domain) return null;

  const { settings, usage } = await loadState();
  if (settings.paused) return null;
  if (!T.isWatchlisted(domain, settings.watchlist)) return null;
  if (T.isSnoozed(usage.snoozes, domain)) return null;

  // Include the in-progress segment so the check is accurate mid-visit.
  let seconds = Number(usage.totals[domain]) || 0;
  if (current && current.tabId === tab.id && current.domain === domain) {
    seconds += Math.floor((Date.now() - current.startedAt) / 1000);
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

/** Periodic tick: save progress, roll the day over, and check for nudges. */
async function tick() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) {
    await flushCurrent();
    current = null;
    const domain = T.getDomain(tab.url);
    if (domain) current = { tabId: tab.id, domain, startedAt: Date.now() };
    await maybeNudge(tab);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const { settings } = await loadState();
  await chrome.storage.local.set({ settings });
  await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 1 });
  await startTimingActiveTab();
});

chrome.runtime.onStartup.addListener(async () => {
  await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 1 });
  await startTimingActiveTab();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === TICK_ALARM) tick();
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  await startTiming(tab);
  await maybeNudge(tab);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete' && !changeInfo.url) return;
  if (tab && tab.active) {
    await startTiming(tab);
    await maybeNudge(tab);
  }
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    await flushCurrent();
    return;
  }
  await startTimingActiveTab();
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  if (current && current.tabId === tabId) await flushCurrent();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (!message || typeof message.type !== 'string') return;

    if (message.type === 'get-status') {
      const payload = await nudgePayloadFor(sender.tab);
      sendResponse({ nudge: payload });
      return;
    }

    if (message.type === 'snooze') {
      const { usage } = await loadState();
      const minutes = Math.max(1, Number(message.minutes) || 10);
      if (message.domain) {
        usage.snoozes[message.domain] = Date.now() + minutes * 60 * 1000;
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
  })();
  return true; // keep the message channel open for the async response
});
