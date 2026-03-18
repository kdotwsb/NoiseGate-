// background.js — Service worker for Feed Filter extension

const DEFAULT_SETTINGS = {
  enabled: true,
  politicalFilterEnabled: true,
  countryFilterEnabled: true,

  politicalKeywords: [
    // US Politics
    "trump", "biden", "democrat", "republican", "congress", "senate",
    "election", "political", "politician", "politics", "liberal",
    "conservative", "gop", "maga", "legislation", "partisan",
    "gubernatorial", "campaign", "ballot", "voter", "impeach",
    "filibuster", "lobby", "caucus", "bipartisan",
    // Hot-button issues
    "roe v wade", "abortion law", "gun control", "second amendment",
    "protest", "activist", "socialism", "fascism", "far-right",
    "far-left", "woke", "anti-woke", "culture war", "deep state",
    "insurrection", "indictment", "supreme court nomination",
    "executive order", "electoral college", "gerrymandering",
    "voter suppression", "january 6", "j6", "capitol riot",
    // International political
    "geopolitics", "sanctions", "nato expansion", "war crimes",
    "refugee crisis", "asylum seeker", "deportation",
    "immigration policy", "border wall", "border crisis",
    // General political noise
    "left wing", "right wing", "marxist", "communist", 
    "authoritarian", "dictator", "regime", "propaganda",
    "disinformation", "misinformation", "fact check",
    "politically", "partisan hack", "political debate"
  ],

  blockedCountries: [
    "India", "Pakistan", "Bangladesh", "Nigeria",
    "Philippines", "Indonesia"
  ],

  whitelistKeywords: [
    // Finance & Markets
    "stock", "trading", "earnings", "dividend", "ETF", "futures",
    "forex", "crypto", "bitcoin", "ethereum", "solana",
    "market cap", "bull", "bear", "rally", "recession",
    "inflation", "interest rate", "fed", "FOMC", "GDP",
    "S&P 500", "nasdaq", "dow jones", "treasury", "yield",
    "IPO", "merger", "acquisition", "revenue", "profit",
    "portfolio", "hedge fund", "index fund", "mutual fund",
    // AI & Tech
    "artificial intelligence", "machine learning", "deep learning",
    "neural network", "GPT", "LLM", "chatbot", "transformer",
    "diffusion model", "stable diffusion", "midjourney",
    "computer vision", "NLP", "reinforcement learning",
    "AGI", "open source", "API", "cloud computing",
    "startup", "venture capital", "SaaS", "fintech"
  ],

  stats: {
    totalBlocked: 0,
    politicalBlocked: 0,
    countryBlocked: 0,
    sessionBlocked: 0
  }
};

// Initialize defaults on install
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    chrome.storage.local.set(DEFAULT_SETTINGS, () => {
      console.log('[FeedFilter] Default settings initialized');
    });
  } else if (details.reason === 'update') {
    // Merge new defaults without overwriting user customizations
    chrome.storage.local.get(null, (existing) => {
      const merged = { ...DEFAULT_SETTINGS, ...existing };
      // Ensure new keyword arrays are merged if user hasn't customized
      if (!existing.politicalKeywords) merged.politicalKeywords = DEFAULT_SETTINGS.politicalKeywords;
      if (!existing.whitelistKeywords) merged.whitelistKeywords = DEFAULT_SETTINGS.whitelistKeywords;
      if (!existing.blockedCountries) merged.blockedCountries = DEFAULT_SETTINGS.blockedCountries;
      chrome.storage.local.set(merged);
    });
  }
});

// Listen for messages from content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'incrementStats') {
    chrome.storage.local.get(['stats'], (data) => {
      const stats = data.stats || DEFAULT_SETTINGS.stats;
      stats.totalBlocked += (message.count || 1);
      if (message.reason === 'political') stats.politicalBlocked += (message.count || 1);
      if (message.reason === 'country') stats.countryBlocked += (message.count || 1);
      stats.sessionBlocked += (message.count || 1);
      chrome.storage.local.set({ stats });
    });
    sendResponse({ ok: true });
  }

  if (message.type === 'getSettings') {
    chrome.storage.local.get(null, (data) => {
      sendResponse(data);
    });
    return true; // Keep message channel open for async response
  }

  if (message.type === 'logBlocked') {
    chrome.storage.local.get(['blockedLog'], (data) => {
      const log = data.blockedLog || [];
      log.unshift({
        site: message.site || 'unknown',
        handle: message.handle || '',
        preview: message.preview || '',
        reason: message.reason || '',
        detail: message.detail || '',
        timestamp: message.timestamp || Date.now()
      });
      // Keep only last 200 entries
      if (log.length > 200) log.length = 200;
      chrome.storage.local.set({ blockedLog: log });
    });
    return false;
  }

  if (message.type === 'getBlockedLog') {
    chrome.storage.local.get(['blockedLog'], (data) => {
      sendResponse(data.blockedLog || []);
    });
    return true;
  }

  if (message.type === 'clearBlockedLog') {
    chrome.storage.local.set({ blockedLog: [] }, () => {
      sendResponse({ ok: true });
    });
    return true;
  }

  if (message.type === 'resetSessionStats') {
    chrome.storage.local.get(['stats'], (data) => {
      const stats = data.stats || DEFAULT_SETTINGS.stats;
      stats.sessionBlocked = 0;
      chrome.storage.local.set({ stats });
      sendResponse({ ok: true });
    });
    return true;
  }
});
