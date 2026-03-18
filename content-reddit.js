// content-reddit.js — Reddit content filtering
// Handles: political keyword filtering on Reddit feeds

(function () {
  'use strict';

  let settings = null;
  let isEnabled = true;
  let debugMode = false;
  const processedElements = new WeakSet();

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

  // Listen for real-time settings changes
  chrome.storage.onChanged.addListener((changes) => {
    for (const key of Object.keys(changes)) {
      if (settings) settings[key] = changes[key].newValue;
    }
    if (changes.enabled) isEnabled = changes.enabled.newValue;
    if (changes.debugMode !== undefined) {
      debugMode = changes.debugMode.newValue === true;
      document.querySelectorAll('[data-feedfilter-hidden="true"]').forEach((el) => {
        if (debugMode) {
          el.setAttribute('data-feedfilter-debug', 'true');
        } else {
          el.removeAttribute('data-feedfilter-debug');
        }
      });
    }

    if (changes.enabled || changes.politicalFilterEnabled ||
        changes.politicalKeywords || changes.whitelistKeywords) {
      reprocessAll();
    }
  });

  // ── Keyword matching ──
  function normalizeText(text) {
    return text.toLowerCase().replace(/['']/g, "'").replace(/\s+/g, ' ').trim();
  }

  function textMatchesAnyKeyword(text, keywords) {
    if (!keywords || keywords.length === 0) return false;
    const normalized = normalizeText(text);
    for (const keyword of keywords) {
      const kw = keyword.toLowerCase().trim();
      if (!kw) continue;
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

  // ── Known political subreddits ──
  const POLITICAL_SUBREDDITS = new Set([
    'politics', 'politicalhumor', 'conservative', 'liberal',
    'democrats', 'republican', 'libertarian', 'socialism',
    'anarchism', 'neoliberal', 'stupidpol', 'politicaldiscussion',
    'neutralpolitics', 'uspolitics', 'worldpolitics',
    'the_donald', 'sandersforpresident', 'wayofthebern',
    'enoughtrumpspam', 'marchagainsttrump', 'resist',
    'politicalcompassmemes', 'toiletpaperusa',
    'therightcantmeme', 'theleftcantmeme',
    'centrist', 'moderatepolitics',
    'whitepeopletwitter', 'blackpeopletwitter',
    'selfawarewolves', 'enlightenedcentrism',
    'leopardsatemyface', 'nottheonion'
  ]);

  // ── Post processing ──
  function processPost(postEl) {
    if (!isEnabled || !settings || processedElements.has(postEl)) return;
    processedElements.add(postEl);

    if (settings.politicalFilterEnabled === false) return;

    const postText = postEl.innerText || '';
    const previewText = postText.substring(0, 120).replace(/\n/g, ' ').trim();
    if (!postText.trim()) return;

    // Skip if whitelisted
    if (isWhitelisted(postText)) {
      unhideElement(postEl);
      return;
    }

    // Check subreddit name
    let subredditName = null;
    const subredditLink = postEl.querySelector('a[href*="/r/"]');
    if (subredditLink) {
      const href = subredditLink.getAttribute('href') || '';
      const subMatch = href.match(/\/r\/([^/]+)/);
      if (subMatch) {
        subredditName = subMatch[1];
        if (POLITICAL_SUBREDDITS.has(subredditName.toLowerCase())) {
          hideElement(postEl, `Subreddit: r/${subredditName}`);
          reportBlocked('political', `r/${subredditName}`, previewText, `Subreddit: r/${subredditName}`);
          return;
        }
      }
    }

    // Check post text for political keywords
    const matchedKeyword = textMatchesAnyKeyword(postText, settings.politicalKeywords);
    if (matchedKeyword) {
      hideElement(postEl, `Keyword: ${matchedKeyword}`);
      reportBlocked('political', subredditName ? `r/${subredditName}` : 'reddit', previewText, `Keyword: ${matchedKeyword}`);
      return;
    }

    unhideElement(postEl);
  }

  // ── DOM helpers ──
  function hideElement(el, reason) {
    el.setAttribute('data-feedfilter-hidden', 'true');
    el.setAttribute('data-feedfilter-reason', reason || 'filtered');
    if (debugMode) {
      el.setAttribute('data-feedfilter-debug', 'true');
    } else {
      el.removeAttribute('data-feedfilter-debug');
    }
  }

  function unhideElement(el) {
    el.removeAttribute('data-feedfilter-hidden');
    el.removeAttribute('data-feedfilter-reason');
    el.removeAttribute('data-feedfilter-debug');
  }

  function reportBlocked(reason, source, preview, detail) {
    try {
      chrome.runtime.sendMessage({
        type: 'incrementStats',
        reason: reason,
        count: 1
      });
      chrome.runtime.sendMessage({
        type: 'logBlocked',
        site: 'reddit',
        handle: source || 'reddit',
        preview: preview || '',
        reason: reason,
        detail: detail || '',
        timestamp: Date.now()
      });
    } catch (e) { }
  }

  // ── Reddit post selectors ──
  // New Reddit uses shreddit-post elements and div[data-testid="post-container"]
  // Old Reddit uses div.thing
  function getAllPosts() {
    return document.querySelectorAll(
      'shreddit-post, ' +
      'div[data-testid="post-container"], ' +
      'article, ' +
      'div.thing, ' +
      'div[data-click-id="body"]'
    );
  }

  function processAllPosts() {
    if (!isEnabled || !settings) return;
    getAllPosts().forEach((post) => processPost(post));
  }

  function reprocessAll() {
    document.querySelectorAll('[data-feedfilter-hidden]').forEach((el) => {
      processedElements.delete(el);
      unhideElement(el);
    });
    getAllPosts().forEach((post) => processedElements.delete(post));
    processAllPosts();
  }

  // ── MutationObserver ──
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
        startObserver._timeout = setTimeout(() => processAllPosts(), 150);
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  // ── Initialize ──
  async function init() {
    await loadSettings();
    console.log('[FeedFilter] Reddit filter initialized', {
      enabled: isEnabled,
      politicalKeywords: settings?.politicalKeywords?.length || 0,
      whitelistKeywords: settings?.whitelistKeywords?.length || 0
    });

    processAllPosts();
    startObserver();

    setInterval(() => {
      if (isEnabled) processAllPosts();
    }, 3000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
