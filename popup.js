/**
 * Gentle Focus — popup UI.
 * Reads today's totals + settings from chrome.storage.local and lets the
 * user tune the nudge threshold, edit the watchlist, and pause everything.
 * Totals include the in-progress timing segment (kept in session storage
 * by the background worker) so the numbers are live, not a minute stale.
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
  addDomain: document.getElementById('add-domain'),
  domainError: document.getElementById('domain-error')
};

let settings = Object.assign({}, T.DEFAULT_SETTINGS);
let usage = { date: T.todayKey(), totals: {}, snoozes: {} };
let liveSegment = null;
// True once the user edits the threshold field; render() must not
// overwrite their typing when the background tick saves new totals.
let thresholdDirty = false;

async function load() {
  const stored = await chrome.storage.local.get(['settings', 'usage']);
  settings = Object.assign({}, T.DEFAULT_SETTINGS, stored.settings || {});
  usage = stored.usage || usage;
  if (T.shouldReset(usage.date)) {
    usage = { date: T.todayKey(), totals: {}, snoozes: {} };
  }
  liveSegment = null;
  if (chrome.storage.session) {
    const session = await chrome.storage.session.get('currentSegment').catch(() => null);
    if (session && session.currentSegment) liveSegment = session.currentSegment;
  }
  render();
}

/** Stored totals plus the in-progress segment's seconds so far today. */
function liveTotals() {
  const totals = T.aggregateTotals(usage.totals);
  if (liveSegment && liveSegment.domain && !settings.paused) {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const from = Math.max(Number(liveSegment.startedAt) || 0, startOfToday.getTime());
    const seconds = Math.floor((Date.now() - from) / 1000);
    if (seconds > 0) {
      return T.addSeconds(totals, T.registrableDomain(liveSegment.domain), seconds);
    }
  }
  return totals;
}

async function saveSettings() {
  await chrome.storage.local.set({ settings });
  render();
}

function showDomainError(message) {
  els.domainError.textContent = message || '';
  els.domainError.hidden = !message;
}

function render() {
  els.paused.checked = Boolean(settings.paused);
  // Never clobber the threshold field while the user is editing it.
  if (!thresholdDirty && document.activeElement !== els.threshold) {
    els.threshold.value = settings.thresholdMinutes;
  }

  const totals = liveTotals();
  const rows = T.topSites(totals, 6);
  els.watchlistTotal.textContent = T.formatDuration(T.watchlistSeconds(totals, settings.watchlist));
  els.siteCount.textContent = String(Object.keys(totals).length);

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
    remove.setAttribute('aria-label', 'Remove ' + domain + ' from watchlist');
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

els.threshold.addEventListener('input', () => {
  thresholdDirty = true;
});

els.threshold.addEventListener('blur', () => {
  if (!thresholdDirty) els.threshold.value = settings.thresholdMinutes;
});

els.saveThreshold.addEventListener('click', async () => {
  const value = Math.min(240, Math.max(1, Math.floor(Number(els.threshold.value) || 20)));
  settings.thresholdMinutes = value;
  thresholdDirty = false;
  await saveSettings();
});

async function addDomain() {
  const domain = T.normalizeDomainInput(els.newDomain.value);
  if (!domain) {
    showDomainError('Enter a valid domain, like example.com.');
    els.newDomain.focus();
    return;
  }
  if (settings.watchlist.includes(domain)) {
    showDomainError(domain + ' is already on your watchlist.');
    return;
  }
  settings.watchlist = settings.watchlist.concat(domain);
  try {
    await saveSettings();
  } catch (e) {
    settings.watchlist = settings.watchlist.filter((d) => d !== domain);
    showDomainError('Could not save that domain. Please try again.');
    return;
  }
  showDomainError('');
  els.newDomain.value = '';
}

els.addDomain.addEventListener('click', addDomain);
els.newDomain.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') addDomain();
});
els.newDomain.addEventListener('input', () => showDomainError(''));

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.usage || changes.settings)) load();
  if (area === 'session' && changes.currentSegment) load();
});

// Keep the in-progress segment's seconds ticking while the popup is open.
setInterval(load, 5000);

load();
