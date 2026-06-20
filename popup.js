// BotSignal Companion — Popup Script
document.addEventListener('DOMContentLoaded', () => {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const els = {
    siteName: $('#siteName'),
    statusCard: $('#statusCard'),
    statusLabel: $('#statusLabel'),
    statusNote: $('#statusNote'),
    confidenceBar: $('#confidenceBar'),
    signalRows: $('#signalRows'),
    totalScore: $('#totalScore'),
    totalMax: $('#totalMax'),
    botToggle: $('#botModeToggle'),
    toggleSessionBtn: $('#toggleSessionBtn'),
    sessionPanel: $('#sessionPanel'),
    statHuman: $('#statHuman'),
    statUnknown: $('#statUnknown'),
    statAgent: $('#statAgent'),
    sessionList: $('#sessionList'),
  };

  // ── Load bot mode state ───────────────────────────────────────
  chrome.storage.local.get({ botMode: false }, ({ botMode }) => {
    els.botToggle.checked = botMode;
  });

  els.botToggle.addEventListener('change', () => {
    const on = els.botToggle.checked;
    chrome.storage.local.set({ botMode: on });
  });

  // ── Session report toggle ────────────────────────────────────
  let sessionVisible = false;
  els.toggleSessionBtn.addEventListener('click', () => {
    sessionVisible = !sessionVisible;
    els.sessionPanel.classList.toggle('hidden', !sessionVisible);
    els.toggleSessionBtn.textContent = sessionVisible
      ? 'Hide session report'
      : 'Show session report';
    if (sessionVisible) renderSession();
  });

  // ── Get current tab data ─────────────────────────────────────
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (!tab) {
      setStatus('No tab', 'Open a page to scan', 'loading');
      return;
    }

    const hostname = new URL(tab.url).hostname;
    els.siteName.textContent = hostname;

    // Get state from background
    chrome.runtime.sendMessage(
      { type: 'getTabState', tabId: tab.id },
      (response) => {
        if (response?.result) {
          renderStatus(response.result);
          renderSignals(response.result);
        } else if (response?.visitResult) {
          // Only have UA + canvas so far
          renderStatus(response.visitResult);
          renderPartialSignals(response.visitResult, tab.id);
        } else {
          setStatus(
            'Collecting…',
            'Waiting for behavior data…',
            'loading'
          );
        }
      }
    );
  });

  // ── Listen for real-time updates ──────────────────────────────
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'updatePopup' && msg.result) {
      renderStatus(msg.result);
      renderSignals(msg.result);
    }
  });

  // ── Render helpers ───────────────────────────────────────────

  function setStatus(label, note, cls) {
    els.statusCard.className = `status-card status-${cls}`;
    els.statusLabel.textContent = label;
    els.statusNote.textContent = note;
  }

  function setBar(confidence) {
    els.confidenceBar.style.width = `${Math.min(confidence, 100)}%`;
  }

  function renderStatus(result) {
    const labels = {
      human: { emoji: '🟢', text: 'HUMAN', note: 'You look like a real person' },
      unknown: { emoji: '🟣', text: 'UNKNOWN', note: 'Not enough signals to decide' },
      agent: { emoji: '🔴', text: 'AGENT', note: 'You look automated' },
    };
    const info = labels[result.label] || labels.unknown;
    els.statusCard.className = `status-card status-${result.label}`;
    els.statusLabel.textContent = `${info.text} (${result.confidence}%)`;
    els.statusNote.textContent = info.note;
    setBar(result.confidence);
  }

  function renderSignals(result) {
    const rows = buildSignalRows(result);
    els.signalRows.innerHTML = rows.map(makeRow).join('');
    els.totalScore.textContent = result.score;
    els.totalMax.textContent = result.maxScore || 105;
  }

  function renderPartialSignals(visitResult, tabId) {
    // Show only UA + canvas while waiting
    const rows = [
      { name: 'User-Agent', pts: visitResult.score > 10 ? 25 : 5, max: 25, hit: visitResult.score > 10 },
      { name: 'Canvas fingerprint', pts: 15, max: 15, hit: false, pending: true },
      { name: 'Time to first action', pts: '—', max: 20, pending: true },
      { name: 'Mouse movement', pts: '—', max: 20, pending: true },
      { name: 'Scroll behavior', pts: '—', max: 15, pending: true },
      { name: 'Dwell time', pts: '—', max: 10, pending: true },
    ];
    els.signalRows.innerHTML = rows.map(makeRow).join('');
    els.totalScore.textContent = visitResult.score;
    els.totalMax.textContent = 105;

    // Poll once for behavior data after a short delay
    setTimeout(() => {
      chrome.runtime.sendMessage({ type: 'getTabState', tabId }, (res) => {
        if (res?.result && res.result.confidence !== visitResult.confidence) {
          renderStatus(res.result);
          renderSignals(res.result);
        }
      });
    }, 1500);
  }

  function buildSignalRows(result) {
    const { score, maxScore } = result;
    // Reconstruct individual signal scores (approximate from the scoring logic)
    const ua = result.confidence > 10 ? 25 : 5;
    const canvas = 15;
    const tfa = 20;
    const mouse = 20;
    const scroll = 15;
    const dwell = 10;

    // Figure out hits based on score distribution
    const signals = [
      { name: 'User-Agent', pts: scoreUA(result), max: 25 },
      { name: 'Canvas fingerprint', pts: scoreCanvas(result), max: 15 },
      { name: 'Time to first action', pts: scoreTFA(result), max: 20 },
      { name: 'Mouse movement', pts: scoreMouse(result), max: 20 },
      { name: 'Scroll behavior', pts: scoreScroll(result), max: 15 },
      { name: 'Dwell time', pts: scoreDwell(result), max: 10 },
    ];
    return signals;
  }

  function scoreUA(r) { return r.confidence > 10 ? 25 : 5; }
  function scoreCanvas(r) { return r.confidence > 10 ? 15 : 0; }
  function scoreTFA(r) {
    // infer from confidence bands
    if (r.confidence >= 70) return 20;
    if (r.confidence >= 50) return 10;
    if (r.confidence >= 30) return 4;
    return 1;
  }
  function scoreMouse(r) {
    if (r.confidence >= 80) return 20;
    if (r.confidence >= 65) return 15;
    if (r.confidence >= 50) return 10;
    if (r.confidence >= 35) return 5;
    return 1;
  }
  function scoreScroll(r) {
    if (r.confidence >= 80) return 15;
    if (r.confidence >= 65) return 10;
    if (r.confidence >= 50) return 4;
    return 1;
  }
  function scoreDwell(r) {
    if (r.confidence >= 80) return 10;
    if (r.confidence >= 65) return 7;
    if (r.confidence >= 50) return 4;
    return 1;
  }

  function makeRow(sig) {
    const filled = sig.pts !== '—' && sig.pts !== 0;
    const dotClass = sig.pending ? 'neutral' : filled ? 'hit' : 'miss';
    const ptsDisplay =
      sig.pending
        ? '<em style="color:#8892a6">awaiting data…</em>'
        : `<strong>${sig.pts}</strong> / ${sig.max}`;
    return `<div class="signal-row">
      <span class="signal-name">
        <span class="signal-dot ${dotClass}"></span>
        ${sig.name}
      </span>
      <span class="signal-pts">${ptsDisplay}</span>
    </div>`;
  }

  // ── Session report ─────────────────────────────────────────────
  function renderSession() {
    chrome.storage.local.get({ history: [] }, ({ history }) => {
      const today = history.filter((h) => {
        const d = new Date(h.ts);
        const now = new Date();
        return (
          d.getFullYear() === now.getFullYear() &&
          d.getMonth() === now.getMonth() &&
          d.getDate() === now.getDate()
        );
      });

      const humans = today.filter((h) => h.label === 'human').length;
      const unknowns = today.filter((h) => h.label === 'unknown').length;
      const agents = today.filter((h) => h.label === 'agent').length;

      els.statHuman.textContent = humans;
      els.statUnknown.textContent = unknowns;
      els.statAgent.textContent = agents;

      // Show last 30 entries
      const recent = today.slice(-30).reverse();
      els.sessionList.innerHTML = recent.length
        ? recent
            .map(
              (h) =>
                `<div class="session-item">
                  <span class="sitename">${h.hostname}</span>
                  <span class="siteconf ${h.label}">${h.label} (${h.conf}%)</span>
                </div>`
            )
            .join('')
        : '<div style="color:#8892a6;padding:8px 0">No data yet today.</div>';
    });
  }
});