# Gentle Focus — Chrome Web Store listing (paste-ready)

Everything in this file is ready to copy into the Chrome Web Store Developer Dashboard.
Character counts were verified against the dashboard limits.

## Store title (12 / 45 characters)

```
Gentle Focus
```

(The store title comes from the `name` field in `manifest.json`, which is "Gentle Focus".)

## Summary (103 / 132 characters)

```
A kind website time coach for Chrome — gentle nudges instead of hard blocking. 100% local, no tracking.
```

(This matches the `description` field in `manifest.json`, which the dashboard uses as the summary.)

## Category

- **Primary category:** Workflow & Planning

## Detailed description (plain text — paste as-is)

```
Most focus tools punish you: hard blocks, guilt timers, locked tabs. Gentle Focus coaches instead.

Gentle Focus quietly notices how long you spend on sites you choose to watch. When you pass a time threshold you set, it asks one calm question: "You've been here a while — still intentional?" You always choose what happens next:

• Keep going — dismiss the nudge and snooze it for 10 minutes
• Take a breath — a short in-page breathing moment with an expanding circle
• Close tab — end the visit with one click

Nothing is ever blocked. There are no locked tabs, no guilt timers, and no shame — just a kind, honest check-in when you drift.

HOW IT WORKS

• The popup shows today's top sites by time, your total time on watchlisted sites, and how many sites you visited today.
• Your watchlist starts with YouTube, Instagram, X, Reddit, and TikTok. Add or remove any domain — nudges only appear on sites you choose.
• Set your own nudge threshold (default: 20 minutes on a watchlisted site).
• Pause tracking and nudges with one switch whenever you like.
• Totals reset automatically every day, so each morning starts fresh.

PRIVACY FIRST — 100% LOCAL

• Everything stays on your device. Gentle Focus makes zero network requests: no servers, no analytics, no ads, no accounts.
• Only per-domain time totals are stored (for example, "youtube.com: 22 minutes"), never full URLs, page titles, or page content.
• Daily time totals reset automatically each day (your settings stay until you change them), and uninstalling the extension removes everything it stored.

Gentle Focus is free and open source (MIT license). Attention is precious, and shame is a terrible teacher — this extension treats you like an adult who occasionally drifts, and offers a gentle nudge instead of a locked door.

Less noise. More intention.
```

## Single-purpose statement (for the dashboard "single purpose" field)

```
Gentle Focus has one purpose: to help users notice how much time they spend on websites they choose to watch, and to offer a gentle, dismissible in-page nudge when they pass a self-set daily time threshold on one of those sites. It tracks active-tab time per domain for today only, shows the totals in its popup, and displays the nudge overlay. It does not block sites, modify page content, or provide any other functionality.
```

## Permission justifications (paste each into its dashboard field)

### `storage`

```
Gentle Focus stores two records in chrome.storage.local on the user's device: (1) settings — the nudge threshold in minutes, the user's watchlist of domains, and the pause on/off state; and (2) today's usage — per-domain active-tab time totals in seconds and per-domain nudge snooze times, keyed by the current date so totals reset daily. It also keeps the in-progress timing segment (tab id, domain, start time) in chrome.storage.session so counting survives Manifest V3 service-worker restarts; session storage is memory-only and clears when the browser closes. The storage permission is required to persist these records. No data is synced or transmitted.
```

### `tabs`

```
Gentle Focus needs the tabs permission to read the URL of the active tab so elapsed time can be attributed to the correct domain, to react to tab activation, navigation, and tab closure events so timing starts and stops correctly, to send the nudge message to the correct tab, and to close a tab only when the user explicitly clicks "Close tab" in the nudge overlay. Only the hostname of the active tab's URL is used; full URLs are never stored or transmitted. The activeTab permission cannot replace this because time tracking and nudge checks must run continuously in the background without the user clicking the extension icon first.
```

### `alarms`

```
Gentle Focus creates a single repeating alarm ("gentle-focus-tick") with a one-minute period. Each tick saves the in-progress time segment to local storage, performs the daily reset of time totals when the date changes, and checks whether the active tab has reached the user's nudge threshold. The alarms permission is required because Manifest V3 service workers are event-driven and cannot keep a reliable timer running on their own.
```

### Host access (content script matches `http://*/*` and `https://*/*`)

```
Gentle Focus declares a content script matching http://*/* and https://*/* solely to display its gentle nudge overlay (and optional breathing-break view) inside web pages. Broad matching is necessary because the watchlist is fully user-configurable: users can add any domain, and the nudge must be able to appear on any site they choose. The nudge must also appear automatically when the user's time threshold is reached, without the user clicking the extension icon first, so an activeTab plus on-demand injection approach cannot deliver the core feature. The content script does not read, collect, or modify page content; it only renders the extension's own overlay in a Shadow DOM and reports the user's button choices ("Keep going", "Take a breath", "Close tab") back to the extension. The overlay is shown only when the background worker determines that the current domain is on the user's watchlist and today's time on it has reached the user's threshold. No host_permissions key is declared, and the content script never runs on browser-internal pages such as chrome:// URLs.
```

## Data-use disclosures (Privacy practices tab)

Gentle Focus does not collect user data. In the dashboard's data-collection checklist, leave **every** data-type checkbox unchecked (no personally identifiable information, no health, financial, authentication, personal communications, location, web history, user activity, or website content data is collected or transmitted — per-domain time totals are stored only in local extension storage on the user's device and are never transmitted to the developer or any third party).

Certifications to check in the dashboard:

- ✅ I certify that the following disclosures are true:
  - I do not sell or transfer user data to third parties, apart from the approved use cases.
  - I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
  - I do not use or transfer user data to determine creditworthiness or for lending purposes.

Limited Use compliance statement (also stated in the privacy policy):

```
Gentle Focus does not collect, transmit, or share any user data. All information the extension handles (per-domain daily time totals, nudge snooze times, and user settings) is stored only in chrome.storage.local on the user's own device, is used solely to provide the extension's single purpose described above, and is never transferred to the developer or any third party. The extension complies with the Chrome Web Store User Data Policy, including the Limited Use requirements.
```

## Privacy policy URL

- **Live:** `https://gandipraneeth.github.io/gentle-focus-extension/privacy.html`
  (GitHub Pages is enabled on the repository, deploying from `main`.)
- The policy source is `privacy.html` in the repository root (also included in the upload zip and linked from the extension popup).
- A human-readable Markdown copy is `PRIVACY.md` in the repository.

## URLs for the dashboard

- **Homepage URL:** https://github.com/gandipraneeth/gentle-focus-extension
- **Support URL:** https://github.com/gandipraneeth/gentle-focus-extension/issues
- **Privacy policy URL:** https://gandipraneeth.github.io/gentle-focus-extension/privacy.html

## Assets in this folder

| File | Size | Dashboard slot |
| :--- | :--- | :--- |
| `gentle-focus-1.1.0.zip` | — | Package upload (manifest.json at zip root; built by `scripts/package.mjs`) |
| `screenshot-1.png` | 1280×800 | Screenshot 1 — popup, today's stats view |
| `screenshot-2.png` | 1280×800 | Screenshot 2 — gentle nudge overlay on a page |
| `promo-tile-440x280.png` | 440×280 | Small promo tile |
| `marquee-1400x560.png` | 1400×560 | Marquee promo tile |
| `listing.md` | — | This file |

The store icon (128×128) is taken from the package itself (`icons/icon128.png` in the zip).
