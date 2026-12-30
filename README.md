<div align="center">

<img src="./assets/banner.svg" alt="Gentle Focus — a kind website time coach for Chrome" width="100%" />

# 🧭 Gentle Focus

**A kind website time coach for Chrome — gentle nudges instead of hard blocking.**

![Manifest V3](https://img.shields.io/badge/Chrome-Manifest_V3-4285F4?style=flat&logo=googlechrome&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-vanilla-F7DF1E?style=flat&logo=javascript&logoColor=black)
![Privacy](https://img.shields.io/badge/Privacy-100%25_local-0D9488?style=flat)
![License](https://img.shields.io/badge/License-MIT-6366F1?style=flat)
![Tests](https://img.shields.io/badge/Tests-node%3Atest-339933?style=flat&logo=node.js&logoColor=white)

</div>

![Gentle Focus preview — popup and gentle nudge](./assets/preview.png)

---

Most focus tools punish you: hard blocks, guilt timers, locked tabs. **Gentle Focus coaches instead.** It quietly notices how long you've been on sites *you* chose to watch, and after your threshold it asks one calm question:

> **You've been here a while — still intentional?**

You always choose: **Keep going** (snooze 10 minutes), **Take a breath** (a short in-page breathing moment), or **Close tab**. Nothing is ever blocked, and nothing about your browsing leaves your device.

## ✨ Features

- 🧭 **Gentle nudges, never blocks** — a calm, dismissible overlay after your chosen minutes on a watchlisted site
- 🌬️ **Built-in breathing break** — follow an expanding circle for a few slow breaths, right in the page
- 📊 **Today at a glance** — top sites by time, total watchlist time, and site count in the popup
- ✏️ **Your watchlist, your rules** — defaults to YouTube, Instagram, X, Reddit, and TikTok; add or remove any domain
- ⏸️ **One-tap pause** — pause tracking and nudges whenever you like
- 🌙 **Fresh start daily** — totals reset automatically at midnight, local time
- 🔒 **100% local** — no accounts, no analytics, no network requests of any kind

## 🚀 Install

**Live on the Chrome Web Store:** [Get Gentle Focus](https://chromewebstore.google.com/detail/gentle-focus/nacnganalmebnpgkgkhlabomnmgclefg) — click **Add to Chrome**, pin it to your toolbar, then click it to set your threshold and watchlist.

That's it. Browse a watchlisted site past your threshold and you'll meet your first gentle nudge.

### Run from source (developer mode)

1. Clone or download this repository
2. Open `chrome://extensions` in Chrome
3. Turn on **Developer mode** (top-right)
4. Click **Load unpacked** and select this folder
5. Pin **Gentle Focus** to your toolbar and click it to set your threshold and watchlist

## 🌐 Browser support

Gentle Focus is a Manifest V3 extension and runs in:

- **Chromium family** — Chrome, Edge, Brave, Opera (and other Chromium browsers): install from the [Chrome Web Store](https://chromewebstore.google.com/detail/gentle-focus/nacnganalmebnpgkgkhlabomnmgclefg), or load unpacked from source as above.
- **Firefox 121+** (desktop and Android): the manifest declares a Firefox add-on ID and a dual background setup (`service_worker` for Chromium, `scripts` event page for Firefox), so the same folder loads in Firefox. For a quick try, open `about:debugging` → *This Firefox* → *Load Temporary Add-on* and pick `manifest.json` (temporary installs are removed when Firefox closes). For a permanent install, the add-on must be signed through Mozilla's add-on distribution (AMO). Firefox may also ask you to grant site access for the nudge overlay under `about:addons` → Gentle Focus → *Permissions*.
- **Safari** is not supported directly: Safari extensions must be converted and packaged with Xcode (Apple's `safari-web-extension-converter`), which is a separate build step this project does not ship.

The popup and the in-page nudge are built for small screens and high zoom: layouts wrap instead of clipping, and buttons keep comfortable touch targets.

## 🔐 Permissions, explained

Gentle Focus asks for the minimum that makes the feature work:

| Permission | Why it's needed |
| :--- | :--- |
| `storage` | Save your settings and today's per-site totals in `chrome.storage.local` (on-device only) |
| `tabs` | Read the active tab's URL so time can be attributed to the right domain, and close a tab when *you* click "Close tab" |
| `alarms` | A once-a-minute tick to save progress, roll the day over, and check whether a nudge is due |
| Content script on `http://*/*` + `https://*/*` | Show the nudge overlay on web pages. This is declared as a manifest content script (no broad `host_permissions` key and no `<all_urls>`), so it never runs on browser-internal pages like `chrome://`. An `activeTab` + on-demand injection approach can't work here because a nudge must appear automatically, without you clicking the extension first. |

## 🛡️ Privacy

- All data lives in `chrome.storage.local` on your own computer
- The extension makes **zero network requests** — no servers, no analytics, no CDNs, no fonts
- Only per-domain *totals* are stored (e.g. `youtube.com: 1320s`), never full URLs, page titles, or page content
- Totals reset every day; uninstalling removes everything

Full details: see the [Privacy Policy](./PRIVACY.md) — also live at [gandipraneeth.github.io/gentle-focus-extension/privacy.html](https://gandipraneeth.github.io/gentle-focus-extension/privacy.html) and bundled in the extension as `privacy.html`, linked from the popup footer.

## ⚠️ Disclaimer

Gentle Focus is a simple, general-purpose time-awareness tool. It is not a medical, mental-health, therapy, or treatment product, and it does not diagnose, treat, or prevent any condition. It makes no promise that your focus, productivity, habits, or wellbeing will improve — the nudges are only a reminder, and every choice (keep going, take a breath, or close the tab) stays yours.

Time totals are a helpful guide, not an exact record: they count only the active tab in the focused window and can differ from other timers. Do not rely on Gentle Focus for work, study, safety, or any deadline where an exact time record matters. If the breathing break ever makes you feel dizzy or uncomfortable, stop and breathe normally.

Gentle Focus is provided as-is, without warranty, under the [MIT License](./LICENSE). Full text: [Disclaimer](./DISCLAIMER.md), also live at [gandipraneeth.github.io/gentle-focus-extension/disclaimer.html](https://gandipraneeth.github.io/gentle-focus-extension/disclaimer.html).

## 🗂️ Project structure

```
gentle-focus-extension/
├── manifest.json      # Manifest V3 declaration
├── background.js      # Service worker: time tracking, daily rollover, nudge decisions
├── content.js         # Shadow-DOM nudge + breathing overlay (never breaks page layout)
├── popup.html/.css/.js# Today's stats, threshold, watchlist editor, pause toggle
├── lib/time.js        # Pure, tested helpers (domains, durations, thresholds)
├── test/              # Node tests: time helpers + service-worker restart simulation
├── scripts/package.mjs# Validates, tests, and builds the store zip
├── privacy.html       # Privacy policy (bundled; linked from the popup)
├── PRIVACY.md         # Privacy policy, Markdown copy
├── disclaimer.html    # Disclaimer page
├── DISCLAIMER.md      # Disclaimer, Markdown copy
├── icons/             # Extension icons (SVG source + generated PNGs)
├── store/             # Chrome Web Store listing copy and promo assets
└── assets/banner.svg  # README banner
```

## 🧪 Development

No build step and no dependencies. Run the tests with Node:

```bash
node --test
node --check background.js && node --check content.js && node --check popup.js
node scripts/package.mjs   # validate + build store/gentle-focus-<version>.zip
```

## 💡 Philosophy

Attention is precious, and shame is a terrible teacher. Gentle Focus treats you like an adult who occasionally drifts — and offers a kind, honest check-in instead of a locked door.

*Less noise. More intention.*

## 📄 License

[MIT](./LICENSE) — free to use, learn from, and build on.

Built by [Praneeth Gandi](https://github.com/gandipraneeth).
