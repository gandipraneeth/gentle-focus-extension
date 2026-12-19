/**
 * Gentle Focus — pure time/domain helpers.
 * Works in three places without changes:
 *  - Chrome service worker / content script / popup (attaches `GentleTime` to globalThis)
 *  - Node tests (CommonJS export)
 * No chrome.* APIs are used here, so every function is unit-testable.
 */
(function (global) {
  'use strict';

  var DEFAULT_WATCHLIST = [
    'youtube.com',
    'instagram.com',
    'x.com',
    'reddit.com',
    'tiktok.com'
  ];

  var DEFAULT_SETTINGS = {
    thresholdMinutes: 20,
    watchlist: DEFAULT_WATCHLIST.slice(),
    paused: false
  };

  /** Extract a clean hostname from a URL. Returns null for non-web pages. */
  function getDomain(url) {
    if (!url || typeof url !== 'string') return null;
    var parsed;
    try {
      parsed = new URL(url);
    } catch (e) {
      return null;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    var host = parsed.hostname.toLowerCase();
    if (host.indexOf('www.') === 0) host = host.slice(4);
    return host || null;
  }

  // Common two-level public suffixes, so "news.example.co.uk" aggregates to
  // "example.co.uk" rather than "co.uk". Not a full public-suffix list, but
  // it covers the suffixes users are most likely to browse.
  var TWO_LEVEL_SUFFIXES = [
    'ac.uk', 'co.uk', 'gov.uk', 'org.uk',
    'com.au', 'net.au', 'org.au',
    'co.nz', 'org.nz', 'net.nz',
    'com.br', 'com.cn', 'com.tw', 'com.hk', 'com.sg', 'com.my', 'com.ph',
    'com.vn', 'com.mx', 'com.ar', 'com.co', 'com.pe', 'com.tr', 'com.ua',
    'com.pl', 'com.eg', 'com.ng', 'com.pk', 'com.bd', 'com.lk', 'com.np',
    'co.jp', 'co.kr', 'co.in', 'co.za', 'co.id', 'co.th', 'co.il'
  ];

  /**
   * Registrable domain for a hostname: subdomains aggregate to their site,
   * so "m.youtube.com" and "music.youtube.com" both count as "youtube.com".
   * IP addresses and single-label hosts (localhost) pass through unchanged.
   */
  function registrableDomain(host) {
    if (!host || typeof host !== 'string') return null;
    var clean = host.toLowerCase();
    if (clean.indexOf('www.') === 0) clean = clean.slice(4);
    if (!clean) return null;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) return clean; // IPv4
    if (clean.indexOf(':') !== -1) return clean; // IPv6 literal
    var labels = clean.split('.').filter(function (label) { return label.length > 0; });
    if (labels.length <= 2) return labels.join('.') || null;
    var lastTwo = labels.slice(-2).join('.');
    if (TWO_LEVEL_SUFFIXES.indexOf(lastTwo) !== -1) {
      return labels.slice(-3).join('.');
    }
    return lastTwo;
  }

  /** Normalize user-typed input like "https://www.Example.com/path" -> "example.com". */
  function normalizeDomainInput(input) {
    if (!input || typeof input !== 'string') return null;
    var text = input.trim().toLowerCase();
    if (!text) return null;
    if (text.indexOf('://') === -1) text = 'https://' + text;
    return registrableDomain(getDomain(text));
  }

  /** True when `domain` equals a watchlist entry or is a subdomain of one. */
  function isWatchlisted(domain, watchlist) {
    if (!domain || !Array.isArray(watchlist)) return false;
    return watchlist.some(function (entry) {
      var clean = normalizeDomainInput(entry);
      if (!clean) return false;
      return domain === clean || domain.slice(-(clean.length + 1)) === '.' + clean;
    });
  }

  /** Local calendar day key, e.g. "2026-12-18". */
  function todayKey(date) {
    var d = date instanceof Date ? date : new Date();
    var month = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + month + '-' + day;
  }

  /** Daily totals should reset when the stored day is not today. */
  function shouldReset(storedDateKey, now) {
    return storedDateKey !== todayKey(now);
  }

  /** Human-friendly duration: 45 -> "45s", 600 -> "10m", 3900 -> "1h 5m". */
  function formatDuration(totalSeconds) {
    var seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    if (seconds < 60) return seconds + 's';
    var minutes = Math.floor(seconds / 60);
    if (minutes < 60) return minutes + 'm';
    var hours = Math.floor(minutes / 60);
    var rest = minutes % 60;
    return rest ? hours + 'h ' + rest + 'm' : hours + 'h';
  }

  /** Has this domain's time today reached the nudge threshold? */
  function hasReachedThreshold(secondsToday, thresholdMinutes) {
    var threshold = Math.max(1, Number(thresholdMinutes) || 0) * 60;
    return (Number(secondsToday) || 0) >= threshold;
  }

  /** Return a NEW totals object with `seconds` added for `domain` (pure). */
  function addSeconds(totals, domain, seconds) {
    var next = {};
    var source = totals && typeof totals === 'object' ? totals : {};
    Object.keys(source).forEach(function (key) { next[key] = source[key]; });
    if (!domain) return next;
    var add = Math.max(0, Math.floor(Number(seconds) || 0));
    next[domain] = (Number(next[domain]) || 0) + add;
    return next;
  }

  /**
   * Fold a totals object so subdomain keys merge into their registrable
   * domain (also migrates totals stored before aggregation existed).
   * Returns a NEW object; non-numeric values count as 0.
   */
  function aggregateTotals(totals) {
    var next = {};
    var source = totals && typeof totals === 'object' ? totals : {};
    Object.keys(source).forEach(function (key) {
      var domain = registrableDomain(key);
      if (!domain) return;
      next[domain] = (Number(next[domain]) || 0) + (Number(source[key]) || 0);
    });
    return next;
  }

  /** Sorted [{domain, seconds}] list, most time first. */
  function topSites(totals, limit) {
    var source = totals && typeof totals === 'object' ? totals : {};
    var rows = Object.keys(source).map(function (domain) {
      return { domain: domain, seconds: Number(source[domain]) || 0 };
    });
    rows.sort(function (a, b) { return b.seconds - a.seconds; });
    return typeof limit === 'number' ? rows.slice(0, limit) : rows;
  }

  /** Total seconds spent today across watchlisted domains only. */
  function watchlistSeconds(totals, watchlist) {
    return topSites(totals).reduce(function (sum, row) {
      return isWatchlisted(row.domain, watchlist) ? sum + row.seconds : sum;
    }, 0);
  }

  /** Is a domain currently inside its "keep going" snooze window? */
  function isSnoozed(snoozes, domain, nowMs) {
    if (!snoozes || !domain) return false;
    var until = Number(snoozes[domain]) || 0;
    return until > (typeof nowMs === 'number' ? nowMs : Date.now());
  }

  var api = {
    DEFAULT_WATCHLIST: DEFAULT_WATCHLIST,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    getDomain: getDomain,
    registrableDomain: registrableDomain,
    normalizeDomainInput: normalizeDomainInput,
    isWatchlisted: isWatchlisted,
    todayKey: todayKey,
    shouldReset: shouldReset,
    formatDuration: formatDuration,
    hasReachedThreshold: hasReachedThreshold,
    addSeconds: addSeconds,
    aggregateTotals: aggregateTotals,
    topSites: topSites,
    watchlistSeconds: watchlistSeconds,
    isSnoozed: isSnoozed
  };

  global.GentleTime = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
