// BotSignal Companion — Background Service Worker
// Scoring engine, toolbar badge, and persistent history.

// ── Known bot User-Agent patterns ──────────────────────────────────
const BOT_UA = [
  /bot/i, /crawl/i, /spider/i, /scrape/i, /headless/i,
  /python/i, /curl\b/, /wget/i, /httpie/i, /go-http/i,
  /ahrefs/i, /semrush/i, /majestic/i, /moz/i,
  /gptbot/i, /claude/i, /perplexity/i, /anthropic/i,
  /playwright/i, /puppeteer/i, /selenium/i, /cypress/i,
  /phantom/i, /lighthouse/i, /pagespeed/i,
];

// ── Scoring engine ────────────────────────────────────────────────
function scoreVisit(data) {
  const maxScore = 105;
  let score = 0;

  // 1. User-Agent          (25 pts)
  const ua = data.ua || '';
  const isBot = BOT_UA.some((p) => p.test(ua));
  if (isBot) {
    score += 5; // could be lying about other signals
  } else if (/Chrome|Firefox|Safari|Edg\//i.test(ua)) {
    score += 25;
  } else if (/Mozilla|AppleWebKit/i.test(ua)) {
    score += 18; // weird but browser-like
  } else {
    score += 5;
  }

  // 2. Canvas fingerprint  (15 pts)
  if (
    data.canvasHash &&
    data.canvasHash !== 'no-canvas' &&
    data.canvasHash.length > 50
  ) {
    score += 15;
  } else if (data.canvasHash === 'no-canvas') {
    score += 0; // headless — no canvas at all
  } else {
    score += 5; // short / unusual hash
  }

  // Bot mode overrides all behavioral signals
  if (data.botMode) {
    return { score: Math.min(score, 20), maxScore, confidence: Math.round((Math.min(score, 20) / maxScore) * 100) };
  }

  // 3. Time to first action  (20 pts)
  const tfa = data.timeToFirstAction;
  if (tfa !== null && tfa !== undefined) {
    if (tfa >= 1000 && tfa <= 15000) score += 20;
    else if (tfa > 500) score += 10;
    else if (tfa > 0) score += 2;
    else score += 0;
  } else {
    score += 6; // never interacted
  }

  // 4. Mouse samples        (20 pts)
  const ms = data.mouseSamples || 0;
  if (ms >= 20) score += 20;
  else if (ms >= 10) score += 15;
  else if (ms >= 5) score += 10;
  else if (ms > 0) score += 5;
  else score += 1;

  // 5. Scroll variance      (15 pts)
  const sv = data.scrollVariance || 0;
  const se = data.scrollEvents || 0;
  if (sv > 100) score += 15;
  else if (sv > 20) score += 10;
  else if (se > 0) score += 4;
  else score += 1;

  // 6. Dwell time           (10 pts)
  const dt = data.dwellTime || 0;
  if (dt >= 30000) score += 10;
  else if (dt >= 10000) score += 7;
  else if (dt >= 3000) score += 4;
  else score += 1;

  const confidence = Math.round((score / maxScore) * 100);
  return { score, maxScore, confidence };
}

function classify(conf) {
  if (conf >= 70) return 'human';
  if (conf >= 30) return 'unknown';
  return 'agent';
}

function badgeInfo(label) {
  switch (label) {
    case 'human':
      return { color: '#22c55e', text: 'H' };
    case 'unknown':
      return { color: '#a855f7', text: '?' };
    case 'agent':
      return { color: '#ef4444', text: 'B' };
  }
}

// ── In-memory tab state ───────────────────────────────────────────
const tabState = new Map();

// ── Message handlers ──────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender) => {
  const tabId = sender.tab?.id;
  if (!tabId) return;

  if (msg.type === 'visit') {
    const state = {
      url: msg.data.url,
      title: msg.data.title,
      ua: msg.data.ua,
      canvasHash: msg.data.canvasHash,
      timestamp: msg.data.timestamp,
      behavior: null,
      result: null,
    };

    // Score on visit (UA + canvas only)
    const r = scoreVisit({ ua: msg.data.ua, canvasHash: msg.data.canvasHash });
    r.label = classify(r.confidence);
    const badge = badgeInfo(r.label);
    state.visitResult = r;

    chrome.action.setBadgeText({ text: badge.text, tabId });
    chrome.action.setBadgeBackgroundColor({ color: badge.color, tabId });

    tabState.set(tabId, state);
  }

  if (msg.type === 'behavior') {
    const prev = tabState.get(tabId) || {};
    const full = { ...prev, ...msg.data };
    const r = scoreVisit(full);
    r.label = classify(r.confidence);
    const badge = badgeInfo(r.label);

    chrome.action.setBadgeText({ text: badge.text, tabId });
    chrome.action.setBadgeBackgroundColor({ color: badge.color, tabId });

    tabState.set(tabId, { ...prev, behavior: msg.data, result: r });

    // Persist to session history
    saveToHistory(full.url, r);
  }
});

// ── History persistence ───────────────────────────────────────────
function saveToHistory(rawUrl, result) {
  chrome.storage.local.get({ history: [] }, ({ history }) => {
    let hostname;
    try {
      hostname = new URL(rawUrl).hostname;
    } catch (_) {
      hostname = rawUrl;
    }
    history.push({
      hostname,
      url: rawUrl,
      ts: Date.now(),
      conf: result.confidence,
      label: result.label,
    });
    // Keep rolling 500 entries
    if (history.length > 500) {
      history.splice(0, history.length - 500);
    }
    chrome.storage.local.set({ history });
  });
}

// ── Tab lifecycle ────────────────────────────────────────────────
chrome.tabs.onRemoved.addListener((id) => tabState.delete(id));

// Re-apply badge when switching tabs (in case popup cleared it)
chrome.tabs.onActivated.addListener(({ tabId }) => {
  const s = tabState.get(tabId);
  if (s?.result) {
    const badge = badgeInfo(s.result.label);
    chrome.action.setBadgeText({ text: badge.text, tabId });
    chrome.action.setBadgeBackgroundColor({ color: badge.color, tabId });
  }
});