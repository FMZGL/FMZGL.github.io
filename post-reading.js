(function () {
  'use strict';

  var shell = document.getElementById('pr-shell');
  var prose = document.getElementById('pr-prose');
  if (!shell || !prose) return;

  var progressFill = document.getElementById('pr-progress-fill');
  var tocAside = document.getElementById('pr-toc-aside');
  var tocNav = document.getElementById('pr-toc-nav');
  var tocPercent = document.getElementById('pr-toc-percent');
  var tocBar = document.getElementById('pr-toc-bar');
  var mobileToc = document.getElementById('pr-mobile-toc');
  var mobileTocNav = document.getElementById('pr-mobile-toc-nav');
  var copyLinkBtn = document.getElementById('pr-copy-link');
  var backTopBtn = document.getElementById('pr-back-top');

  function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        resolve();
      } catch (err) {
        reject(err);
      } finally {
        document.body.removeChild(ta);
      }
    });
  }

  // 1. Wrap Markdown tables (excluding Hexo figure.highlight code tables)
  function enhanceTables() {
    var tables = prose.querySelectorAll('table');
    for (var i = 0; i < tables.length; i++) {
      var tbl = tables[i];
      if (tbl.closest('figure.highlight') || tbl.closest('.pr-table-wrap')) continue;
      var wrap = document.createElement('div');
      wrap.className = 'pr-table-wrap';
      tbl.parentNode.insertBefore(wrap, tbl);
      wrap.appendChild(tbl);
    }
  }

  // 2. Enhance Code Blocks with Mac header + language + Copy button
  function createCodeHeader(lang, getCodeText) {
    var header = document.createElement('div');
    header.className = 'pr-code-header';

    var left = document.createElement('div');
    left.className = 'pr-code-header-left';

    var dots = document.createElement('span');
    dots.className = 'pr-code-dots';
    dots.setAttribute('aria-hidden', 'true');
    dots.innerHTML = '<span></span><span></span><span></span>';

    var langEl = document.createElement('span');
    langEl.className = 'pr-code-lang';
    langEl.textContent = lang || 'code';

    left.appendChild(dots);
    left.appendChild(langEl);

    var copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'pr-code-copy';
    copyBtn.textContent = '复制代码';

    var timer = null;
    copyBtn.addEventListener('click', function () {
      var raw = getCodeText();
      copyToClipboard(raw).then(function () {
        copyBtn.textContent = '已复制 ✓';
        copyBtn.classList.add('is-copied');
        clearTimeout(timer);
        timer = setTimeout(function () {
          copyBtn.textContent = '复制代码';
          copyBtn.classList.remove('is-copied');
        }, 1800);
      }).catch(function () {
        copyBtn.textContent = '复制失败';
      });
    });

    header.appendChild(left);
    header.appendChild(copyBtn);
    return header;
  }

  function enhanceCodeBlocks() {
    // Hexo highlight figures
    var figures = prose.querySelectorAll('figure.highlight');
    for (var i = 0; i < figures.length; i++) {
      var fig = figures[i];
      if (fig.querySelector('.pr-code-header')) continue;

      var lang = 'text';
      for (var c = 0; c < fig.classList.length; c++) {
        var cls = fig.classList[c];
        if (cls !== 'highlight' && cls !== 'plain') {
          lang = cls;
          break;
        }
      }

      var table = fig.querySelector('table');
      if (table) {
        var scrollWrap = document.createElement('div');
        scrollWrap.className = 'pr-code-scroll';
        fig.insertBefore(scrollWrap, table);
        scrollWrap.appendChild(table);
      }

      (function (targetFig, detectedLang) {
        var hdr = createCodeHeader(detectedLang, function () {
          var codeCell = targetFig.querySelector('td.code pre') || targetFig.querySelector('td.code') || targetFig;
          return codeCell.innerText || codeCell.textContent || '';
        });
        targetFig.insertBefore(hdr, targetFig.firstChild);
      })(fig, lang);
    }

    // Standalone <pre> blocks (skip Mermaid diagrams and anything inside figure.highlight)
    var pres = prose.querySelectorAll('pre');
    for (var j = 0; j < pres.length; j++) {
      var pre = pres[j];
      if (
        pre.closest('figure.highlight') ||
        pre.closest('.pr-code-box') ||
        pre.classList.contains('mermaid') ||
        pre.querySelector('code.mermaid')
      ) {
        continue;
      }
      var box = document.createElement('div');
      box.className = 'pr-code-box';
      pre.parentNode.insertBefore(box, pre);

      var codeEl = pre.querySelector('code');
      var preLang = 'code';
      if (codeEl && codeEl.className) {
        var match = codeEl.className.match(/language-([\w-]+)/i);
        if (match) preLang = match[1];
      }

      (function (targetPre, detectedLang) {
        box.appendChild(createCodeHeader(detectedLang, function () {
          return targetPre.innerText || targetPre.textContent || '';
        }));
      })(pre, preLang);

      box.appendChild(pre);
    }
  }

  // 3. Build Desktop Sticky TOC & Mobile Collapsible TOC from H2 / H3
  var headings = [];
  var desktopLinks = [];

  function buildToc() {
    var nodes = prose.querySelectorAll('h2, h3');
    if (nodes.length < 2) {
      shell.classList.add('pr-no-toc');
      if (tocAside) tocAside.hidden = true;
      if (mobileToc) mobileToc.hidden = true;
      return;
    }

    var usedIds = {};
    headings = [];
    for (var i = 0; i < nodes.length; i++) {
      var h = nodes[i];
      var text = (h.textContent || '').trim();
      if (!text) continue;
      if (!h.id) {
        var base = 'section-' + (i + 1);
        h.id = usedIds[base] ? base + '-' + i : base;
      }
      usedIds[h.id] = true;
      headings.push({
        el: h,
        id: h.id,
        text: text,
        isSub: h.tagName.toLowerCase() === 'h3'
      });
    }

    if (headings.length < 2) {
      shell.classList.add('pr-no-toc');
      if (tocAside) tocAside.hidden = true;
      if (mobileToc) mobileToc.hidden = true;
      return;
    }

    shell.classList.remove('pr-no-toc');
    if (tocAside) tocAside.hidden = false;
    if (mobileToc) {
      mobileToc.hidden = false;
      mobileToc.classList.add('has-headings');
    }

    var deskFrag = document.createDocumentFragment();
    var mobFrag = document.createDocumentFragment();
    desktopLinks = [];

    for (var k = 0; k < headings.length; k++) {
      var item = headings[k];

      var dLink = document.createElement('a');
      dLink.className = 'pr-toc-link' + (item.isSub ? ' is-sub' : '');
      dLink.href = '#' + item.id;
      dLink.textContent = item.text;
      dLink.setAttribute('data-pr-toc-id', item.id);
      deskFrag.appendChild(dLink);
      desktopLinks.push(dLink);

      var mLink = document.createElement('a');
      mLink.className = 'pr-toc-link' + (item.isSub ? ' is-sub' : '');
      mLink.href = '#' + item.id;
      mLink.textContent = item.text;
      mLink.addEventListener('click', function () {
        if (mobileToc) mobileToc.removeAttribute('open');
      });
      mobFrag.appendChild(mLink);
    }

    if (tocNav) tocNav.appendChild(deskFrag);
    if (mobileTocNav) mobileTocNav.appendChild(mobFrag);
  }

  // 4. Scroll Progress + Active TOC Highlight
  var ticking = false;

  function getScrollContainer() {
    var docEl = document.documentElement;
    var body = document.body;
    if (body && body.scrollHeight > body.clientHeight + 2 && window.getComputedStyle(body).overflowY === 'auto') {
      return body;
    }
    return docEl;
  }

  function updateReadingState() {
    ticking = false;
    var container = getScrollContainer();
    var isBodyScroll = container === document.body;
    var scrollTop = isBodyScroll
      ? container.scrollTop
      : (window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0);
    var viewportHeight = isBodyScroll ? container.clientHeight : window.innerHeight;
    var totalScrollable = container.scrollHeight - viewportHeight;

    var pct = 0;
    if (totalScrollable > 0) {
      pct = Math.min(100, Math.max(0, Math.round((scrollTop / totalScrollable) * 100)));
    } else {
      pct = 100;
    }

    if (progressFill) progressFill.style.width = pct + '%';
    if (tocBar) tocBar.style.width = pct + '%';
    if (tocPercent) tocPercent.textContent = '已阅读 ' + pct + '%';

    if (headings.length && desktopLinks.length) {
      var activeIndex = 0;
      var offset = 120;
      for (var i = 0; i < headings.length; i++) {
        var top = headings[i].el.getBoundingClientRect().top;
        if (top <= offset) {
          activeIndex = i;
        } else {
          break;
        }
      }
      if (pct >= 99) {
        activeIndex = headings.length - 1;
      }
      for (var j = 0; j < desktopLinks.length; j++) {
        desktopLinks[j].classList.toggle('is-active', j === activeIndex);
      }
    }
  }

  function onScroll() {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(updateReadingState);
    }
  }

  // 5. Copy Link & Back to Top actions
  if (copyLinkBtn) {
    var copyTimer = null;
    copyLinkBtn.addEventListener('click', function () {
      var label = copyLinkBtn.querySelector('[data-pr-copy-label]');
      copyToClipboard(window.location.href).then(function () {
        copyLinkBtn.classList.add('is-copied');
        if (label) label.textContent = '已复制链接 ✓';
        clearTimeout(copyTimer);
        copyTimer = setTimeout(function () {
          copyLinkBtn.classList.remove('is-copied');
          if (label) label.textContent = '复制文章链接';
        }, 1800);
      });
    });
  }

  if (backTopBtn) {
    backTopBtn.addEventListener('click', function () {
      var container = getScrollContainer();
      if (container === document.body && container.scrollTo) {
        container.scrollTo({ top: 0, behavior: 'smooth' });
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // Mobile TOC summary toggle label
  if (mobileToc) {
    var chev = mobileToc.querySelector('.pr-mobile-toc-chevron');
    mobileToc.addEventListener('toggle', function () {
      if (chev) chev.textContent = mobileToc.open ? '收起 ↑' : '展开 ↓';
    });
  }

  enhanceTables();
  enhanceCodeBlocks();
  buildToc();
  updateReadingState();

  window.addEventListener('scroll', onScroll, { passive: true });
  document.body.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  window.addEventListener('load', updateReadingState);
})();
