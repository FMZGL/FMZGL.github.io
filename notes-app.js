(function () {
  'use strict';

  var app = document.getElementById('notes-app');
  if (!app) return;

  /* ==========================================================================
     Configuration
     To change the unlock password later, replace PASSWORD_SHA256 with the
     lowercase SHA-256 hex digest of your new password:
       python -c "import hashlib; print(hashlib.sha256(b'YOUR_NEW_PWD').hexdigest())"
     ========================================================================== */
  var PASSWORD_SHA256 = '246965115a3469db7a1ecf5fb1339bceda6c495caee6241744a4bd917a04b4de';
  var LOCAL_DATA_KEY = 'tf_notes_data_v1';
  var SESSION_AUTH_KEY = 'tf_notes_unlocked_v1';
  var GH_CONFIG_KEY = 'tf_notes_gh_config_v1';
  var DATA_URL = '/notes/notes-data.json';

  var DEFAULT_DATA = {
    version: 1,
    updatedAt: todayStr(),
    subjects: [
      {
        id: 'llm-algorithms',
        title: '大模型算法',
        description: 'Transformer 架构、微调对齐与推理加速学习笔记。',
        color: '#4F46E5',
        updatedAt: todayStr(),
        content: '# 第一章 Transformer 架构基础\n\n## 第一节 自注意力机制\n\n开始记录你的大模型算法学习笔记。\n'
      },
      {
        id: 'cyber-security',
        title: '网络安全',
        description: 'Web 安全漏洞、二进制分析与渗透测试学习笔记。',
        color: '#0056B3',
        updatedAt: todayStr(),
        content: '# 第一章 Web 安全基础\n\n## 第一节 常见漏洞概览\n\n开始记录你的网络安全学习笔记。\n'
      }
    ]
  };

  // DOM References
  var progressFill = document.getElementById('nt-progress-fill');
  var hubView = document.getElementById('nt-hub-view');
  var wsView = document.getElementById('nt-workspace-view');
  var hubSubtitle = document.getElementById('nt-hub-subtitle');
  var subjectGrid = document.getElementById('nt-subject-grid');
  var draftBanner = document.getElementById('nt-draft-banner');
  var hubLockBtn = document.getElementById('nt-hub-lock-btn');
  var wsLockBtn = document.getElementById('nt-ws-lock-btn');

  var wsTitle = document.getElementById('nt-ws-title');
  var wsDirty = document.getElementById('nt-ws-dirty');
  var modeReadBtn = document.getElementById('nt-mode-read');
  var modeEditBtn = document.getElementById('nt-mode-edit');
  var saveBtn = document.getElementById('nt-save-btn');
  var readPane = document.getElementById('nt-read-pane');
  var editPane = document.getElementById('nt-edit-pane');

  var readDot = document.getElementById('nt-read-dot');
  var readTitle = document.getElementById('nt-read-title');
  var readDesc = document.getElementById('nt-read-desc');
  var readMeta = document.getElementById('nt-read-meta');
  var readBody = document.getElementById('nt-read-body');
  var readFooterInfo = document.getElementById('nt-read-footer-info');

  var editTitleInput = document.getElementById('nt-edit-title-input');
  var editDescInput = document.getElementById('nt-edit-desc-input');
  var editorTextarea = document.getElementById('nt-editor-textarea');
  var saveHint = document.getElementById('nt-save-hint');

  var tocAside = document.getElementById('nt-toc-aside');
  var tocTree = document.getElementById('nt-toc-tree');
  var tocToggleAll = document.getElementById('nt-toc-toggle-all');
  var tocProgressBox = document.getElementById('nt-toc-progress-box');
  var tocPercent = document.getElementById('nt-toc-percent');
  var tocBar = document.getElementById('nt-toc-bar');
  var mobileToc = document.getElementById('nt-mobile-toc');
  var mobileTocTree = document.getElementById('nt-mobile-toc-tree');
  var mobileTocChevron = document.getElementById('nt-mobile-toc-chevron');

  var pwdModal = document.getElementById('nt-pwd-modal');
  var pwdTitle = document.getElementById('nt-pwd-title');
  var pwdDesc = document.getElementById('nt-pwd-desc');
  var pwdInput = document.getElementById('nt-pwd-input');
  var pwdError = document.getElementById('nt-pwd-error');

  var createModal = document.getElementById('nt-create-modal');
  var newTitleInput = document.getElementById('nt-new-title');
  var newDescInput = document.getElementById('nt-new-desc');
  var createError = document.getElementById('nt-create-error');

  var syncModal = document.getElementById('nt-sync-modal');
  var ghRepoInput = document.getElementById('nt-gh-repo');
  var ghBranchInput = document.getElementById('nt-gh-branch');
  var ghPathInput = document.getElementById('nt-gh-path');
  var ghTokenInput = document.getElementById('nt-gh-token');
  var syncError = document.getElementById('nt-sync-error');
  var syncPushBtn = document.getElementById('nt-sync-push-btn');

  var mdFileInput = document.getElementById('nt-md-file-input');
  var toastEl = document.getElementById('nt-toast');

  // Application State
  var state = {
    remoteData: null,
    data: null,
    hasLocalOverride: false,
    unlocked: sessionStorage.getItem(SESSION_AUTH_KEY) === '1',
    view: 'hub', // 'hub' | 'workspace'
    mode: 'read', // 'read' | 'edit'
    activeSubjectId: null,
    dirty: false,
    selectedColor: '#0056B3',
    collapsedChapters: {},
    allCollapsed: false,
    headings: [],
    pendingAuthCallback: null
  };

  /* ==========================================================================
     Utilities (Dates, Escaping, Clipboard, Pure-JS SHA-256 Fallback)
     ========================================================================== */
  function todayStr() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    var trimmed = String(url || '').trim();
    if (/^(https?:\/\/|\/|#|mailto:)/i.test(trimmed)) return trimmed;
    return '#';
  }

  function cloneData(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  var toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.hidden = true;
    }, 2400);
  }

  function copyText(text) {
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
      } catch (e) {
        reject(e);
      } finally {
        document.body.removeChild(ta);
      }
    });
  }

  // Pure-JS SHA-256 fallback (for non-HTTPS LAN access where crypto.subtle may be unavailable)
  function sha256Fallback(ascii) {
    var str = unescape(encodeURIComponent(ascii));
    function rightRotate(v, amt) { return (v >>> amt) | (v << (32 - amt)); }
    var maxWord = Math.pow(2, 32);
    var result = '';
    var words = [];
    var asciiBitLength = str.length * 8;
    var hash = [];
    var k = [];
    var primeCounter = 0;
    var isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (var i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    str += '\x80';
    while (str.length % 64 - 56) str += '\x00';
    for (var j = 0; j < str.length; j++) {
      var code = str.charCodeAt(j);
      words[j >> 2] |= code << ((3 - j) % 4) * 8;
    }
    words[words.length] = ((asciiBitLength / maxWord) | 0);
    words[words.length] = (asciiBitLength);
    for (var m = 0; m < words.length;) {
      var w = words.slice(m, m += 16);
      var oldHash = hash.slice(0);
      for (var t = 0; t < 64; t++) {
        var w15 = w[t - 15], w2 = w[t - 2];
        var a = hash[0], e = hash[4];
        var temp1 = hash[7]
          + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
          + ((e & hash[5]) ^ ((~e) & hash[6]))
          + k[t]
          + (w[t] = (t < 16) ? w[t] : (
            w[t - 16]
            + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
            + w[t - 7]
            + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
          ) | 0);
        var temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
          + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (var p = 0; p < 8; p++) hash[p] = (hash[p] + oldHash[p]) | 0;
    }
    for (var q = 0; q < 8; q++) {
      for (var r = 3; r + 1; r--) {
        var b = (hash[q] >> (r * 8)) & 255;
        result += ((b < 16) ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  function sha256Hex(text) {
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      var bytes = new TextEncoder().encode(text);
      return window.crypto.subtle.digest('SHA-256', bytes).then(function (buf) {
        var arr = Array.from(new Uint8Array(buf));
        return arr.map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
      });
    }
    return Promise.resolve(sha256Fallback(text));
  }

  function countWords(md) {
    var plain = String(md || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[#>*`_\-\[\]()]/g, ' ');
    var cn = plain.match(/[\u4e00-\u9fa5]/g);
    var en = plain.replace(/[\u4e00-\u9fa5]/g, ' ').match(/[A-Za-z0-9_]+/g);
    return (cn ? cn.length : 0) + (en ? en.length : 0);
  }

  /* ==========================================================================
     Heading Parser (Builds Collapsible Multi-Level Tree Outline)
     ========================================================================== */
  function extractHeadings(markdown) {
    var lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
    var list = [];
    var inCode = false;
    var headingIdx = 0;

    for (var i = 0; i < lines.length; i++) {
      var trimmed = lines[i].trim();
      if (/^```/.test(trimmed)) {
        inCode = !inCode;
        continue;
      }
      if (inCode) continue;

      var m = lines[i].match(/^(#{1,3})\s+(.+?)\s*#*\s*$/);
      if (m) {
        var level = m[1].length;
        var text = m[2].replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').trim();
        list.push({
          id: 'nt-h-' + headingIdx,
          level: level,
          text: text,
          lineIndex: i
        });
        headingIdx++;
      }
    }
    return list;
  }

  function buildOutlineTree(headings) {
    if (!headings.length) return [];
    var hasH1 = headings.some(function (h) { return h.level === 1; });
    var parentLevel = hasH1 ? 1 : 2;
    var groups = [];
    var currentGroup = null;
    var currentSection = null;

    for (var i = 0; i < headings.length; i++) {
      var h = headings[i];
      if (h.level <= parentLevel) {
        currentGroup = {
          id: h.id,
          text: h.text,
          lineIndex: h.lineIndex,
          level: h.level,
          children: []
        };
        currentSection = null;
        groups.push(currentGroup);
      } else if (h.level === parentLevel + 1) {
        if (!currentGroup) {
          currentGroup = {
            id: h.id,
            text: '导言',
            lineIndex: h.lineIndex,
            level: parentLevel,
            synthetic: true,
            children: []
          };
          groups.push(currentGroup);
        }
        currentSection = {
          id: h.id,
          text: h.text,
          lineIndex: h.lineIndex,
          level: h.level,
          isDeep: false,
          children: []
        };
        currentGroup.children.push(currentSection);
      } else {
        if (!currentGroup) {
          currentGroup = {
            id: h.id,
            text: '导言',
            lineIndex: h.lineIndex,
            level: parentLevel,
            synthetic: true,
            children: []
          };
          groups.push(currentGroup);
        }
        var deepNode = {
          id: h.id,
          text: h.text,
          lineIndex: h.lineIndex,
          level: h.level,
          isDeep: true
        };
        if (currentSection) {
          currentSection.children.push(deepNode);
        } else {
          currentGroup.children.push(deepNode);
        }
      }
    }
    return groups;
  }

  function summarizeOutline(md) {
    var hs = extractHeadings(md);
    var groups = buildOutlineTree(hs);
    var chapters = groups.length;
    var sections = 0;
    for (var i = 0; i < groups.length; i++) sections += groups[i].children.length;
    if (chapters === 0) return '空白笔记';
    if (sections === 0) return chapters + ' 节';
    return chapters + ' 章 · ' + sections + ' 节';
  }

  /* ==========================================================================
     Self-Contained XSS-Safe Markdown + MathJax Renderer
     ========================================================================== */
  function renderInline(raw) {
    var tokens = [];
    function stash(html) {
      var key = '@@NT_TOK_' + tokens.length + '@@';
      tokens.push(html);
      return key;
    }

    var s = String(raw || '');

    // Preserve inline code first
    s = s.replace(/`([^`\n]+)`/g, function (_, code) {
      return stash('<code>' + escapeHtml(code) + '</code>');
    });

    // Preserve inline MathJax ($...$)
    s = s.replace(/\$([^\s$][^$\n]*?[^\s$]|[^\s$])\$/g, function (full) {
      return stash(escapeHtml(full));
    });

    // Escape remaining HTML
    s = escapeHtml(s);

    // Images ![alt](url)
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, function (_, alt, url) {
      return '<img src="' + escapeHtml(safeUrl(url)) + '" alt="' + alt + '" loading="lazy">';
    });

    // Links [text](url)
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, label, url) {
      var href = safeUrl(url);
      var ext = /^https?:\/\//i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : '';
      return '<a href="' + escapeHtml(href) + '"' + ext + '>' + label + '</a>';
    });

    // Bold, italic, strikethrough
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

    // Restore stashed tokens
    s = s.replace(/@@NT_TOK_(\d+)@@/g, function (_, idx) {
      return tokens[Number(idx)] || '';
    });

    return s;
  }

  function renderMarkdown(markdown) {
    var lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
    var out = [];
    var i = 0;
    var headingIdx = 0;

    function isTableSeparator(line) {
      return /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line);
    }

    function splitTableCells(line) {
      return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) {
        return c.trim();
      });
    }

    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();

      // Blank line
      if (!trimmed) {
        i++;
        continue;
      }

      // Display MathJax block $$ ... $$
      if (trimmed.indexOf('$$') === 0) {
        if (trimmed.length > 4 && trimmed.slice(-2) === '$$') {
          out.push('<p>' + escapeHtml(trimmed) + '</p>');
          i++;
          continue;
        }
        var mathLines = [line];
        i++;
        while (i < lines.length) {
          mathLines.push(lines[i]);
          if (lines[i].trim().slice(-2) === '$$') {
            i++;
            break;
          }
          i++;
        }
        out.push('<p>' + escapeHtml(mathLines.join('\n')) + '</p>');
        continue;
      }

      // Fenced Code Block
      var fenceMatch = trimmed.match(/^```([\w+-]*)/);
      if (fenceMatch) {
        var lang = fenceMatch[1] || 'code';
        var codeLines = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i].trim())) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        var codeStr = codeLines.join('\n');
        out.push(
          '<div class="pr-code-box">' +
            '<div class="pr-code-header">' +
              '<div class="pr-code-header-left">' +
                '<span class="pr-code-dots" aria-hidden="true"><span></span><span></span><span></span></span>' +
                '<span class="pr-code-lang">' + escapeHtml(lang) + '</span>' +
              '</div>' +
              '<button type="button" class="pr-code-copy" data-nt-copy-code>复制代码</button>' +
            '</div>' +
            '<pre><code>' + escapeHtml(codeStr) + '</code></pre>' +
          '</div>'
        );
        continue;
      }

      // Headings (H1 - H4)
      var hMatch = line.match(/^(#{1,4})\s+(.+?)\s*#*\s*$/);
      if (hMatch) {
        var hLevel = hMatch[1].length;
        var hAttr = '';
        if (hLevel <= 3) {
          hAttr = ' id="nt-h-' + headingIdx + '"';
          headingIdx++;
        }
        out.push('<h' + hLevel + hAttr + '>' + renderInline(hMatch[2]) + '</h' + hLevel + '>');
        i++;
        continue;
      }

      // Horizontal Rule
      if (/^([-*_])\1{2,}\s*$/.test(trimmed)) {
        out.push('<hr>');
        i++;
        continue;
      }

      // Blockquote
      if (/^>\s?/.test(trimmed)) {
        var qLines = [];
        while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
          qLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        out.push('<blockquote><p>' + qLines.map(renderInline).join('<br>') + '</p></blockquote>');
        continue;
      }

      // Markdown Table
      if (line.indexOf('|') !== -1 && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        var headers = splitTableCells(line);
        i += 2;
        var rowsHtml = '';
        while (i < lines.length && lines[i].trim() && lines[i].indexOf('|') !== -1) {
          var cells = splitTableCells(lines[i]);
          rowsHtml += '<tr>' + headers.map(function (_, colIdx) {
            return '<td>' + renderInline(cells[colIdx] || '') + '</td>';
          }).join('') + '</tr>';
          i++;
        }
        out.push(
          '<div class="pr-table-wrap"><table><thead><tr>' +
            headers.map(function (h) { return '<th>' + renderInline(h) + '</th>'; }).join('') +
          '</tr></thead><tbody>' + rowsHtml + '</tbody></table></div>'
        );
        continue;
      }

      // Unordered List
      if (/^\s*[-*+]\s+/.test(line)) {
        var ulItems = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          ulItems.push('<li>' + renderInline(lines[i].replace(/^\s*[-*+]\s+/, '')) + '</li>');
          i++;
        }
        out.push('<ul>' + ulItems.join('') + '</ul>');
        continue;
      }

      // Ordered List
      if (/^\s*\d+\.\s+/.test(line)) {
        var olItems = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          olItems.push('<li>' + renderInline(lines[i].replace(/^\s*\d+\.\s+/, '')) + '</li>');
          i++;
        }
        out.push('<ol>' + olItems.join('') + '</ol>');
        continue;
      }

      // Paragraph (accumulate until blank line or structural token)
      var paraLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^#{1,4}\s+/.test(lines[i]) &&
        !/^```/.test(lines[i].trim()) &&
        !/^>\s?/.test(lines[i].trim()) &&
        !/^\s*[-*+]\s+/.test(lines[i]) &&
        !/^\s*\d+\.\s+/.test(lines[i]) &&
        !/^([-*_])\1{2,}\s*$/.test(lines[i].trim()) &&
        lines[i].trim().indexOf('$$') !== 0
      ) {
        paraLines.push(lines[i].trim());
        i++;
      }
      if (paraLines.length) {
        out.push('<p>' + paraLines.map(renderInline).join('<br>') + '</p>');
      }
    }

    if (!out.length) {
      return '<p style="color:var(--pr-ink-muted)">该科目暂时还没有内容，点击右上角「编辑」开始记录吧。</p>';
    }
    return out.join('\n');
  }

  /* ==========================================================================
     Data Persistence (Static JSON + LocalStorage Overlay + GitHub Sync)
     ========================================================================== */
  function loadInitialData() {
    var localRaw = null;
    try {
      localRaw = localStorage.getItem(LOCAL_DATA_KEY);
    } catch (e) {}

    return fetch(DATA_URL + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .catch(function () {
        return cloneData(DEFAULT_DATA);
      })
      .then(function (remote) {
        if (!remote || !Array.isArray(remote.subjects)) {
          remote = cloneData(DEFAULT_DATA);
        }
        state.remoteData = remote;

        if (localRaw) {
          try {
            var parsed = JSON.parse(localRaw);
            if (parsed && Array.isArray(parsed.subjects)) {
              state.data = parsed;
              state.hasLocalOverride = true;
              return;
            }
          } catch (e) {}
        }
        state.data = cloneData(remote);
        state.hasLocalOverride = false;
      });
  }

  function persistLocal() {
    state.data.updatedAt = todayStr();
    try {
      localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(state.data));
      state.hasLocalOverride = true;
    } catch (e) {
      showToast('本地存储空间不足，请先导出备份');
    }
  }

  function findSubject(id) {
    if (!state.data || !state.data.subjects) return null;
    for (var i = 0; i < state.data.subjects.length; i++) {
      if (state.data.subjects[i].id === id) return state.data.subjects[i];
    }
    return null;
  }

  /* ==========================================================================
     Auth / Password Unlock
     ========================================================================== */
  function syncAuthUI() {
    var icons = document.querySelectorAll('[data-nt-lock-icon]');
    for (var i = 0; i < icons.length; i++) {
      icons[i].textContent = state.unlocked ? '🔓' : '🔒';
    }
    if (hubLockBtn) hubLockBtn.hidden = !state.unlocked;
    if (wsLockBtn) wsLockBtn.hidden = !state.unlocked;
  }

  function requireUnlock(actionLabel, onSuccess) {
    if (state.unlocked) {
      onSuccess();
      return;
    }
    state.pendingAuthCallback = onSuccess;
    pwdTitle.textContent = '密码验证 · ' + actionLabel;
    pwdDesc.textContent = '「' + actionLabel + '」需要验证解锁密码（本标签页内解锁一次即可）。';
    pwdInput.value = '';
    pwdError.hidden = true;
    pwdModal.hidden = false;
    setTimeout(function () { pwdInput.focus(); }, 30);
  }

  function lockSession() {
    if (state.mode === 'edit' && state.dirty) {
      if (!window.confirm('当前有未保存的编辑内容，确定直接锁定并放弃未保存更改吗？')) return;
      state.dirty = false;
    }
    state.unlocked = false;
    try { sessionStorage.removeItem(SESSION_AUTH_KEY); } catch (e) {}
    if (state.view === 'workspace' && state.mode === 'edit') {
      state.mode = 'read';
      renderWorkspace(false);
    }
    syncAuthUI();
    showToast('已锁定编辑权限 🔒');
  }

  function closeAllModals() {
    pwdModal.hidden = true;
    createModal.hidden = true;
    syncModal.hidden = true;
  }

  /* ==========================================================================
     Rendering: Subject Hub
     ========================================================================== */
  function triggerEnter(el) {
    if (!el) return;
    el.classList.remove('is-entering');
    void el.offsetWidth;
    el.classList.add('is-entering');
  }

  function renderHub(animate) {
    var subjects = state.data.subjects || [];
    hubSubtitle.textContent = '个人学习书架 · 当前收录 ' + subjects.length + ' 册笔记 · 悬停预览扉页，点击翻开阅读';
    draftBanner.hidden = !state.hasLocalOverride;

    var html = '';
    for (var i = 0; i < subjects.length; i++) {
      var s = subjects[i];
      var volNum = String(i + 1).padStart(2, '0');
      var outlineSum = summarizeOutline(s.content);
      var words = countWords(s.content);
      var peekCue = words > 0 ? '翻开阅读 &rarr;' : '翻开书写 &rarr;';
      var statLine = words > 0 ? outlineSum + ' · ' + words + ' 字' : '待落笔 · 空白手记';

      html +=
        '<div class="nt-book-slot">' +
          '<button type="button" class="nt-book" data-nt-open-subject="' + escapeHtml(s.id) + '" style="--nt-book-color:' + escapeHtml(s.color || '#0056B3') + '">' +
            '<span class="nt-book-shadow" aria-hidden="true"></span>' +
            '<span class="nt-book-pages" aria-hidden="true"></span>' +
            '<span class="nt-book-inner-page" aria-hidden="true">' +
              '<span class="nt-inner-label">VOL. ' + volNum + ' · INDEX</span>' +
              '<span class="nt-inner-center">' +
                '<span class="nt-inner-title">' + escapeHtml(s.title) + '</span>' +
                '<span class="nt-inner-rule"></span>' +
                '<span class="nt-inner-stat">' + escapeHtml(statLine) + '</span>' +
              '</span>' +
              '<span class="nt-inner-cue">' + peekCue + '</span>' +
            '</span>' +
            '<span class="nt-book-cover">' +
              '<span class="nt-book-ribbon" aria-hidden="true"></span>' +
              '<span class="nt-book-spine" aria-hidden="true"></span>' +
              '<span class="nt-book-face">' +
                '<span class="nt-book-top-meta">' +
                  '<span class="nt-book-kicker">VOL. ' + volNum + ' · NOTEBOOK</span>' +
                  '<span class="nt-book-emblem" aria-hidden="true"></span>' +
                '</span>' +
                '<span class="nt-book-center">' +
                  '<span class="nt-book-rule" aria-hidden="true"></span>' +
                  '<span class="nt-book-title">' + escapeHtml(s.title) + '</span>' +
                  '<span class="nt-book-desc">' + escapeHtml(s.description || '点击翻开查看完整学习笔记与可折叠目录大纲。') + '</span>' +
                '</span>' +
                '<span class="nt-book-meta">' +
                  '<span class="nt-book-count">' + escapeHtml(outlineSum) + '</span>' +
                  '<span>' + escapeHtml(s.updatedAt || todayStr()) + '</span>' +
                '</span>' +
              '</span>' +
            '</span>' +
          '</button>' +
        '</div>';
    }

    html +=
      '<div class="nt-book-slot">' +
        '<button type="button" class="nt-book-add" data-nt-create-subject>' +
          '<span class="nt-add-plus">+</span>' +
          '<span class="nt-add-label">添置新笔记 ' + (state.unlocked ? '🔓' : '🔒') + '</span>' +
          '<span class="nt-add-hint">输入密码即可在书架<br>新建一册学科笔记</span>' +
        '</button>' +
      '</div>';

    subjectGrid.innerHTML = html;
    syncAuthUI();
    if (animate) triggerEnter(hubView);
  }

  /* ==========================================================================
     Rendering: Far-Right Collapsible Outline Tree (Both Read & Edit Mode)
     ========================================================================== */
  function renderOutline(markdown) {
    state.headings = extractHeadings(markdown);
    var groups = buildOutlineTree(state.headings);

    if (!groups.length) {
      tocTree.innerHTML = '<div class="nt-toc-empty">使用 <code># 第一章</code>、<code>## 第一节</code> 编写标题后，这里会自动生成可折叠目录大纲。</div>';
      mobileToc.hidden = true;
      mobileToc.classList.remove('has-headings');
      return;
    }

    mobileToc.hidden = false;
    mobileToc.classList.add('has-headings');

    function buildTreeHtml(isMobile) {
      var html = '';
      for (var i = 0; i < groups.length; i++) {
        var g = groups[i];
        var hasChildren = g.children.length > 0;
        var collapsed = Boolean(state.collapsedChapters[g.id]);
        html += '<div class="nt-toc-group' + (collapsed ? ' is-collapsed' : '') + '" data-nt-group-id="' + escapeHtml(g.id) + '">';
        html += '<div class="nt-toc-parent-row">';
        if (hasChildren) {
          html += '<button type="button" class="nt-toc-fold-btn" data-nt-fold="' + escapeHtml(g.id) + '" aria-label="折叠或展开章节" aria-expanded="' + (!collapsed ? 'true' : 'false') + '">&#9662;</button>';
        } else {
          html += '<span class="nt-toc-fold-spacer" aria-hidden="true"></span>';
        }
        html += '<button type="button" class="nt-toc-item-btn is-chapter" data-nt-jump-id="' + escapeHtml(g.id) + '" data-nt-jump-line="' + g.lineIndex + '"' + (isMobile ? ' data-nt-close-mobile' : '') + '>' + escapeHtml(g.text) + '</button>';
        html += '</div>';

        if (hasChildren) {
          html += '<div class="nt-toc-children">';
          for (var j = 0; j < g.children.length; j++) {
            var ch = g.children[j];
            var subKids = ch.children || [];
            if (subKids.length > 0) {
              var subCollapsed = Boolean(state.collapsedChapters[ch.id]);
              html += '<div class="nt-toc-subgroup' + (subCollapsed ? ' is-collapsed' : '') + '" data-nt-group-id="' + escapeHtml(ch.id) + '">';
              html += '<div class="nt-toc-sub-row">';
              html += '<button type="button" class="nt-toc-fold-btn is-sub" data-nt-fold="' + escapeHtml(ch.id) + '" aria-label="折叠或展开小节" aria-expanded="' + (!subCollapsed ? 'true' : 'false') + '">&#9662;</button>';
              html += '<button type="button" class="nt-toc-child-btn" data-nt-jump-id="' + escapeHtml(ch.id) + '" data-nt-jump-line="' + ch.lineIndex + '"' + (isMobile ? ' data-nt-close-mobile' : '') + '>' + escapeHtml(ch.text) + '</button>';
              html += '</div>';
              html += '<div class="nt-toc-sub-children">';
              for (var k = 0; k < subKids.length; k++) {
                var sk = subKids[k];
                html +=
                  '<button type="button" class="nt-toc-child-btn is-deep" data-nt-jump-id="' + escapeHtml(sk.id) + '" data-nt-jump-line="' + sk.lineIndex + '"' + (isMobile ? ' data-nt-close-mobile' : '') + '>' +
                    escapeHtml(sk.text) +
                  '</button>';
              }
              html += '</div></div>';
            } else {
              html +=
                '<button type="button" class="nt-toc-child-btn' + (ch.isDeep ? ' is-deep' : '') + '" data-nt-jump-id="' + escapeHtml(ch.id) + '" data-nt-jump-line="' + ch.lineIndex + '"' + (isMobile ? ' data-nt-close-mobile' : '') + '>' +
                  escapeHtml(ch.text) +
                '</button>';
            }
          }
          html += '</div>';
        }
        html += '</div>';
      }
      return html;
    }

    tocTree.innerHTML = buildTreeHtml(false);
    mobileTocTree.innerHTML = buildTreeHtml(true);

    // Sync "全部折叠 / 全部展开" label
    var foldableGroups = groups.filter(function (g) { return g.children.length > 0; });
    var allFolded = foldableGroups.length > 0 && foldableGroups.every(function (g) {
      return Boolean(state.collapsedChapters[g.id]);
    });
    state.allCollapsed = allFolded;
    tocToggleAll.hidden = foldableGroups.length === 0;
    tocToggleAll.textContent = allFolded ? '全部展开' : '全部折叠';
  }

  /* ==========================================================================
     Rendering: Subject Workspace (Read Mode & Edit Mode)
     ========================================================================== */
  function renderWorkspace(animate) {
    var subj = findSubject(state.activeSubjectId);
    if (!subj) {
      goToHub(false);
      return;
    }

    var isEdit = state.mode === 'edit';
    wsTitle.textContent = subj.title;
    wsDirty.hidden = !(isEdit && state.dirty);

    modeReadBtn.classList.toggle('is-active', !isEdit);
    modeReadBtn.setAttribute('aria-pressed', !isEdit ? 'true' : 'false');
    modeEditBtn.classList.toggle('is-active', isEdit);
    modeEditBtn.setAttribute('aria-pressed', isEdit ? 'true' : 'false');

    saveBtn.hidden = !isEdit;
    readPane.hidden = isEdit;
    editPane.hidden = !isEdit;
    tocProgressBox.hidden = isEdit;

    if (!isEdit) {
      readDot.style.background = subj.color || '#0056B3';
      readTitle.textContent = subj.title;
      readDesc.textContent = subj.description || '';
      readDesc.hidden = !subj.description;

      var words = countWords(subj.content);
      var mins = Math.max(1, Math.round(words / 360));
      var sum = summarizeOutline(subj.content);
      readMeta.innerHTML =
        '<span class="pr-meta-date">更新于 ' + escapeHtml(subj.updatedAt || todayStr()) + '</span>' +
        '<span class="pr-meta-dot">&middot;</span>' +
        '<span>' + escapeHtml(sum) + '</span>' +
        '<span class="pr-meta-dot">&middot;</span>' +
        '<span>约 ' + words + ' 字 · 预计阅读 ' + mins + ' 分钟</span>';

      readBody.innerHTML = renderMarkdown(subj.content);
      readFooterInfo.textContent = '科目：' + subj.title + ' · 最后更新 ' + (subj.updatedAt || todayStr());

      renderOutline(subj.content);
      typesetMath(readBody);
      updateScrollProgress();
    } else {
      editTitleInput.value = subj.title;
      editDescInput.value = subj.description || '';
      editorTextarea.value = subj.content || '';
      saveHint.textContent = 'Ctrl+S 保存 · 点击右侧大纲可跳到对应行';
      renderOutline(editorTextarea.value);
      if (progressFill) progressFill.style.width = '0%';
    }

    syncAuthUI();
    if (animate) triggerEnter(wsView);
  }

  function typesetMath(el) {
    if (window.MathJax && window.MathJax.Hub && window.MathJax.Hub.Queue) {
      window.MathJax.Hub.Queue(['Typeset', window.MathJax.Hub, el]);
    }
  }

  /* ==========================================================================
     Scroll Progress & Active Heading Highlight (Read Mode)
     ========================================================================== */
  var scrollTicking = false;

  function updateScrollProgress() {
    scrollTicking = false;
    if (state.view !== 'workspace' || state.mode !== 'read') {
      if (progressFill) progressFill.style.width = '0%';
      return;
    }

    var docEl = document.documentElement;
    var scrollTop = window.scrollY || docEl.scrollTop || document.body.scrollTop || 0;
    var scrollable = docEl.scrollHeight - window.innerHeight;
    var pct = scrollable > 0 ? Math.min(100, Math.max(0, Math.round((scrollTop / scrollable) * 100))) : 100;

    if (progressFill) progressFill.style.width = pct + '%';
    if (tocBar) tocBar.style.width = pct + '%';
    if (tocPercent) tocPercent.textContent = '已阅读 ' + pct + '%';

    if (!state.headings.length) return;
    var activeId = state.headings[0].id;
    for (var i = 0; i < state.headings.length; i++) {
      var el = document.getElementById(state.headings[i].id);
      if (!el) continue;
      if (el.getBoundingClientRect().top <= 125) {
        activeId = state.headings[i].id;
      } else {
        break;
      }
    }
    if (pct >= 99) {
      activeId = state.headings[state.headings.length - 1].id;
    }

    var btns = tocTree.querySelectorAll('[data-nt-jump-id]');
    for (var j = 0; j < btns.length; j++) {
      btns[j].classList.toggle('is-active', btns[j].getAttribute('data-nt-jump-id') === activeId);
    }
  }

  function onScroll() {
    if (!scrollTicking) {
      scrollTicking = true;
      window.requestAnimationFrame(updateScrollProgress);
    }
  }

  /* ==========================================================================
     Navigation & URL Hash Sync
     ========================================================================== */
  function updateHash(subjectId) {
    var targetHash = subjectId ? '#subject=' + encodeURIComponent(subjectId) : '';
    if (window.location.hash !== targetHash) {
      var nextUrl = window.location.pathname + window.location.search + targetHash;
      if (window.history && window.history.pushState) {
        window.history.pushState({ subjectId: subjectId }, '', nextUrl);
      } else {
        window.location.hash = targetHash;
      }
    }
  }

  function goToHub(pushHistory) {
    if (state.mode === 'edit' && state.dirty) {
      if (!window.confirm('当前有未保存的编辑内容，确定返回科目导览并放弃未保存更改吗？')) return;
      state.dirty = false;
    }
    state.view = 'hub';
    state.mode = 'read';
    state.activeSubjectId = null;
    hubView.hidden = false;
    wsView.hidden = true;
    if (progressFill) progressFill.style.width = '0%';
    if (pushHistory !== false) updateHash(null);
    renderHub(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openSubject(subjectId, pushHistory, initialMode) {
    if (!findSubject(subjectId)) {
      goToHub(false);
      return;
    }
    state.view = 'workspace';
    state.activeSubjectId = subjectId;
    state.mode = initialMode === 'edit' && state.unlocked ? 'edit' : 'read';
    state.dirty = false;
    state.collapsedChapters = {};
    hubView.hidden = true;
    wsView.hidden = false;
    if (pushHistory !== false) updateHash(subjectId);
    renderWorkspace(true);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function applyHash() {
    var raw = window.location.hash || '';
    if (raw.indexOf('#subject=') === 0) {
      var id = decodeURIComponent(raw.slice(9));
      if (findSubject(id)) {
        openSubject(id, false, 'read');
        return;
      }
    }
    goToHub(false);
  }

  /* ==========================================================================
     Editing Actions (Save, Toolbar Insert, Jump to Line, Export/Import)
     ========================================================================== */
  function saveCurrentSubject() {
    var subj = findSubject(state.activeSubjectId);
    if (!subj) return;
    var nextTitle = (editTitleInput.value || '').trim();
    if (!nextTitle) {
      showToast('科目名称不能为空');
      editTitleInput.focus();
      return;
    }
    subj.title = nextTitle;
    subj.description = (editDescInput.value || '').trim();
    subj.content = editorTextarea.value;
    subj.updatedAt = todayStr();
    persistLocal();

    state.dirty = false;
    wsTitle.textContent = subj.title;
    wsDirty.hidden = true;
    var now = new Date();
    var hh = String(now.getHours()).padStart(2, '0');
    var mm = String(now.getMinutes()).padStart(2, '0');
    var ss = String(now.getSeconds()).padStart(2, '0');
    saveHint.textContent = '已保存到本地 · ' + hh + ':' + mm + ':' + ss;
    showToast('已保存「' + subj.title + '」✓');
  }

  function insertSnippet(type) {
    var snippets = {
      h1: '\n# 新章节标题\n\n',
      h2: '\n## 新小节标题\n\n',
      h3: '\n### 三级小节\n\n',
      bold: '**重点内容**',
      code: '`code`',
      codeblock: '\n```python\n# 在这里写代码\n```\n',
      quote: '\n> **核心要点：** \n',
      table: '\n| 维度 | 说明 |\n| :--- | :--- |\n| 项目 1 | 内容 |\n',
      math: '\n$$\n\\text{Formula} = x + y\n$$\n'
    };
    var text = snippets[type];
    if (!text) return;
    var start = editorTextarea.selectionStart;
    var end = editorTextarea.selectionEnd;
    editorTextarea.value = editorTextarea.value.slice(0, start) + text + editorTextarea.value.slice(end);
    editorTextarea.focus();
    editorTextarea.selectionStart = editorTextarea.selectionEnd = start + text.length;
    markDirty();
  }

  function jumpEditorToLine(lineIndex) {
    var lines = editorTextarea.value.replace(/\r\n/g, '\n').split('\n');
    var pos = 0;
    for (var i = 0; i < lineIndex && i < lines.length; i++) {
      pos += lines[i].length + 1;
    }
    editorTextarea.focus();
    editorTextarea.setSelectionRange(pos, pos + (lines[lineIndex] ? lines[lineIndex].length : 0));
    var approxLineHeight = 25.5;
    editorTextarea.scrollTop = Math.max(0, lineIndex * approxLineHeight - 80);
  }

  function markDirty() {
    state.dirty = true;
    wsDirty.hidden = false;
    renderOutline(editorTextarea.value);
  }

  function downloadFile(filename, content, mime) {
    var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ==========================================================================
     GitHub API Sync (Push notes/notes-data.json directly to GitHub Pages repo)
     ========================================================================== */
  function openSyncModal() {
    syncError.hidden = true;
    try {
      var saved = JSON.parse(localStorage.getItem(GH_CONFIG_KEY) || '{}');
      if (saved.repo) ghRepoInput.value = saved.repo;
      if (saved.branch) ghBranchInput.value = saved.branch;
      if (saved.path) ghPathInput.value = saved.path;
      if (saved.token) ghTokenInput.value = saved.token;
    } catch (e) {}
    syncModal.hidden = false;
  }

  function toBase64Utf8(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function pushToGitHub() {
    var repo = ghRepoInput.value.trim();
    var branch = ghBranchInput.value.trim() || 'main';
    var filePath = ghPathInput.value.trim().replace(/^\/+/, '') || 'notes/notes-data.json';
    var token = ghTokenInput.value.trim();

    if (!repo || repo.indexOf('/') === -1) {
      syncError.textContent = '请填写正确的仓库名，例如 FMZGL/FMZGL.github.io';
      syncError.hidden = false;
      return;
    }
    if (!token) {
      syncError.textContent = '请先填入具备 Contents 写权限的 GitHub Token。';
      syncError.hidden = false;
      return;
    }

    try {
      localStorage.setItem(GH_CONFIG_KEY, JSON.stringify({ repo: repo, branch: branch, path: filePath, token: token }));
    } catch (e) {}

    if (state.mode === 'edit' && state.dirty) {
      saveCurrentSubject();
    }

    syncError.hidden = true;
    syncPushBtn.disabled = true;
    syncPushBtn.textContent = '正在同步...';

    var apiBase = 'https://api.github.com/repos/' + repo + '/contents/' + filePath;
    var headers = {
      'Accept': 'application/vnd.github+json',
      'Authorization': 'Bearer ' + token,
      'Content-Type': 'application/json'
    };

    fetch(apiBase + '?ref=' + encodeURIComponent(branch), { headers: headers })
      .then(function (res) {
        if (res.status === 404) return null;
        if (!res.ok) return res.json().then(function (j) { throw new Error(j.message || '读取远端文件失败'); });
        return res.json();
      })
      .then(function (existing) {
        var payloadJson = JSON.stringify(state.data, null, 2) + '\n';
        var body = {
          message: 'notes: update study notes (' + todayStr() + ')',
          content: toBase64Utf8(payloadJson),
          branch: branch
        };
        if (existing && existing.sha) body.sha = existing.sha;
        return fetch(apiBase, {
          method: 'PUT',
          headers: headers,
          body: JSON.stringify(body)
        });
      })
      .then(function (res) {
        if (!res.ok) return res.json().then(function (j) { throw new Error(j.message || '推送失败（请检查 Token 权限）'); });
        return res.json();
      })
      .then(function () {
        state.remoteData = cloneData(state.data);
        state.hasLocalOverride = false;
        try { localStorage.removeItem(LOCAL_DATA_KEY); } catch (e) {}
        if (state.view === 'hub') renderHub(false);
        closeAllModals();
        showToast('已成功同步至 GitHub 仓库 ✓（约 30 秒后全网生效）');
      })
      .catch(function (err) {
        syncError.textContent = '同步失败：' + (err && err.message ? err.message : String(err));
        syncError.hidden = false;
      })
      .finally(function () {
        syncPushBtn.disabled = false;
        syncPushBtn.textContent = '立即推送同步';
      });
  }

  /* ==========================================================================
     Event Listeners
     ========================================================================== */
  // Hub & Workspace delegated clicks
  app.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    // Copy code inside note prose
    var copyBtn = t.closest('[data-nt-copy-code]');
    if (copyBtn) {
      var box = copyBtn.closest('.pr-code-box');
      var pre = box ? box.querySelector('pre') : null;
      if (pre) {
        copyText(pre.innerText || pre.textContent || '').then(function () {
          copyBtn.textContent = '已复制 ✓';
          copyBtn.classList.add('is-copied');
          setTimeout(function () {
            copyBtn.textContent = '复制代码';
            copyBtn.classList.remove('is-copied');
          }, 1800);
        });
      }
      return;
    }

    // Open subject book with smooth 3D cover flip-open transition
    var cardBtn = t.closest('[data-nt-open-subject]');
    if (cardBtn) {
      if (cardBtn.classList.contains('is-opening')) return;
      var sid = cardBtn.getAttribute('data-nt-open-subject');
      var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduceMotion) {
        openSubject(sid, true, 'read');
      } else {
        cardBtn.classList.add('is-opening');
        setTimeout(function () {
          openSubject(sid, true, 'read');
          cardBtn.classList.remove('is-opening');
        }, 300);
      }
      return;
    }

    // Create subject card
    if (t.closest('[data-nt-create-subject]')) {
      requireUnlock('新建科目', openCreateModal);
      return;
    }

    // Fold / unfold chapter or level-2 section in outline
    var foldBtn = t.closest('[data-nt-fold]');
    if (foldBtn) {
      var gid = foldBtn.getAttribute('data-nt-fold');
      state.collapsedChapters[gid] = !state.collapsedChapters[gid];
      var grp = foldBtn.closest('.nt-toc-subgroup') || foldBtn.closest('.nt-toc-group');
      if (grp) grp.classList.toggle('is-collapsed', state.collapsedChapters[gid]);
      foldBtn.setAttribute('aria-expanded', !state.collapsedChapters[gid] ? 'true' : 'false');
      return;
    }

    // Jump to heading in outline (Read mode scrolls smoothly; Edit mode jumps cursor to line)
    var jumpBtn = t.closest('[data-nt-jump-id]');
    if (jumpBtn) {
      var targetId = jumpBtn.getAttribute('data-nt-jump-id');
      var lineIdx = Number(jumpBtn.getAttribute('data-nt-jump-line') || 0);

      // If clicking a collapsed chapter/section title, auto-expand it
      if (state.collapsedChapters[targetId]) {
        state.collapsedChapters[targetId] = false;
        var parentGrp = jumpBtn.closest('.nt-toc-subgroup') || jumpBtn.closest('.nt-toc-group');
        if (parentGrp) parentGrp.classList.remove('is-collapsed');
      }

      if (jumpBtn.hasAttribute('data-nt-close-mobile') && mobileToc) {
        mobileToc.removeAttribute('open');
      }

      if (state.mode === 'edit') {
        jumpEditorToLine(lineIdx);
      } else {
        var el = document.getElementById(targetId);
        if (el) {
          var y = el.getBoundingClientRect().top + window.scrollY - 76;
          window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
        }
      }
      return;
    }

    // Formatting toolbar buttons
    var tbBtn = t.closest('[data-nt-ins]');
    if (tbBtn) {
      insertSnippet(tbBtn.getAttribute('data-nt-ins'));
      return;
    }
  });

  // Top & Hub buttons
  document.getElementById('nt-new-subject-btn').addEventListener('click', function () {
    requireUnlock('新建科目', openCreateModal);
  });
  document.getElementById('nt-hub-sync-btn').addEventListener('click', function () {
    requireUnlock('同步 GitHub', openSyncModal);
  });
  document.getElementById('nt-ws-sync-btn').addEventListener('click', function () {
    requireUnlock('同步 GitHub', openSyncModal);
  });
  document.getElementById('nt-banner-sync').addEventListener('click', function () {
    requireUnlock('同步 GitHub', openSyncModal);
  });
  document.getElementById('nt-banner-export-json').addEventListener('click', function () {
    downloadFile('notes-data.json', JSON.stringify(state.data, null, 2) + '\n', 'application/json;charset=utf-8');
    showToast('已导出 notes-data.json 备份');
  });
  document.getElementById('nt-banner-reset').addEventListener('click', function () {
    if (!window.confirm('确定放弃当前浏览器的本地笔记改动，恢复为线上仓库版本吗？')) return;
    try { localStorage.removeItem(LOCAL_DATA_KEY); } catch (e) {}
    state.data = cloneData(state.remoteData || DEFAULT_DATA);
    state.hasLocalOverride = false;
    renderHub(true);
    showToast('已恢复线上版本');
  });

  hubLockBtn.addEventListener('click', lockSession);
  wsLockBtn.addEventListener('click', lockSession);
  document.getElementById('nt-back-hub').addEventListener('click', function () { goToHub(true); });

  modeReadBtn.addEventListener('click', function () {
    if (state.mode === 'read') return;
    if (state.dirty) {
      if (window.confirm('检测到未保存的修改，切回阅读模式前要自动保存吗？')) {
        saveCurrentSubject();
      } else {
        state.dirty = false;
      }
    }
    state.mode = 'read';
    renderWorkspace(true);
  });

  modeEditBtn.addEventListener('click', function () {
    if (state.mode === 'edit') return;
    requireUnlock('编辑笔记', function () {
      state.mode = 'edit';
      renderWorkspace(true);
      setTimeout(function () { editorTextarea.focus(); }, 40);
    });
  });

  saveBtn.addEventListener('click', saveCurrentSubject);

  document.getElementById('nt-export-md-btn').addEventListener('click', function () {
    var subj = findSubject(state.activeSubjectId);
    if (!subj) return;
    var content = state.mode === 'edit' ? editorTextarea.value : subj.content;
    downloadFile((subj.title || 'note') + '.md', content || '', 'text/markdown;charset=utf-8');
    showToast('已导出 ' + subj.title + '.md');
  });

  document.getElementById('nt-import-md-btn').addEventListener('click', function () {
    mdFileInput.value = '';
    mdFileInput.click();
  });

  mdFileInput.addEventListener('change', function () {
    var file = mdFileInput.files && mdFileInput.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      if (editorTextarea.value.trim() && !window.confirm('导入将覆盖当前编辑区的内容，确认继续？')) return;
      editorTextarea.value = String(reader.result || '');
      markDirty();
      showToast('已导入 ' + file.name + '，记得按 Ctrl+S 保存');
    };
    reader.readAsText(file, 'utf-8');
  });

  document.getElementById('nt-delete-subject-btn').addEventListener('click', function () {
    var subj = findSubject(state.activeSubjectId);
    if (!subj) return;
    if (!window.confirm('确定删除科目「' + subj.title + '」及其全部笔记吗？（未同步前可随时恢复线上版本）')) return;
    state.data.subjects = state.data.subjects.filter(function (s) { return s.id !== subj.id; });
    persistLocal();
    state.dirty = false;
    goToHub(true);
    showToast('已删除科目「' + subj.title + '」');
  });

  document.getElementById('nt-back-top').addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  tocToggleAll.addEventListener('click', function () {
    var nextCollapsed = !state.allCollapsed;
    var groups = buildOutlineTree(state.headings);
    for (var i = 0; i < groups.length; i++) {
      if (groups[i].children.length > 0) {
        state.collapsedChapters[groups[i].id] = nextCollapsed;
      }
      for (var j = 0; j < groups[i].children.length; j++) {
        var ch = groups[i].children[j];
        if (ch.children && ch.children.length > 0) {
          state.collapsedChapters[ch.id] = nextCollapsed;
        }
      }
    }
    var src = state.mode === 'edit' ? editorTextarea.value : (findSubject(state.activeSubjectId) || {}).content;
    renderOutline(src || '');
  });

  if (mobileToc) {
    mobileToc.addEventListener('toggle', function () {
      if (mobileTocChevron) mobileTocChevron.textContent = mobileToc.open ? '收起 ↑' : '展开 ↓';
    });
  }

  // Editor inputs & Tab indentation
  editTitleInput.addEventListener('input', function () { state.dirty = true; wsDirty.hidden = false; });
  editDescInput.addEventListener('input', function () { state.dirty = true; wsDirty.hidden = false; });
  editorTextarea.addEventListener('input', markDirty);
  editorTextarea.addEventListener('keydown', function (e) {
    if (e.key === 'Tab') {
      e.preventDefault();
      var start = editorTextarea.selectionStart;
      var end = editorTextarea.selectionEnd;
      editorTextarea.value = editorTextarea.value.slice(0, start) + '  ' + editorTextarea.value.slice(end);
      editorTextarea.selectionStart = editorTextarea.selectionEnd = start + 2;
      markDirty();
    }
  });

  // Keyboard shortcut: Ctrl+S / Cmd+S to save in Edit mode
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      if (state.view === 'workspace' && state.mode === 'edit') {
        e.preventDefault();
        saveCurrentSubject();
      }
    }
    if (e.key === 'Escape') {
      closeAllModals();
    }
  });

  // Password Modal submit
  function verifyPassword() {
    var val = pwdInput.value || '';
    if (!val) {
      pwdError.textContent = '请输入密码。';
      pwdError.hidden = false;
      return;
    }
    sha256Hex(val).then(function (digest) {
      if (digest === PASSWORD_SHA256) {
        state.unlocked = true;
        try { sessionStorage.setItem(SESSION_AUTH_KEY, '1'); } catch (e) {}
        closeAllModals();
        syncAuthUI();
        showToast('验证通过，已解锁新建与编辑权限 🔓');
        var cb = state.pendingAuthCallback;
        state.pendingAuthCallback = null;
        if (cb) cb();
      } else {
        pwdError.textContent = '密码错误，请重新输入。';
        pwdError.hidden = false;
        pwdInput.select();
      }
    });
  }

  document.getElementById('nt-pwd-confirm').addEventListener('click', verifyPassword);
  pwdInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') verifyPassword();
  });

  // Create Subject Modal
  function openCreateModal() {
    newTitleInput.value = '';
    newDescInput.value = '';
    createError.hidden = true;
    createModal.hidden = false;
    setTimeout(function () { newTitleInput.focus(); }, 30);
  }

  document.getElementById('nt-color-swatches').addEventListener('click', function (e) {
    var sw = e.target && e.target.closest('.nt-swatch');
    if (!sw) return;
    state.selectedColor = sw.getAttribute('data-color') || '#0056B3';
    var all = document.querySelectorAll('#nt-color-swatches .nt-swatch');
    for (var i = 0; i < all.length; i++) all[i].classList.toggle('is-active', all[i] === sw);
  });

  document.getElementById('nt-create-confirm').addEventListener('click', function () {
    var title = newTitleInput.value.trim();
    if (!title) {
      createError.hidden = false;
      newTitleInput.focus();
      return;
    }
    var desc = newDescInput.value.trim();
    var slug = 'subject-' + Date.now().toString(36);
    var newSubject = {
      id: slug,
      title: title,
      description: desc || title + ' 系统学习笔记。',
      color: state.selectedColor,
      updatedAt: todayStr(),
      content: '# 第一章 绪论\n\n## 第一节 核心概念\n\n在这里开始整理 **' + title + '** 的学习笔记。\n\n## 第二节 重点总结\n\n- 要点一\n- 要点二\n'
    };
    state.data.subjects.push(newSubject);
    persistLocal();
    closeAllModals();
    showToast('已创建科目「' + title + '」✓');
    openSubject(newSubject.id, true, 'edit');
  });

  // GitHub Sync Modal
  document.getElementById('nt-download-json-btn').addEventListener('click', function () {
    downloadFile('notes-data.json', JSON.stringify(state.data, null, 2) + '\n', 'application/json;charset=utf-8');
    showToast('已下载 notes-data.json');
  });
  syncPushBtn.addEventListener('click', pushToGitHub);

  // Close buttons & backdrop click on all modals
  document.querySelectorAll('[data-nt-close-modal]').forEach(function (btn) {
    btn.addEventListener('click', closeAllModals);
  });
  [pwdModal, createModal, syncModal].forEach(function (backdrop) {
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) closeAllModals();
    });
  });

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  window.addEventListener('popstate', applyHash);
  window.addEventListener('hashchange', applyHash);

  // Boot
  loadInitialData().then(function () {
    syncAuthUI();
    applyHash();
  });
})();
