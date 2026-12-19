/**
 * Gentle Focus — popup UI.
 * Reads today's totals + settings from chrome.storage.local and lets the
 * user tune the nudge threshold, edit the watchlist, and pause everything.
 */
'use strict';

const T = window.GentleTime;

const els = {
  paused: document.getElementById('paused'),
  watchlistTotal: document.getElementById('watchlist-total'),
  siteCount: document.getElementById('site-count'),
  topSites: document.getElementById('top-sites'),
  emptyState: document.getElementById('empty-state'),
  threshold: document.getElementById('threshold'),
  saveThreshold: document.getElementById('save-threshold'),
  watchlist: document.getElementById('watchlist'),
  newDomain: document.getElementById('new-domain'),
  addDomain: document.getElementById('add-domain')
};

let settings = Object.assign({}, T.DEFAULT_SETTINGS);
let usage = { date: T.todayKey(), totals: {}, snoozes: {} };

async function load() {
  const stored = await chrome.storage.local.get(['settings', 'usage']);
  settings = Object.assign({}, T.DEFAULT_SETTINGS, stored.settings || {});
  usage = stored.usage || usage;
  if (T.shouldReset(usage.date)) {
    usage = { date: T.todayKey(), totals: {}, snoozes: {} };
  }
  render();
}

async function saveSettings() {
  await chrome.storage.local.set({ settings });
  render();
}

function render() {
  els.paused.checked = Boolean(settings.paused);
  els.threshold.value = settings.thresholdMinutes;

  const rows = T.topSites(usage.totals, 6);
  els.watchlistTotal.textContent = T.formatDuration(T.watchlistSeconds(usage.totals, settings.watchlist));
  els.siteCount.textContent = String(Object.keys(usage.totals).length);

  els.topSites.innerHTML = '';
  els.emptyState.style.display = rows.length ? 'none' : 'block';
  rows.forEach((row) => {
    const li = document.createElement('li');
    const domain = document.createElement('span');
    domain.className = 'domain';
    domain.textContent = row.domain;
    li.appendChild(domain);
    if (T.isWatchlisted(row.domain, settings.watchlist)) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = 'watchlist';
      li.appendChild(badge);
    }
    const time = document.createElement('span');
    time.className = 'time';
    time.textContent = T.formatDuration(row.seconds);
    li.appendChild(time);
    els.topSites.appendChild(li);
  });

  els.watchlist.innerHTML = '';
  settings.watchlist.forEach((domain) => {
    const li = document.createElement('li');
    const label = document.createElement('span');
    label.className = 'domain';
    label.textContent = domain;
    const remove = document.createElement('button');
    remove.className = 'remove';
    remove.textContent = 'Remove';
    remove.addEventListener('click', async () => {
      settings.watchlist = settings.watchlist.filter((d) => d !== domain);
      await saveSettings();
    });
    li.appendChild(label);
    li.appendChild(remove);
    els.watchlist.appendChild(li);
  });
}

els.paused.addEventListener('change', async () => {
  settings.paused = els.paused.checked;
  await saveSettings();
});

els.saveThreshold.addEventListener('click', async () => {
  const value = Math.min(240, Math.max(1, Math.floor(Number(els.threshold.value) || 20)));
  settings.thresholdMinutes = value;
  await saveSettings();
});

async function addDomain() {
  const domain = T.normalizeDomainInput(els.newDomain.value);
  if (!domain) return;
  if (!settings.watchlist.includes(domain)) {
    settings.watchlist = settings.watchlist.concat(domain);
    await saveSettings();
  }
  els.newDomain.value = '';
}

els.addDomain.addEventListener('click', addDomain);
els.newDomain.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') addDomain();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.usage || changes.settings)) load();
});

load();
