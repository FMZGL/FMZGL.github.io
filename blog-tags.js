(function () {
  'use strict';

  var root = document.getElementById('blog-hub');
  var dataEl = document.getElementById('blog-catalog-data');
  if (!root || !dataEl) return;

  var catalog;
  try {
    catalog = JSON.parse(dataEl.textContent || '{}');
  } catch (err) {
    return;
  }

  var posts = Array.isArray(catalog.posts) ? catalog.posts : [];
  var tags = Array.isArray(catalog.tags) ? catalog.tags : [];
  var untagged = Array.isArray(catalog.untagged) ? catalog.untagged : [];
  var UNTAGGED_KEY = '__untagged__';

  // DOM refs
  var mainHeader = root.querySelector('[data-bt-main-header]');
  var gridView = root.querySelector('[data-bt-view="grid"]');
  var focusView = root.querySelector('[data-bt-view="focus"]');
  var allView = root.querySelector('[data-bt-view="all"]');
  var searchView = root.querySelector('[data-bt-view="search"]');

  var segButtons = root.querySelectorAll('[data-bt-mode]');
  var globalSearchInput = root.querySelector('[data-bt-global-search]');
  var globalSearchClear = root.querySelector('[data-bt-global-clear]');
  var globalSearchKbd = root.querySelector('[data-bt-global-kbd]');

  var focusSearchInput = root.querySelector('[data-bt-focus-search]');
  var focusSearchClear = root.querySelector('[data-bt-focus-clear]');
  var focusSearchKbd = root.querySelector('[data-bt-focus-kbd]');
  var focusPillStrip = root.querySelector('[data-bt-pill-strip]');
  var focusTitle = root.querySelector('[data-bt-focus-title]');
  var focusBadge = root.querySelector('[data-bt-focus-badge]');
  var focusMeta = root.querySelector('[data-bt-focus-meta]');
  var focusAccentBar = root.querySelector('[data-bt-focus-accent]');
  var focusList = root.querySelector('[data-bt-focus-list]');
  var focusSearchStatus = root.querySelector('[data-bt-focus-status]');
  var focusSortBtn = root.querySelector('[data-bt-focus-sort]');

  var allList = root.querySelector('[data-bt-all-list]');
  var allCount = root.querySelector('[data-bt-all-count]');
  var allSortBtn = root.querySelector('[data-bt-all-sort]');

  var searchStatus = root.querySelector('[data-bt-search-status]');
  var searchList = root.querySelector('[data-bt-search-list]');

  var state = {
    view: 'grid', // 'grid' | 'focus' | 'all'
    activeTag: null,
    sortDesc: true,
    globalQuery: '',
    focusQuery: ''
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function highlightText(text, query) {
    var safe = escapeHtml(text);
    var q = (query || '').trim();
    if (!q) return safe;
    try {
      var re = new RegExp('(' + escapeRegExp(q) + ')', 'gi');
      return safe.replace(re, '<mark class="bt-mark">$1</mark>');
    } catch (e) {
      return safe;
    }
  }

  function findTagMeta(tagName) {
    if (tagName === UNTAGGED_KEY) {
      return {
        name: '未分类',
        key: UNTAGGED_KEY,
        color: '#64748b',
        count: untagged.length,
        latestDate: untagged.length ? untagged[0].date : '',
        posts: untagged
      };
    }
    for (var i = 0; i < tags.length; i++) {
      if (tags[i].name === tagName) return tags[i];
    }
    return null;
  }

  function sortPosts(list, desc) {
    return list.slice().sort(function (a, b) {
      return desc ? b.ts - a.ts : a.ts - b.ts;
    });
  }

  function matchesPost(post, query) {
    var q = query.trim().toLowerCase();
    if (!q) return true;
    if (post.title.toLowerCase().indexOf(q) !== -1) return true;
    if (post.date.toLowerCase().indexOf(q) !== -1) return true;
    if (Array.isArray(post.tags)) {
      for (var i = 0; i < post.tags.length; i++) {
        if (post.tags[i].toLowerCase().indexOf(q) !== -1) return true;
      }
    }
    return false;
  }

  function triggerEnterAnimation(el) {
    if (!el) return;
    el.classList.remove('is-entering');
    // Force reflow so transition replays cleanly
    void el.offsetWidth;
    el.classList.add('is-entering');
  }

  function renderArticleRows(container, list, options) {
    options = options || {};
    var query = options.query || '';
    var showTags = Boolean(options.showTags);

    if (!list.length) {
      container.innerHTML =
        '<div class="bt-empty">' +
          '<p class="bt-empty-title">没有找到匹配的文章</p>' +
          '<p class="bt-empty-desc">换个关键词试试，或清除筛选条件查看全部内容。</p>' +
          (options.broadenButtonHtml || '') +
        '</div>';
      return;
    }

    var html = '<div class="bt-article-list">';
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      var delay = Math.min(i * 18, 220);
      var targetAttr = p.external ? ' target="_blank" rel="noopener noreferrer"' : '';
      var tagHtml = '';
      if (showTags) {
        if (p.tags && p.tags.length) {
          for (var t = 0; t < p.tags.length; t++) {
            tagHtml +=
              '<button type="button" class="bt-inline-tag" data-bt-open-tag="' +
              escapeHtml(p.tags[t]) + '">' +
              highlightText(p.tags[t], query) +
              '</button>';
          }
        } else {
          tagHtml =
            '<button type="button" class="bt-inline-tag" data-bt-open-tag="' +
            UNTAGGED_KEY + '">未分类</button>';
        }
      }

      html +=
        '<a class="bt-article-row" href="' + escapeHtml(p.url) + '"' + targetAttr +
        ' style="animation-delay:' + delay + 'ms">' +
          '<div class="bt-article-main">' +
            '<span class="bt-article-date">' + escapeHtml(p.date) + '</span>' +
            '<div class="bt-article-title-wrap">' +
              '<span class="bt-article-title">' + highlightText(p.title, query) + '</span>' +
              tagHtml +
            '</div>' +
          '</div>' +
          '<span class="bt-article-arrow" aria-hidden="true">' +
            '<span class="bt-article-arrow-label">阅读全文</span>' +
            '<span>&rarr;</span>' +
          '</span>' +
        '</a>';
    }
    html += '</div>';
    container.innerHTML = html;
  }

  function renderPillStrip() {
    if (!focusPillStrip) return;
    var html = '';
    for (var i = 0; i < tags.length; i++) {
      var t = tags[i];
      var active = state.activeTag === t.name;
      html +=
        '<button type="button" class="bt-pill' + (active ? ' is-active' : '') + '"' +
        ' data-bt-open-tag="' + escapeHtml(t.name) + '"' +
        ' aria-pressed="' + (active ? 'true' : 'false') + '">' +
          '<span>' + escapeHtml(t.name) + '</span>' +
          '<span class="bt-pill-count">' + t.count + '</span>' +
        '</button>';
    }
    if (untagged.length) {
      var isUntaggedActive = state.activeTag === UNTAGGED_KEY;
      html +=
        '<button type="button" class="bt-pill' + (isUntaggedActive ? ' is-active' : '') + '"' +
        ' data-bt-open-tag="' + UNTAGGED_KEY + '"' +
        ' aria-pressed="' + (isUntaggedActive ? 'true' : 'false') + '">' +
          '<span>未分类</span>' +
          '<span class="bt-pill-count">' + untagged.length + '</span>' +
        '</button>';
    }
    html +=
      '<button type="button" class="bt-pill" data-bt-mode="all">' +
        '<span>全部文章</span>' +
        '<span class="bt-pill-count">' + posts.length + '</span>' +
      '</button>';
    focusPillStrip.innerHTML = html;

    // Ensure active pill is gently scrolled into view
    var activePill = focusPillStrip.querySelector('.bt-pill.is-active');
    if (activePill && typeof activePill.scrollIntoView === 'function') {
      activePill.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }

  function updateSortLabels() {
    var label = state.sortDesc ? '最新优先 ↓' : '最早优先 ↑';
    if (focusSortBtn) focusSortBtn.textContent = label;
    if (allSortBtn) allSortBtn.textContent = label;
  }

  function syncSearchControls() {
    var hasGlobal = state.globalQuery.trim().length > 0;
    if (globalSearchClear) globalSearchClear.hidden = !hasGlobal;
    if (globalSearchKbd) globalSearchKbd.hidden = hasGlobal;

    var hasFocus = state.focusQuery.trim().length > 0;
    if (focusSearchClear) focusSearchClear.hidden = !hasFocus;
    if (focusSearchKbd) focusSearchKbd.hidden = hasFocus;
  }

  function renderFocusView(animate) {
    var meta = findTagMeta(state.activeTag);
    if (!meta) {
      setView('grid', null, false);
      return;
    }

    renderPillStrip();
    updateSortLabels();

    if (focusTitle) focusTitle.textContent = meta.name;
    if (focusBadge) focusBadge.textContent = meta.count + ' 篇文章';
    if (focusMeta) {
      var hashLabel = meta.key === UNTAGGED_KEY ? '/blog/#tag=未分类' : '/blog/#tag=' + meta.name;
      focusMeta.textContent =
        (meta.latestDate ? '最近更新：' + meta.latestDate + '  ·  ' : '') +
        hashLabel;
    }
    if (focusAccentBar && meta.color) {
      focusAccentBar.style.background = meta.color;
    }
    if (focusSearchInput) {
      focusSearchInput.placeholder = '在「' + meta.name + '」中筛选...';
    }

    var sorted = sortPosts(meta.posts, state.sortDesc);
    var q = state.focusQuery.trim();
    var filtered = q ? sorted.filter(function (p) { return matchesPost(p, q); }) : sorted;

    if (focusSearchStatus) {
      if (q) {
        focusSearchStatus.hidden = false;
        focusSearchStatus.innerHTML =
          '<span>在「' + escapeHtml(meta.name) + '」中找到 <strong>' + filtered.length + '</strong> 篇匹配文章</span>' +
          '<button type="button" class="bt-broaden-btn" data-bt-broaden-search>在全部 ' + posts.length + ' 篇文章中搜索「' + escapeHtml(q) + '」</button>';
      } else {
        focusSearchStatus.hidden = true;
        focusSearchStatus.innerHTML = '';
      }
    }

    var broadenHtml = q
      ? '<button type="button" class="bt-broaden-btn" data-bt-broaden-search>在全部 ' + posts.length + ' 篇文章中搜索「' + escapeHtml(q) + '」</button>'
      : '';

    renderArticleRows(focusList, filtered, {
      query: q,
      showTags: false,
      broadenButtonHtml: broadenHtml
    });

    if (animate) triggerEnterAnimation(focusView);
  }

  function renderAllView(animate) {
    updateSortLabels();
    var sorted = sortPosts(posts, state.sortDesc);
    if (allCount) {
      allCount.textContent = '共 ' + sorted.length + ' 篇文章 · 点击标签胶囊可进入对应专题';
    }
    renderArticleRows(allList, sorted, { showTags: true });
    if (animate) triggerEnterAnimation(allView);
  }

  function renderGlobalSearch() {
    var q = state.globalQuery.trim();
    var sorted = sortPosts(posts, state.sortDesc);
    var matched = sorted.filter(function (p) { return matchesPost(p, q); });
    if (searchStatus) {
      searchStatus.innerHTML =
        '<span>关键词「<strong>' + escapeHtml(q) + '</strong>」共匹配到 <strong>' + matched.length + '</strong> 篇文章</span>' +
        '<button type="button" class="bt-broaden-btn" data-bt-clear-global-search>清除搜索</button>';
    }
    renderArticleRows(searchList, matched, { query: q, showTags: true });
  }

  function updateHash(view, tagName) {
    var targetHash = '';
    if (view === 'focus' && tagName) {
      var hashTag = tagName === UNTAGGED_KEY ? '未分类' : tagName;
      targetHash = '#tag=' + encodeURIComponent(hashTag);
    } else if (view === 'all') {
      targetHash = '#view=all';
    }

    if (window.location.hash !== targetHash) {
      var nextUrl = window.location.pathname + window.location.search + targetHash;
      if (window.history && window.history.pushState) {
        window.history.pushState({ view: view, tag: tagName }, '', nextUrl);
      } else {
        window.location.hash = targetHash;
      }
    }
  }

  function render(animate) {
    syncSearchControls();

    var isGlobalSearching = state.view !== 'focus' && state.globalQuery.trim().length > 0;

    // Header visibility: Focus view uses its own clean toolbar
    if (mainHeader) mainHeader.hidden = state.view === 'focus';

    // Segmented control active state
    for (var i = 0; i < segButtons.length; i++) {
      var btn = segButtons[i];
      var isAct = !isGlobalSearching && btn.getAttribute('data-bt-mode') === state.view;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    }

    gridView.hidden = !(state.view === 'grid' && !isGlobalSearching);
    allView.hidden = !(state.view === 'all' && !isGlobalSearching);
    searchView.hidden = !isGlobalSearching;
    focusView.hidden = state.view !== 'focus';

    if (isGlobalSearching) {
      renderGlobalSearch();
      if (animate) triggerEnterAnimation(searchView);
    } else if (state.view === 'focus') {
      renderFocusView(animate);
    } else if (state.view === 'all') {
      renderAllView(animate);
    } else if (animate) {
      triggerEnterAnimation(gridView);
    }
  }

  function setView(nextView, tagName, pushHistory) {
    state.view = nextView;
    state.activeTag = nextView === 'focus' ? tagName : null;

    if (nextView === 'focus') {
      state.focusQuery = '';
      if (focusSearchInput) focusSearchInput.value = '';
    }

    if (pushHistory !== false) {
      updateHash(nextView, state.activeTag);
    }

    render(true);
    // Smoothly ensure top of blog hub is visible when navigating between views
    var rect = root.getBoundingClientRect();
    if (rect.top < 0) {
      window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - 72), behavior: 'smooth' });
    }
  }

  function applyFromHash(animate) {
    var raw = window.location.hash || '';
    if (raw.indexOf('#tag=') === 0) {
      var decoded = '';
      try {
        decoded = decodeURIComponent(raw.slice(5));
      } catch (e) {
        decoded = raw.slice(5);
      }
      if (decoded === '未分类' && untagged.length) {
        state.view = 'focus';
        state.activeTag = UNTAGGED_KEY;
        state.focusQuery = '';
        if (focusSearchInput) focusSearchInput.value = '';
        render(animate);
        return;
      }
      if (findTagMeta(decoded)) {
        state.view = 'focus';
        state.activeTag = decoded;
        state.focusQuery = '';
        if (focusSearchInput) focusSearchInput.value = '';
        render(animate);
        return;
      }
    }
    if (raw === '#view=all') {
      state.view = 'all';
      state.activeTag = null;
      render(animate);
      return;
    }
    state.view = 'grid';
    state.activeTag = null;
    render(animate);
  }

  // Event delegation inside #blog-hub
  root.addEventListener('click', function (e) {
    var target = e.target;
    if (!target || !target.closest) return;

    var openTagBtn = target.closest('[data-bt-open-tag]');
    if (openTagBtn) {
      e.preventDefault();
      e.stopPropagation();
      var tag = openTagBtn.getAttribute('data-bt-open-tag');
      state.globalQuery = '';
      if (globalSearchInput) globalSearchInput.value = '';
      setView('focus', tag, true);
      return;
    }

    var modeBtn = target.closest('[data-bt-mode]');
    if (modeBtn) {
      e.preventDefault();
      var mode = modeBtn.getAttribute('data-bt-mode');
      state.globalQuery = '';
      if (globalSearchInput) globalSearchInput.value = '';
      setView(mode === 'all' ? 'all' : 'grid', null, true);
      return;
    }

    var backBtn = target.closest('[data-bt-back]');
    if (backBtn) {
      e.preventDefault();
      setView('grid', null, true);
      return;
    }

    if (target.closest('[data-bt-focus-sort]') || target.closest('[data-bt-all-sort]')) {
      e.preventDefault();
      state.sortDesc = !state.sortDesc;
      render(false);
      return;
    }

    if (target.closest('[data-bt-global-clear]') || target.closest('[data-bt-clear-global-search]')) {
      e.preventDefault();
      state.globalQuery = '';
      if (globalSearchInput) {
        globalSearchInput.value = '';
        globalSearchInput.focus();
      }
      render(false);
      return;
    }

    if (target.closest('[data-bt-focus-clear]')) {
      e.preventDefault();
      state.focusQuery = '';
      if (focusSearchInput) {
        focusSearchInput.value = '';
        focusSearchInput.focus();
      }
      render(false);
      return;
    }

    if (target.closest('[data-bt-broaden-search]')) {
      e.preventDefault();
      var q = state.focusQuery.trim();
      state.globalQuery = q;
      state.focusQuery = '';
      if (focusSearchInput) focusSearchInput.value = '';
      if (globalSearchInput) globalSearchInput.value = q;
      setView('grid', null, true);
      return;
    }
  });

  if (globalSearchInput) {
    globalSearchInput.addEventListener('input', function () {
      state.globalQuery = globalSearchInput.value;
      render(false);
    });
  }

  if (focusSearchInput) {
    focusSearchInput.addEventListener('input', function () {
      state.focusQuery = focusSearchInput.value;
      render(false);
    });
  }

  // Keyboard shortcuts: Cmd/Ctrl+K or '/' focuses active search, Escape clears/returns
  document.addEventListener('keydown', function (e) {
    var activeEl = document.activeElement;
    var isInputFocused = activeEl && (
      activeEl.tagName === 'INPUT' ||
      activeEl.tagName === 'TEXTAREA' ||
      activeEl.isContentEditable
    );

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      var input = state.view === 'focus' ? focusSearchInput : globalSearchInput;
      if (input) {
        input.focus();
        input.select();
      }
      return;
    }

    if (e.key === '/' && !isInputFocused && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      var targetInput = state.view === 'focus' ? focusSearchInput : globalSearchInput;
      if (targetInput) targetInput.focus();
      return;
    }

    if (e.key === 'Escape') {
      if (state.view === 'focus') {
        if (state.focusQuery.trim()) {
          state.focusQuery = '';
          if (focusSearchInput) focusSearchInput.value = '';
          render(false);
        } else {
          setView('grid', null, true);
        }
      } else if (state.globalQuery.trim()) {
        state.globalQuery = '';
        if (globalSearchInput) {
          globalSearchInput.value = '';
          globalSearchInput.blur();
        }
        render(false);
      }
    }
  });

  window.addEventListener('popstate', function () {
    applyFromHash(true);
  });

  window.addEventListener('hashchange', function () {
    applyFromHash(true);
  });

  // Initial sync from URL hash (without flashing grid if no hash)
  if (window.location.hash) {
    applyFromHash(false);
  } else {
    syncSearchControls();
  }
})();
