# BotSignal Companion 🕵️

A Chrome extension that shows you how websites see you — do you look like a human or an AI agent?

## How it works

The extension tracks the same signals that bot detection systems use and scores your browsing session in real time:

- **Canvas fingerprint** — renders hidden text and shapes; headless browsers produce different pixel data
- **User-Agent** — are you running a real browser or a scraper?
- **Mouse movement** — humans curve, bots teleport
- **Scroll behavior** — natural scrolling is bursty and varied
- **Time to first action** — humans read for a couple seconds, bots act instantly
- **Dwell time** — engaged humans stay, bots bounce

A toolbar badge shows your status on every page:
- 🟢 **H** — Human (70%+ confidence)
- 🟣 **?** — Unknown (30–69%)
- 🔴 **B** — Bot (<30%)

## Features

- **Real-time scoring** — click the badge for a full signal breakdown
- **Bot Mode** — toggle to simulate automated behavior and see how detection changes
- **Session log** — every page you visit is scored and stored locally
- **Totally local** — all data stays on your machine in `chrome.storage.local`

## Install

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select the `botsignal-extension` directory

## Load it

```bash
chrome://extensions  →  Load unpacked  →  botsignal-extension/
```

## Project structure

```
botsignal-extension/
├── manifest.json       # Chrome V3 manifest
├── background.js       # Scoring engine + badge + history
├── content.js          # Injected into every page — signal collection
├── popup.html          # Dark-themed popup UI
├── popup.js            # Popup logic + session report
└── icons/              # Extension icons (16/48/128)
```

## License

MIT