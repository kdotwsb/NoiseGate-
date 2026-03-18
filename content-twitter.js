// content-twitter.js — Twitter/X content filtering
// Handles: country-based account blocking (via /about page lookup) + political keyword filtering

(function () {
  'use strict';

  let settings = null;
  let isEnabled = true;
  let debugMode = false;
  let blockedCount = 0;

  // Cache: handle → { country: string|null, checked: bool, blocked: bool }
  const userCountryCache = {};
  // Track elements we've already processed (by a unique key)
  const processedTweets = new WeakSet();
  // Queue of handles being fetched (to avoid duplicate requests)
  const pendingLookups = new Set();

  // ── Load settings ──
  function loadSettings() {
    return new Promise((resolve) => {
      chrome.storage.local.get(null, (data) => {
        settings = data;
        isEnabled = data.enabled !== false;
        debugMode = data.debugMode === true;
        resolve(data);
      });
    });
  }

  // Listen for settings changes in real-time
  chrome.storage.onChanged.addListener((changes) => {
    for (const key of Object.keys(changes)) {
      if (settings) settings[key] = changes[key].newValue;
    }
    if (changes.enabled) isEnabled = changes.enabled.newValue;
    if (changes.debugMode !== undefined) {
      debugMode = changes.debugMode.newValue === true;
      // Reapply debug attribute to all hidden elements
      document.querySelectorAll('[data-feedfilter-hidden="true"]').forEach((el) => {
        if (debugMode) {
          el.setAttribute('data-feedfilter-debug', 'true');
        } else {
          el.removeAttribute('data-feedfilter-debug');
        }
      });
    }

    // If country list or keywords changed, re-evaluate cached results and reprocess
    if (changes.blockedCountries) {
      // Re-evaluate all cached users against new country list
      for (const handle of Object.keys(userCountryCache)) {
        const entry = userCountryCache[handle];
        if (entry.country) {
          entry.blocked = isCountryBlocked(entry.country);
        }
      }
    }

    if (changes.enabled || changes.politicalFilterEnabled ||
        changes.countryFilterEnabled || changes.politicalKeywords ||
        changes.blockedCountries || changes.whitelistKeywords) {
      reprocessAll();
    }
  });

  // ── Keyword matching utilities ──
  function normalizeText(text) {
    return text.toLowerCase().replace(/['']/g, "'").replace(/\s+/g, ' ').trim();
  }

  function textMatchesAnyKeyword(text, keywords) {
    if (!keywords || keywords.length === 0) return false;
    const normalized = normalizeText(text);
    for (const keyword of keywords) {
      const kw = keyword.toLowerCase().trim();
      if (!kw) continue;

      // Word boundary matching for short keywords to reduce false positives
      if (kw.length <= 3) {
        const regex = new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i');
        if (regex.test(normalized)) return kw;
      } else {
        if (normalized.includes(kw)) return kw;
      }
    }
    return false;
  }

  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function isWhitelisted(text) {
    if (!settings || !settings.whitelistKeywords) return false;
    return textMatchesAnyKeyword(text, settings.whitelistKeywords);
  }

  // ── Country matching ──
  function isCountryBlocked(country) {
    if (!country || !settings || !settings.blockedCountries) return false;
    const normalized = country.toLowerCase().trim();
    return settings.blockedCountries.some((blocked) => {
      const b = blocked.toLowerCase().trim();
      return normalized.includes(b) || b.includes(normalized);
    });
  }

  // ── Extract @handle from a tweet element ──
  function extractHandle(tweetEl) {
    // Twitter puts the handle in links like href="/username" or href="/username/status/..."
    // The most reliable selector: the user's @handle link within the tweet
    const handleLinks = tweetEl.querySelectorAll('a[role="link"][href^="/"]');
    for (const link of handleLinks) {
      const href = link.getAttribute('href') || '';
      // Match /@handle pattern (profile link, not status)
      const match = href.match(/^\/([A-Za-z0-9_]{1,15})$/);
      if (match) {
        // Exclude known non-user paths
        const excluded = ['home', 'explore', 'search', 'notifications', 'messages',
                          'settings', 'compose', 'i', 'hashtag', 'about'];
        if (!excluded.includes(match[1].toLowerCase())) {
          return match[1];
        }
      }
    }

    // Fallback: look for @handle text
    const spans = tweetEl.querySelectorAll('span');
    for (const span of spans) {
      const text = span.textContent || '';
      const atMatch = text.match(/^@([A-Za-z0-9_]{1,15})$/);
      if (atMatch) return atMatch[1];
    }

    return null;
  }

  // ── Fetch country from /about page ──
  async function lookupUserCountry(handle) {
    if (userCountryCache[handle]?.checked || pendingLookups.has(handle)) {
      return;
    }

    pendingLookups.add(handle);

    try {
      // Fetch the user's /about page — we're on x.com so same-origin works
      const response = await fetch(`https://x.com/${handle}/about`, {
        credentials: 'include', // Include cookies so we're authenticated
        headers: {
          'Accept': 'text/html',
        }
      });

      if (!response.ok) {
        userCountryCache[handle] = { country: null, checked: true, blocked: false };
        return;
      }

      const html = await response.text();

      // Parse for "Account based in" — in the HTML it appears as text content
      // The format is: "Account based in" followed by the country name
      // In the raw HTML, these are in separate spans within data-testid="pivot" divs
      let country = null;

      // Method 1: Parse the HTML text for the pattern
      // Twitter renders: <span>Account based in</span> ... <span>CountryName</span>
      // In the raw HTML response, we can match the text pattern
      const aboutMatch = html.match(/Account based in\s*<\/span>[\s\S]*?<span[^>]*>([^<]+)<\/span>/i);
      if (aboutMatch) {
        country = aboutMatch[1].trim();
      }

      // Method 2: Simpler regex on the full text
      if (!country) {
        const simpleMatch = html.match(/Account\s+based\s+in\s*([A-Za-z\s]+?)(?:<|"|$)/i);
        if (simpleMatch) {
          country = simpleMatch[1].trim();
        }
      }

      const blocked = country ? isCountryBlocked(country) : false;

      userCountryCache[handle] = {
        country: country,
        checked: true,
        blocked: blocked
      };

      if (blocked) {
        console.log(`[FeedFilter] 🚫 @${handle} — Account based in ${country} (BLOCKED)`);
      }

      // Re-process tweets now that we have country info
      if (blocked) {
        reprocessTweetsForHandle(handle);
      }

    } catch (err) {
      console.warn(`[FeedFilter] Failed to lookup @${handle}:`, err.message);
      userCountryCache[handle] = { country: null, checked: true, blocked: false };
    } finally {
      pendingLookups.delete(handle);
    }
  }

  // ── Re-process tweets for a specific handle ──
  function reprocessTweetsForHandle(handle) {
    const tweets = getAllTweets();
    tweets.forEach((tweet) => {
      const tweetHandle = extractHandle(tweet);
      if (tweetHandle && tweetHandle.toLowerCase() === handle.toLowerCase()) {
        processedTweets.delete(tweet);
        processTweet(tweet);
      }
    });
  }

  // ── Core tweet processing ──
  function processTweet(tweetEl) {
    if (!isEnabled || !settings || processedTweets.has(tweetEl)) return;
    processedTweets.add(tweetEl);

    const tweetText = tweetEl.innerText || '';
    if (!tweetText.trim()) return;

    // Skip if whitelisted content
    if (isWhitelisted(tweetText)) {
      unhideElement(tweetEl);
      return;
    }

    const handle = extractHandle(tweetEl);
    const previewText = tweetText.substring(0, 120).replace(/\n/g, ' ').trim();

    // ── Check 1: Country filter ──
    if (settings.countryFilterEnabled !== false) {
      if (handle) {
        const cached = userCountryCache[handle.toLowerCase()];
        if (cached) {
          if (cached.blocked) {
            hideElement(tweetEl, `Country: ${cached.country}`);
            reportBlocked('country', handle, previewText, `Country: ${cached.country}`);
            return;
          }
        } else {
          // Haven't checked this user yet — queue a background lookup
          lookupUserCountry(handle.toLowerCase());
        }
      }
    }

    // ── Check 2: Political keyword filter ──
    if (settings.politicalFilterEnabled !== false) {
      const matchedKeyword = textMatchesAnyKeyword(tweetText, settings.politicalKeywords);
      if (matchedKeyword) {
        hideElement(tweetEl, `Keyword: ${matchedKeyword}`);
        reportBlocked('political', handle, previewText, `Keyword: ${matchedKeyword}`);
        return;
      }
    }

    // If we get here, the tweet is clean
    unhideElement(tweetEl);
  }

  // ── DOM manipulation ──
  function hideElement(el, reason) {
    el.setAttribute('data-feedfilter-hidden', 'true');
    el.setAttribute('data-feedfilter-reason', reason || 'filtered');
    if (debugMode) {
      el.setAttribute('data-feedfilter-debug', 'true');
    } else {
      el.removeAttribute('data-feedfilter-debug');
    }
    blockedCount++;
  }

  function unhideElement(el) {
    el.removeAttribute('data-feedfilter-hidden');
    el.removeAttribute('data-feedfilter-reason');
    el.removeAttribute('data-feedfilter-debug');
  }

  function reportBlocked(reason, handle, preview, detail) {
    try {
      chrome.runtime.sendMessage({
        type: 'incrementStats',
        reason: reason,
        count: 1
      });
      chrome.runtime.sendMessage({
        type: 'logBlocked',
        site: 'twitter',
        handle: handle || 'unknown',
        preview: preview || '',
        reason: reason,
        detail: detail || '',
        timestamp: Date.now()
      });
    } catch (e) { }
  }

  // ── Tweet selectors ──
  function getAllTweets() {
    return document.querySelectorAll(
      'article[data-testid="tweet"], ' +
      'div[data-testid="cellInnerDiv"]'
    );
  }

  // ── Process all visible tweets ──
  function processAllTweets() {
    if (!isEnabled || !settings) return;
    const tweets = getAllTweets();
    tweets.forEach((tweet) => processTweet(tweet));
  }

  // ── Re-process everything (settings changed) ──
  function reprocessAll() {
    document.querySelectorAll('[data-feedfilter-hidden], [data-feedfilter-reason]').forEach((el) => {
      processedTweets.delete(el);
      unhideElement(el);
    });
    getAllTweets().forEach((tweet) => processedTweets.delete(tweet));
    processAllTweets();
  }

  // ── MutationObserver for infinite scroll ──
  function startObserver() {
    const observer = new MutationObserver((mutations) => {
      if (!isEnabled) return;

      let newContent = false;
      for (const mutation of mutations) {
        if (mutation.addedNodes.length > 0) {
          newContent = true;
          break;
        }
      }

      if (newContent) {
        clearTimeout(startObserver._timeout);
        startObserver._timeout = setTimeout(() => {
          processAllTweets();
        }, 150);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  // ── Rate-limited country lookups ──
  // Process lookups in batches to avoid hammering Twitter
  let lookupQueue = [];
  let lookupRunning = false;

  async function processLookupQueue() {
    if (lookupRunning) return;
    lookupRunning = true;

    while (lookupQueue.length > 0) {
      const handle = lookupQueue.shift();
      if (!userCountryCache[handle]?.checked && !pendingLookups.has(handle)) {
        await lookupUserCountry(handle);
        // Rate limit: wait 500ms between lookups to be respectful
        await new Promise(r => setTimeout(r, 500));
      }
    }

    lookupRunning = false;
  }

  // Override lookupUserCountry to use the queue
  const _originalLookup = lookupUserCountry;

  // ── Initialize ──
  async function init() {
    await loadSettings();

    // Load cached country data from storage
    chrome.storage.local.get(['countryCache'], (data) => {
      if (data.countryCache) {
        Object.assign(userCountryCache, data.countryCache);
        console.log(`[FeedFilter] Loaded ${Object.keys(data.countryCache).length} cached user locations`);
      }
    });

    console.log('[FeedFilter] Twitter/X filter initialized', {
      enabled: isEnabled,
      politicalKeywords: settings?.politicalKeywords?.length || 0,
      blockedCountries: settings?.blockedCountries?.length || 0,
      whitelistKeywords: settings?.whitelistKeywords?.length || 0
    });

    // Initial processing
    setTimeout(() => {
      processAllTweets();
      startObserver();
    }, 1000);

    // Periodic re-scan
    setInterval(() => {
      if (isEnabled) processAllTweets();
    }, 3000);

    // Periodically save country cache to storage
    setInterval(() => {
      const cacheToSave = {};
      for (const [handle, entry] of Object.entries(userCountryCache)) {
        if (entry.checked) {
          cacheToSave[handle] = entry;
        }
      }
      if (Object.keys(cacheToSave).length > 0) {
        chrome.storage.local.set({ countryCache: cacheToSave });
      }
    }, 30000);
  }

  // Wait for DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
