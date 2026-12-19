'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../lib/time.js');

test('getDomain extracts a clean hostname', () => {
  assert.equal(T.getDomain('https://www.youtube.com/watch?v=abc'), 'youtube.com');
  assert.equal(T.getDomain('http://old.reddit.com/r/all'), 'old.reddit.com');
  assert.equal(T.getDomain('https://EXAMPLE.com:8080/path'), 'example.com');
});

test('getDomain returns null for non-web or invalid URLs', () => {
  assert.equal(T.getDomain('chrome://extensions'), null);
  assert.equal(T.getDomain('about:blank'), null);
  assert.equal(T.getDomain('not a url'), null);
  assert.equal(T.getDomain(''), null);
  assert.equal(T.getDomain(null), null);
});

test('normalizeDomainInput cleans user typing', () => {
  assert.equal(T.normalizeDomainInput('  YouTube.com '), 'youtube.com');
  assert.equal(T.normalizeDomainInput('https://www.instagram.com/reels/'), 'instagram.com');
  assert.equal(T.normalizeDomainInput(''), null);
});

test('isWatchlisted matches domains and subdomains only', () => {
  const list = ['youtube.com', 'x.com'];
  assert.equal(T.isWatchlisted('youtube.com', list), true);
  assert.equal(T.isWatchlisted('music.youtube.com', list), true);
  assert.equal(T.isWatchlisted('notyoutube.com', list), false);
  assert.equal(T.isWatchlisted('example.com', list), false);
  assert.equal(T.isWatchlisted(null, list), false);
});

test('formatDuration is human friendly', () => {
  assert.equal(T.formatDuration(0), '0s');
  assert.equal(T.formatDuration(45), '45s');
  assert.equal(T.formatDuration(600), '10m');
  assert.equal(T.formatDuration(3600), '1h');
  assert.equal(T.formatDuration(3900), '1h 5m');
  assert.equal(T.formatDuration(-5), '0s');
});

test('todayKey and shouldReset handle daily rollover', () => {
  const date = new Date(2026, 11, 18, 23, 59); // local time
  assert.equal(T.todayKey(date), '2026-12-18');
  assert.equal(T.shouldReset('2026-12-18', date), false);
  assert.equal(T.shouldReset('2026-12-17', date), true);
  assert.equal(T.shouldReset(undefined, date), true);
});

test('hasReachedThreshold compares minutes correctly', () => {
  assert.equal(T.hasReachedThreshold(1199, 20), false);
  assert.equal(T.hasReachedThreshold(1200, 20), true);
  assert.equal(T.hasReachedThreshold(3600, 20), true);
});

test('addSeconds is pure and accumulates', () => {
  const before = { 'youtube.com': 100 };
  const after = T.addSeconds(before, 'youtube.com', 50);
  assert.equal(after['youtube.com'], 150);
  assert.equal(before['youtube.com'], 100, 'original object untouched');
  assert.equal(T.addSeconds(after, 'reddit.com', 30)['reddit.com'], 30);
  assert.deepEqual(T.addSeconds(after, null, 30), after);
});

test('topSites sorts by time and watchlistSeconds filters', () => {
  const totals = { 'youtube.com': 900, 'example.com': 1800, 'reddit.com': 300 };
  assert.deepEqual(
    T.topSites(totals, 2).map((r) => r.domain),
    ['example.com', 'youtube.com']
  );
  assert.equal(T.watchlistSeconds(totals, ['youtube.com', 'reddit.com']), 1200);
});

test('isSnoozed respects the snooze window', () => {
  const now = 1_000_000;
  assert.equal(T.isSnoozed({ 'x.com': now + 5000 }, 'x.com', now), true);
  assert.equal(T.isSnoozed({ 'x.com': now - 1 }, 'x.com', now), false);
  assert.equal(T.isSnoozed({}, 'x.com', now), false);
});

test('registrableDomain aggregates subdomains to their site', () => {
  assert.equal(T.registrableDomain('m.youtube.com'), 'youtube.com');
  assert.equal(T.registrableDomain('music.youtube.com'), 'youtube.com');
  assert.equal(T.registrableDomain('youtube.com'), 'youtube.com');
  assert.equal(T.registrableDomain('www.example.com'), 'example.com');
  assert.equal(T.registrableDomain('news.example.co.uk'), 'example.co.uk');
  assert.equal(T.registrableDomain('example.co.uk'), 'example.co.uk');
  assert.equal(T.registrableDomain('localhost'), 'localhost');
  assert.equal(T.registrableDomain('127.0.0.1'), '127.0.0.1');
  assert.equal(T.registrableDomain(''), null);
  assert.equal(T.registrableDomain(null), null);
});

test('normalizeDomainInput returns the registrable domain', () => {
  assert.equal(T.normalizeDomainInput('m.youtube.com'), 'youtube.com');
  assert.equal(T.normalizeDomainInput('https://music.youtube.com/'), 'youtube.com');
});

test('aggregateTotals folds subdomain keys and is pure', () => {
  const before = { 'm.youtube.com': 100, 'youtube.com': 50, 'old.reddit.com': 30 };
  const after = T.aggregateTotals(before);
  assert.deepEqual(after, { 'youtube.com': 150, 'reddit.com': 30 });
  assert.deepEqual(before, { 'm.youtube.com': 100, 'youtube.com': 50, 'old.reddit.com': 30 });
  assert.deepEqual(T.aggregateTotals(null), {});
  assert.deepEqual(T.aggregateTotals({ 'x.com': 'junk' }), { 'x.com': 0 });
});

test('defaults ship with a sensible watchlist', () => {
  assert.deepEqual(T.DEFAULT_SETTINGS.watchlist, [
    'youtube.com', 'instagram.com', 'x.com', 'reddit.com', 'tiktok.com'
  ]);
  assert.equal(T.DEFAULT_SETTINGS.thresholdMinutes, 20);
  assert.equal(T.DEFAULT_SETTINGS.paused, false);
});
