# 🛡️ Feed Filter

A browser extension that filters your Twitter/X and Reddit feeds — blocking political noise and hiding accounts from specified countries.

Works on **Chrome** and **Edge** (any Chromium-based browser).

## Features

- **Political Keyword Filter** — Hides tweets/posts matching configurable political keywords
- **Country Filter (Twitter/X)** — Hides tweets from accounts based in specified countries using Twitter's "Account based in" label
- **Whitelist Override** — Content matching whitelisted keywords (finance, AI, tech) is never hidden
- **Blocked Log** — See exactly what was filtered and why
- **Debug Mode** — Toggle to show filtered items semi-transparent with reason badges instead of fully hiding them
- **3 Themes** — Midnight (dark purple), Bloomberg (black + orange), Vanilla Cream (light mode)
- **Persistent Cache** — Country lookups are cached so each account is only checked once

## Install

1. Download or clone this repo
2. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge)
3. Enable **Developer mode**
4. Click **"Load unpacked"** → select the `FeedFilter` folder
5. Click the 🛡️ icon in your toolbar to configure

## How It Works

**Keyword filtering** scans tweet/post text against your blocklist. Short keywords (≤3 chars) use word-boundary matching to avoid false positives.

**Country filtering** extracts @handles from tweets, fetches each user's `/about` page in the background, and parses the "Account based in" label. Results are cached persistently. Rate-limited to avoid hammering Twitter.

**Whitelist** always takes priority — if any whitelisted keyword appears in a post, it's never hidden regardless of other filters.

> **Note:** You must be logged into Twitter/X for country detection to work, since the `/about` page requires authentication.

## Customization

Click the extension icon to open the popup. All keywords, countries, and settings are fully editable. Changes apply instantly.

## Screenshots
<img width="376" height="482" alt="image" src="https://github.com/user-attachments/assets/6df2db98-7e9e-491a-af37-ceca16e576fd" />

## License

MIT

---

<sub>Co-authored with 🤖 [Claude](https://claude.ai) by Anthropic</sub>

