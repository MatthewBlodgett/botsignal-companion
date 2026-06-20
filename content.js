// BotSignal Companion — Content Script
// Runs on every page to collect behavioral signals for scoring.

(function () {
  'use strict';

  if (window.__botSignalInjected) return;
  window.__botSignalInjected = true;

  const startTime = performance.now();
  let firstInteractionTime = null;
  let mouseSamples = [];
  let scrollEvents = [];
  let viewportChanges = 0;
  let canvasHash = null;

  // ── Canvas fingerprint ──────────────────────────────────────────────
  try {
    const c = document.createElement('canvas');
    c.width = 200;
    c.height = 50;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.textBaseline = 'top';
      ctx.font = '14px Arial';
      ctx.fillStyle = '#f60';
      ctx.fillRect(125, 1, 62, 20);
      ctx.fillStyle = '#069';
      ctx.fillText('BotSignal', 2, 15);
      ctx.fillStyle = 'rgba(102,204,0,0.7)';
      ctx.fillText('Companion', 4, 34);
      // Add a subtle anti-aliased border — real browsers render this
      // differently than headless or software-rendered environments.
      ctx.strokeStyle = '#333';
      ctx.lineWidth = 1;
      ctx.strokeRect(1, 1, 198, 48);
      canvasHash = c.toDataURL();
    }
  } catch (_) {
    canvasHash = 'no-canvas';
  }

  // ── Send initial visit event ───────────────────────────────────────
  chrome.runtime.sendMessage({
    type: 'visit',
    data: {
      url: location.href,
      title: document.title,
      ua: navigator.userAgent,
      canvasHash: canvasHash,
      timestamp: Date.now(),
    },
  });

  // ── First interaction tracking ─────────────────────────────────────
  const markInteraction = (e) => {
    if (firstInteractionTime === null) {
      firstInteractionTime = performance.now() - startTime;
    }
  };

  document.addEventListener('mousedown', markInteraction, { once: true });
  document.addEventListener('keydown', markInteraction, { once: true });
  document.addEventListener('touchstart', markInteraction, { once: true });

  // ── Mouse movement (throttled to ~10 samples/sec) ─────────────────
  let lastMouseTs = 0;
  document.addEventListener('mousemove', (e) => {
    const now = performance.now();
    if (now - lastMouseTs < 100) return; // throttle
    lastMouseTs = now;
    mouseSamples.push({ x: e.clientX, y: e.clientY, t: now });
  });

  // ── Scroll events ─────────────────────────────────────────────────
  document.addEventListener(
    'scroll',
    () => {
      scrollEvents.push({ y: window.scrollY, t: performance.now() });
    },
    { passive: true }
  );

  // ── Viewport resize ──────────────────────────────────────────────
  window.addEventListener('resize', () => {
    viewportChanges++;
  });

  // ── Page leave: send behavior data ────────────────────────────────
  window.addEventListener('beforeunload', () => {
    const dwellTime = performance.now() - startTime;
    const pathLen = computePathLength(mouseSamples);
    const scrollVar = computeScrollVariance(scrollEvents);

    // Check bot mode synchronously from local cache
    chrome.storage.local.get(['botMode'], (result) => {
      const bot = result.botMode || false;

      chrome.runtime.sendMessage({
        type: 'behavior',
        data: {
          url: location.href,
          title: document.title,
          timeToFirstAction: firstInteractionTime,
          mouseSamples: bot ? 0 : mouseSamples.length,
          mousePathLength: bot ? 0 : pathLen,
          scrollEvents: bot ? 0 : scrollEvents.length,
          scrollVariance: bot ? 0 : scrollVar,
          viewportChanges: bot ? 0 : viewportChanges,
          dwellTime: bot ? Math.min(dwellTime, 500) : dwellTime,
          canvasHash: canvasHash,
          timestamp: Date.now(),
          botMode: bot,
        },
      });
    });
  });

  // ── Helper functions ──────────────────────────────────────────────
  function computePathLength(samples) {
    if (samples.length < 2) return 0;
    let total = 0;
    for (let i = 1; i < samples.length; i++) {
      const dx = samples[i].x - samples[i - 1].x;
      const dy = samples[i].y - samples[i - 1].y;
      total += Math.sqrt(dx * dx + dy * dy);
    }
    return total;
  }

  function computeScrollVariance(events) {
    if (events.length < 2) return 0;
    const positions = events.map((e) => e.y);
    const mean = positions.reduce((a, b) => a + b, 0) / positions.length;
    return (
      positions.reduce((sum, p) => sum + (p - mean) ** 2, 0) / positions.length
    );
  }
})();