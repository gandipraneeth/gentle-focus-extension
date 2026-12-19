/**
 * Gentle Focus — content script.
 *
 * When the background worker decides a gentle nudge is due, this script
 * shows a calm, dismissible overlay inside a Shadow DOM so it can never
 * disturb the host page's layout or styles. The user always chooses:
 * keep going (snooze), take a breath, or close the tab. Nothing is blocked.
 */
'use strict';

(function () {
  if (window.__gentleFocusInstalled) return;
  window.__gentleFocusInstalled = true;

  const HOST_ID = 'gentle-focus-host';
  let host = null;
  let breathTimer = null;

  // Fully self-contained styles: nothing here depends on the host page.
  // Sized for phones (360px wide, short landscape heights) and desktop:
  // the veil scrolls if needed, the card never exceeds the viewport,
  // and every button is a 44px+ touch target.
  const STYLES = `
    :host { all: initial; }
    .veil, .veil * { box-sizing: border-box; }
    .veil {
      position: fixed; inset: 0; z-index: 2147483647;
      display: flex; align-items: center; justify-content: center;
      padding: 16px; overflow-y: auto; overscroll-behavior: contain;
      background: rgba(11, 16, 38, 0.55);
      -webkit-backdrop-filter: blur(3px);
      backdrop-filter: blur(3px);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    }
    .card {
      width: min(420px, 100%);
      max-height: calc(100vh - 32px);
      max-height: calc(100dvh - 32px);
      overflow-y: auto; overscroll-behavior: contain;
      background: linear-gradient(160deg, #131a3e, #0b1026);
      color: #e6edf3; border: 1px solid #312e81; border-radius: 18px;
      padding: 26px 24px 20px; text-align: center;
      box-shadow: 0 24px 60px rgba(0,0,0,0.45);
    }
    .mark { font-size: 30px; line-height: 1; }
    h2 { font-size: 20px; margin: 12px 0 8px; font-weight: 700; overflow-wrap: anywhere; }
    p { font-size: 14.5px; line-height: 1.55; color: #c7d2fe; margin: 0 0 18px; overflow-wrap: anywhere; }
    .row { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
    button {
      border: 1px solid #475569; background: #1e293b; color: #e2e8f0;
      border-radius: 999px; padding: 10px 18px; font-size: 13.5px;
      font-weight: 600; cursor: pointer;
      min-height: 44px; min-width: 44px; flex: 1 1 110px;
      font-family: inherit;
    }
    button:hover { filter: brightness(1.15); }
    button:focus-visible { outline: 2px solid #7dd3fc; outline-offset: 2px; }
    button.primary { background: linear-gradient(90deg, #0d9488, #6366f1); border-color: transparent; color: #fff; }
    button.quiet { background: transparent; }
    @media (max-width: 480px) {
      .card { padding: 22px 18px 16px; }
      button { flex: 1 1 100%; }
    }
    .circle {
      width: min(110px, 40vw); aspect-ratio: 1; margin: 10px auto 14px; border-radius: 50%;
      background: radial-gradient(circle, #a5f3fc 0%, #6366f1 55%, rgba(49,46,129,0) 72%);
      transition: transform 4s ease-in-out, opacity 4s ease-in-out;
      transform: scale(0.65); opacity: 0.75;
    }
    .circle.grow { transform: scale(1); opacity: 1; }
    .breath-label { font-size: 16px; font-weight: 600; color: #e0e7ff; min-height: 22px; }
    @media (prefers-reduced-motion: reduce) {
      .circle { transition: none; }
    }
  `;

  function removeOverlay() {
    if (breathTimer) { clearInterval(breathTimer); breathTimer = null; }
    if (host) { host.remove(); host = null; }
  }

  function buildCard(innerHTML) {
    removeOverlay();
    host = document.createElement('div');
    host.id = HOST_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = STYLES;
    const veil = document.createElement('div');
    veil.className = 'veil';
    veil.innerHTML = '<div class="card" role="dialog" aria-modal="true" aria-label="Gentle Focus nudge">' + innerHTML + '</div>';
    shadow.appendChild(style);
    shadow.appendChild(veil);
    document.documentElement.appendChild(host);
    return shadow;
  }

  function showBreathing(domain) {
    const shadow = buildCard(
      '<div class="mark">🌬️</div>' +
      '<h2>Take a breath</h2>' +
      '<div class="circle" id="gf-circle"></div>' +
      '<div class="breath-label" id="gf-label">Breathe in…</div>' +
      '<p>Follow the circle for a few slow breaths. No rush.</p>' +
      '<div class="row"><button class="primary" id="gf-done">I feel better</button>' +
      '<button class="quiet" id="gf-close">Close tab</button></div>'
    );
    const circle = shadow.getElementById('gf-circle');
    const label = shadow.getElementById('gf-label');
    let breathingIn = false;
    const step = () => {
      breathingIn = !breathingIn;
      circle.classList.toggle('grow', breathingIn);
      label.textContent = breathingIn ? 'Breathe in…' : 'Breathe out…';
    };
    step();
    breathTimer = setInterval(step, 4000);

    shadow.getElementById('gf-done').addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'snooze', domain, minutes: 10 });
      removeOverlay();
    });
    shadow.getElementById('gf-close').addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'close-tab' });
    });
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showNudge(payload) {
    if (!payload || !payload.domain) return;
    const domain = payload.domain;
    const minutes = payload.minutes || payload.thresholdMinutes || 20;
    const shadow = buildCard(
      '<div class="mark">🧭</div>' +
      '<h2>You\'ve been here a while</h2>' +
      '<p>About <strong>' + escapeHtml(minutes) + ' minutes</strong> on <strong>' + escapeHtml(domain) + '</strong> today. ' +
      'Still intentional? No judgment either way — you\'re in charge.</p>' +
      '<div class="row">' +
      '<button class="primary" id="gf-keep">Keep going</button>' +
      '<button id="gf-breath">Take a breath</button>' +
      '<button class="quiet" id="gf-close">Close tab</button>' +
      '</div>'
    );
    shadow.getElementById('gf-keep').addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'snooze', domain, minutes: 10 });
      removeOverlay();
    });
    // Land keyboard focus on the gentlest choice.
    const keepButton = shadow.getElementById('gf-keep');
    if (keepButton && keepButton.focus) keepButton.focus();
    shadow.getElementById('gf-breath').addEventListener('click', () => showBreathing(domain));
    shadow.getElementById('gf-close').addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'close-tab' });
    });
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.type === 'gentle-nudge') showNudge(message);
  });

  // On page load, ask the background worker whether a nudge is already due
  // (for example after navigating within a watchlisted site).
  try {
    chrome.runtime.sendMessage({ type: 'get-status' }, (response) => {
      if (chrome.runtime.lastError) return;
      if (response && response.nudge) showNudge(response.nudge);
    });
  } catch (e) {
    // Extension context may be reloading; ignore quietly.
  }
})();
