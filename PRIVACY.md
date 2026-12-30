# Gentle Focus — Privacy Policy

**Effective date:** December 19, 2026

Gentle Focus is a Chrome extension that helps you notice how much time you spend on websites you choose to watch, and offers a gentle, dismissible nudge when you pass a time threshold you set. This policy explains exactly what data the extension handles.

## The short version

- **No data leaves your device.** Gentle Focus makes no network requests of any kind.
- **No accounts, no analytics, no ads, no tracking.** There is no server, no sign-up, and no third-party code.
- **Only domain names and second counts are stored** — never full URLs, page titles, or page content.
- **Your daily time totals are deleted automatically every day.** Your settings (threshold, watchlist, pause state) stay until you change them, and uninstalling the extension removes all of its stored data.

## What data is stored, and where

Gentle Focus stores data only in Chrome's extension storage on your own computer. It keeps two lasting records in `chrome.storage.local`, plus one temporary record in `chrome.storage.session` that exists only while the browser is open:

1. **Your settings** (`settings`)
   - `thresholdMinutes` — the number of minutes after which a nudge appears (default: 20)
   - `watchlist` — the list of domains you chose to watch (default: youtube.com, instagram.com, x.com, reddit.com, tiktok.com)
   - `paused` — whether tracking and nudges are paused

2. **Today's usage** (`usage`)
   - `date` — today's date (for example, `2026-12-18`), used to reset totals each day
   - `totals` — total seconds spent today on the active tab, keyed by domain name only (for example, `youtube.com: 1320`). Only the hostname is stored; the extension discards the rest of the URL (paths, query strings, and fragments are never saved).
   - `snoozes` — for each domain you chose "keep going" on, the time until which nudges for that domain stay snoozed

3. **The current timing segment** (`currentSegment`, in `chrome.storage.session`)
   - The tab number, domain name, and start time of the visit being timed right now, so counting stays correct when Chrome restarts the extension's background worker. Session storage lives only in memory and is cleared automatically when the browser closes.

That is all. The extension does **not** store or read page content, page titles, form input, passwords, cookies, or your full browsing history. Time is counted only while a tab is the active tab in the focused window.

## What is never collected or shared

- No personal information is collected.
- No data is transmitted anywhere: the extension contains no code that makes network requests (no `fetch`, no `XMLHttpRequest`, no WebSockets, no remote scripts, no analytics or advertising libraries).
- No data is sold, shared, or disclosed to anyone, because no data ever leaves your device.
- No accounts exist, so there is nothing to sign in to and no profile to build.

## How long data is kept, and how to delete it

- **Automatic daily reset:** the `usage` record (per-domain totals and snoozes) is replaced with an empty record the first time the extension runs on a new day, so time totals never accumulate beyond a single day. Your `settings` (threshold, watchlist, pause state) are kept until you change them or remove the extension.
- **Delete everything:** remove the extension in Chrome (`chrome://extensions` → Gentle Focus → **Remove**). Chrome deletes the extension's local storage when it is uninstalled, which removes both records above.
- **Pause anytime:** the Pause switch in the popup stops both time tracking and nudges until you turn it back on.

## Permissions and why they are needed

- `storage` — to save the records described above in `chrome.storage.local` and `chrome.storage.session` on your device.
- `tabs` — to read the active tab's URL so time can be attributed to the correct domain, to detect tab switches, and to close a tab only when you click "Close tab" in a nudge.
- `alarms` — a once-a-minute timer that saves progress, performs the daily reset, and checks whether a nudge is due.
- Content script on `http://*/*` and `https://*/*` — to display the nudge overlay on web pages when your threshold is reached on a watchlisted site. The content script does not read page content; it only shows the overlay and reports your button choices ("Keep going", "Take a breath", "Close tab") to the extension.

## Changes to this policy

If a future version of Gentle Focus changes what data it stores or how it handles data, this policy will be updated before that version is released, and the effective date above will change. The current version of this policy is always available in the extension's repository.

## Contact

Questions about this policy or about Gentle Focus can be raised as an issue in the project's GitHub repository:

https://github.com/gandipraneeth/gentle-focus-extension/issues

## Disclaimer

Gentle Focus is a general-purpose time-awareness tool, not a medical or mental-health product. See the [Disclaimer](./DISCLAIMER.md), also live at https://gandipraneeth.github.io/gentle-focus-extension/disclaimer.html
