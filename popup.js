// popup.js — Feed Filter popup logic

document.addEventListener('DOMContentLoaded', () => {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  // Elements
  const masterToggle = $('#masterToggle');
  const politicalToggle = $('#politicalToggle');
  const countryToggle = $('#countryToggle');
  const politicalKeywordsEl = $('#politicalKeywords');
  const blockedCountriesEl = $('#blockedCountries');
  const whitelistKeywordsEl = $('#whitelistKeywords');
  const saveBtn = $('#saveBtn');
  const toast = $('#toast');
  const themeSelector = $('#themeSelector');
  const debugToggle = $('#debugToggle');

  // ── Load settings ──
  chrome.storage.local.get(null, (data) => {
    if (!data || Object.keys(data).length === 0) return;

    masterToggle.checked = data.enabled !== false;
    politicalToggle.checked = data.politicalFilterEnabled !== false;
    countryToggle.checked = data.countryFilterEnabled !== false;

    if (data.politicalKeywords) {
      politicalKeywordsEl.value = data.politicalKeywords.join('\n');
    }
    if (data.blockedCountries) {
      blockedCountriesEl.value = data.blockedCountries.join('\n');
    }
    if (data.whitelistKeywords) {
      whitelistKeywordsEl.value = data.whitelistKeywords.join('\n');
    }

    updateCounts();
    updateStats(data.stats);

    // Load theme
    const theme = data.theme || 'default';
    themeSelector.value = theme;
    applyTheme(theme);

    // Load debug mode
    debugToggle.checked = data.debugMode === true;
  });

  // ── Section collapse toggles ──
  $$('.section-header').forEach((header) => {
    header.addEventListener('click', (e) => {
      // Don't toggle when clicking the checkbox
      if (e.target.closest('.toggle-small')) return;

      const targetId = header.getAttribute('data-toggle');
      const body = $(`#${targetId}`);
      const chevron = header.querySelector('.chevron');

      body.classList.toggle('collapsed');
      if (chevron) {
        chevron.style.transform = body.classList.contains('collapsed')
          ? 'rotate(-90deg)'
          : 'rotate(0deg)';
      }
    });
  });

  // ── Parse textareas ──
  function parseTextarea(el) {
    return el.value
      .split('\n')
      .map(s => s.trim())
      .filter(s => s.length > 0);
  }

  // ── Update keyword counts ──
  function updateCounts() {
    const pCount = parseTextarea(politicalKeywordsEl).length;
    const cCount = parseTextarea(blockedCountriesEl).length;
    const wCount = parseTextarea(whitelistKeywordsEl).length;

    $('#politicalCount').textContent = `${pCount} keyword${pCount !== 1 ? 's' : ''}`;
    $('#countryCount').textContent = `${cCount} countr${cCount !== 1 ? 'ies' : 'y'}`;
    $('#whitelistCount').textContent = `${wCount} keyword${wCount !== 1 ? 's' : ''}`;
  }

  // ── Update stats display ──
  function updateStats(stats) {
    if (!stats) return;
    $('#statTotal').textContent = formatNumber(stats.totalBlocked || 0);
    $('#statPolitical').textContent = formatNumber(stats.politicalBlocked || 0);
    $('#statCountry').textContent = formatNumber(stats.countryBlocked || 0);
  }

  function formatNumber(n) {
    if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
    if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
    return n.toString();
  }

  // ── Count updates on textarea input ──
  politicalKeywordsEl.addEventListener('input', updateCounts);
  blockedCountriesEl.addEventListener('input', updateCounts);
  whitelistKeywordsEl.addEventListener('input', updateCounts);

  // ── Sort buttons ──
  $('#sortPolitical').addEventListener('click', () => {
    const keywords = parseTextarea(politicalKeywordsEl);
    keywords.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    politicalKeywordsEl.value = keywords.join('\n');
  });

  $('#sortCountries').addEventListener('click', () => {
    const countries = parseTextarea(blockedCountriesEl);
    countries.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    blockedCountriesEl.value = countries.join('\n');
  });

  $('#sortWhitelist').addEventListener('click', () => {
    const keywords = parseTextarea(whitelistKeywordsEl);
    keywords.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    whitelistKeywordsEl.value = keywords.join('\n');
  });

  // ── Save ──
  saveBtn.addEventListener('click', () => {
    const newSettings = {
      enabled: masterToggle.checked,
      politicalFilterEnabled: politicalToggle.checked,
      countryFilterEnabled: countryToggle.checked,
      politicalKeywords: parseTextarea(politicalKeywordsEl),
      blockedCountries: parseTextarea(blockedCountriesEl),
      whitelistKeywords: parseTextarea(whitelistKeywordsEl)
    };

    chrome.storage.local.set(newSettings, () => {
      showToast('Settings saved!');
      updateCounts();
    });
  });

  // ── Master toggle instant save ──
  masterToggle.addEventListener('change', () => {
    chrome.storage.local.set({ enabled: masterToggle.checked });
    showToast(masterToggle.checked ? 'Filter enabled' : 'Filter disabled');
  });

  politicalToggle.addEventListener('change', () => {
    chrome.storage.local.set({ politicalFilterEnabled: politicalToggle.checked });
  });

  countryToggle.addEventListener('change', () => {
    chrome.storage.local.set({ countryFilterEnabled: countryToggle.checked });
  });

  // ── Theme selector ──
  function applyTheme(theme) {
    document.body.className = '';
    document.body.classList.add(`theme-${theme}`);
  }

  themeSelector.addEventListener('change', () => {
    const theme = themeSelector.value;
    applyTheme(theme);
    chrome.storage.local.set({ theme });
    showToast(`Theme: ${themeSelector.options[themeSelector.selectedIndex].text}`);
  });

  // ── Debug toggle ──
  debugToggle.addEventListener('change', () => {
    chrome.storage.local.set({ debugMode: debugToggle.checked });
    showToast(debugToggle.checked ? 'Debug mode ON — filtered items shown faded' : 'Debug mode OFF');
  });

  // ── Reset stats ──
  $('#resetStats').addEventListener('click', () => {
    const emptyStats = {
      totalBlocked: 0,
      politicalBlocked: 0,
      countryBlocked: 0,
      sessionBlocked: 0
    };
    chrome.storage.local.set({ stats: emptyStats }, () => {
      updateStats(emptyStats);
      showToast('Stats reset');
    });
  });

  // ── Reset all to defaults ──
  $('#resetDefaults').addEventListener('click', () => {
    if (!confirm('Reset all settings to defaults? This will erase your customizations.')) return;
    chrome.storage.local.clear(() => {
      // Re-trigger install defaults
      chrome.runtime.sendMessage({ type: 'getSettings' }, (data) => {
        location.reload();
      });
      showToast('Settings reset to defaults');
      // Reload popup
      setTimeout(() => location.reload(), 500);
    });
  });

  // ── Toast ──
  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => toast.classList.remove('show'), 2000);
  }

  // ── Blocked Log ──
  function loadBlockedLog() {
    chrome.runtime.sendMessage({ type: 'getBlockedLog' }, (log) => {
      if (chrome.runtime.lastError) return;
      renderBlockedLog(log || []);
    });
  }

  function renderBlockedLog(log) {
    const container = $('#blockedLogList');
    const badge = $('#logCountBadge');

    badge.textContent = log.length;

    if (!log || log.length === 0) {
      container.innerHTML = '<p class="section-desc" style="text-align:center;">No blocked items yet.</p>';
      return;
    }

    const html = log.slice(0, 100).map((item) => {
      const siteIcon = item.site === 'twitter' ? '𝕏' : '🔴';
      const timeAgo = getTimeAgo(item.timestamp);
      const reasonClass = item.reason === 'country' ? 'country' : '';
      const preview = escapeHtml(item.preview || '');
      const handle = escapeHtml(item.handle || '');
      const detail = escapeHtml(item.detail || '');

      return `
        <div class="log-item">
          <div class="log-item-top">
            <span class="log-item-source"><span class="log-site-icon">${siteIcon}</span>@${handle}</span>
            <span class="log-item-time">${timeAgo}</span>
          </div>
          <div class="log-item-preview">${preview}</div>
          <div class="log-item-reason ${reasonClass}">${detail}</div>
        </div>
      `;
    }).join('');

    container.innerHTML = html;
  }

  function getTimeAgo(timestamp) {
    const diff = Date.now() - timestamp;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // Clear log button
  $('#clearLog').addEventListener('click', (e) => {
    e.stopPropagation(); // Don't toggle section
    chrome.runtime.sendMessage({ type: 'clearBlockedLog' }, () => {
      renderBlockedLog([]);
      showToast('Log cleared');
    });
  });

  // Load log initially
  loadBlockedLog();

  // Refresh stats + log every 2 seconds while popup is open
  setInterval(() => {
    chrome.storage.local.get(['stats'], (data) => {
      updateStats(data.stats);
    });
    loadBlockedLog();
  }, 2000);
});

