/* ==========================================================================
   Mark Lab — app.js
   界面状态、实时渲染、草稿保存、快捷键与导入导出。
   Markdown 解析在 markdown.js（window.MarkLab）
   ========================================================================== */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };

  var root = document.documentElement;
  var reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  var darkMQ = window.matchMedia('(prefers-color-scheme: dark)');
  var THEME_KEY = 'alambda.theme';
  var STORE_KEY = 'marklab.doc.v1';
  var DEFAULT_TITLE = '纸上集';
  var MAX_FILE_SIZE = 5 * 1024 * 1024;

  var el = {
    themeBtn: $('#themeBtn'),
    docTitle: $('#docTitle'),
    barMeta: $('#barMeta'),
    copyBtn: $('#copyBtn'),
    exportBtn: $('#exportBtn'),
    tabEdit: $('#tabEdit'),
    tabPreview: $('#tabPreview'),
    work: $('#work'),
    saveState: $('#saveState'),
    editor: $('#editor'),
    editorMeta: $('#editorMeta'),
    modePreview: $('#modePreview'),
    modeHtml: $('#modeHtml'),
    copyFragmentBtn: $('#copyFragmentBtn'),
    previewScroll: $('#previewScroll'),
    preview: $('#preview'),
    htmlView: $('#htmlView'),
    htmlCode: $('#htmlCode'),
    statWords: $('#statWords'),
    statChars: $('#statChars'),
    statRead: $('#statRead'),
    dropOverlay: $('#dropOverlay'),
    toast: $('#toast'),
    sampleDoc: $('#sampleDoc')
  };

  var state = { title: DEFAULT_TITLE, text: '' };
  var renderedHtml = '';
  var toastTimer = 0;
  var saveTimer = 0;

  // ---------------------------------------------------------------- 小工具
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function inEditContext(target) {
    if (!target) return false;
    var tag = String(target.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
  }

  function toast(message, type, duration) {
    window.clearTimeout(toastTimer);
    el.toast.textContent = message;
    el.toast.className = 'toast is-on' +
      (type === 'error' ? ' is-error' : type === 'ok' ? ' is-ok' : '');
    if (duration !== 0) {
      toastTimer = window.setTimeout(function () {
        el.toast.classList.remove('is-on');
      }, duration || 3200);
    }
  }

  // ---------------------------------------------------------------- 主题
  function readSavedTheme() {
    try { return localStorage.getItem(THEME_KEY) || localStorage.getItem('marklab.theme'); } catch (e) { return null; }
  }

  function applyTheme(theme) {
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    var isDark = theme === 'dark';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#0e0c15' : '#ffffff');
    if (el.themeBtn) {
      el.themeBtn.setAttribute('aria-label', isDark ? '切换到亮色主题' : '切换到暗色主题');
      el.themeBtn.title = isDark ? '切换到亮色主题（T）' : '切换到暗色主题（T）';
    }
  }

  function toggleTheme(origin) {
    var next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
    if (!document.startViewTransition || reduceMQ.matches) {
      applyTheme(next);
      return;
    }
    var x = origin && typeof origin.clientX === 'number' ? origin.clientX : window.innerWidth * 0.5;
    var y = origin && typeof origin.clientY === 'number' ? origin.clientY : 0;
    var r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    var vt = document.startViewTransition(function () { applyTheme(next); });
    vt.ready.then(function () {
      root.animate(
        {
          clipPath: [
            'circle(0px at ' + x + 'px ' + y + 'px)',
            'circle(' + r + 'px at ' + x + 'px ' + y + 'px)'
          ]
        },
        {
          duration: 620,
          easing: 'cubic-bezier(.16,1,.3,1)',
          pseudoElement: '::view-transition-new(root)'
        }
      );
    }).catch(function () {});
  }

  el.themeBtn.addEventListener('click', function (e) { toggleTheme(e); });

  var onSystemTheme = function (e) {
    if (!readSavedTheme()) applyTheme(e.matches ? 'dark' : 'light');
  };
  if (darkMQ.addEventListener) darkMQ.addEventListener('change', onSystemTheme);
  else if (darkMQ.addListener) darkMQ.addListener(onSystemTheme);

  // ---------------------------------------------------------------- 渲染与统计
  function computeStats(text) {
    var clean = text || '';
    var cjkRe = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g;
    var cjk = (clean.match(cjkRe) || []).length;
    var latin = (clean.replace(cjkRe, ' ').match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length;
    var chars = clean.replace(/\s+/g, '').length;
    var words = cjk + latin;
    var body = clean.replace(/\n+$/, '');
    return {
      words: words,
      chars: chars,
      minutes: words ? Math.max(1, Math.ceil(cjk / 300 + latin / 220)) : 0,
      lines: body ? body.split('\n').length : 0
    };
  }

  function render() {
    var text = el.editor.value;
    state.text = text;
    var html = window.MarkLab.render(text);
    renderedHtml = html;
    el.preview.innerHTML = html;
    addCodeCopyButtons(el.preview);
    if (html) el.htmlCode.innerHTML = window.MarkLab.highlight(html, 'html');
    else el.htmlCode.innerHTML = '<span class="html-empty">— 还没有可以输出的 HTML —</span>';
    var stats = computeStats(text);
    el.statWords.textContent = stats.words;
    el.statChars.textContent = stats.chars;
    el.statRead.textContent = stats.minutes;
    el.editorMeta.textContent = stats.lines + ' 行';
    el.barMeta.textContent = stats.words + ' WORDS · ' + stats.minutes + ' MIN';
  }

  function syncTitleChrome() {
    var name = state.title.trim() || '未命名文稿';
    document.title = name + ' — Mark Lab';
  }

  // ---------------------------------------------------------------- 草稿存取
  function loadDraft() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (data && typeof data.text === 'string') return data;
    } catch (e) {}
    return null;
  }

  function saveDraftNow() {
    window.clearTimeout(saveTimer);
    saveTimer = 0;
    state.title = el.docTitle.value.trim();
    state.text = el.editor.value;
    var ok = true;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ title: state.title, text: state.text, at: Date.now() }));
    } catch (e) { ok = false; }
    var d = new Date();
    el.saveState.textContent = ok ? ('已保存 · ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes())) : '仅本次会话';
  }

  function scheduleSave() {
    el.saveState.textContent = '正在保存…';
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveDraftNow, 450);
  }

  // ---------------------------------------------------------------- 滚动同步
  var syncTarget = null;
  var syncTimer = 0;

  function syncScroll(from, to) {
    var max = from.scrollHeight - from.clientHeight;
    var tmax = to.scrollHeight - to.clientHeight;
    if (max <= 0 || tmax <= 0) return;
    syncTarget = to;
    to.scrollTop = (from.scrollTop / max) * tmax;
    window.clearTimeout(syncTimer);
    syncTimer = window.setTimeout(function () { syncTarget = null; }, 70);
  }

  el.editor.addEventListener('scroll', function () {
    if (syncTarget === el.editor) return;
    syncScroll(el.editor, el.previewScroll);
  }, { passive: true });

  el.previewScroll.addEventListener('scroll', function () {
    if (syncTarget === el.previewScroll) return;
    syncScroll(el.previewScroll, el.editor);
  }, { passive: true });

  // ---------------------------------------------------------------- 预览模式与窄屏视图
  function setMode(next) {
    var isHtml = next === 'html';
    el.preview.hidden = isHtml;
    el.htmlView.hidden = !isHtml;
    el.modePreview.classList.toggle('is-on', !isHtml);
    el.modeHtml.classList.toggle('is-on', isHtml);
    el.modePreview.setAttribute('aria-selected', String(!isHtml));
    el.modeHtml.setAttribute('aria-selected', String(isHtml));
    el.previewScroll.scrollTop = 0;
  }

  el.modePreview.addEventListener('click', function () { setMode('preview'); });
  el.modeHtml.addEventListener('click', function () { setMode('html'); });

  function setView(view) {
    var v = view === 'preview' ? 'preview' : 'edit';
    el.work.dataset.view = v;
    el.tabEdit.classList.toggle('is-on', v === 'edit');
    el.tabPreview.classList.toggle('is-on', v === 'preview');
    el.tabEdit.setAttribute('aria-selected', String(v === 'edit'));
    el.tabPreview.setAttribute('aria-selected', String(v === 'preview'));
  }

  el.tabEdit.addEventListener('click', function () { setView('edit'); el.editor.focus(); });
  el.tabPreview.addEventListener('click', function () { setView('preview'); });

  // ---------------------------------------------------------------- 复制与导出
  function copyText(text, okMsg, onDone) {
    function done() {
      if (typeof onDone === 'function') onDone();
      toast(okMsg, 'ok');
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try { ta.setSelectionRange(0, ta.value.length); } catch (e) {}
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      if (ok) done(); else toast('复制失败，请手动选择复制', 'error');
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  function copyFragment() {
    if (!renderedHtml) { toast('还没有可以复制的 HTML', 'error'); return; }
    copyText(renderedHtml, '已复制 HTML 片段');
  }

  el.copyBtn.addEventListener('click', copyFragment);
  el.copyFragmentBtn.addEventListener('click', copyFragment);

  // 代码块右上角的复制按钮（预览时动态注入，不污染复制/导出的语义 HTML）
  var CODE_COPY_HTML = '<button type="button" class="code-copy" aria-label="复制代码" title="复制代码">' +
    '<svg class="icon-copy" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11"/><path d="M15.5 8.5v-4h-11v11h4"/></svg>' +
    '<svg class="icon-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>' +
    '<span class="code-copy__txt">复制</span></button>';

  function addCodeCopyButtons(root) {
    var blocks = root.querySelectorAll('.code-block');
    for (var i = 0; i < blocks.length; i++) {
      if (blocks[i].querySelector('.code-copy')) continue;
      blocks[i].insertAdjacentHTML('beforeend', CODE_COPY_HTML);
    }
  }

  function markCodeCopied(btn) {
    if (!btn) return;
    var txt = btn.querySelector('.code-copy__txt');
    btn.classList.add('is-copied');
    if (txt) txt.textContent = '已复制';
    btn.setAttribute('aria-label', '已复制');
    if (btn._copyTimer) window.clearTimeout(btn._copyTimer);
    btn._copyTimer = window.setTimeout(function () {
      btn.classList.remove('is-copied');
      if (txt) txt.textContent = '复制';
      btn.setAttribute('aria-label', '复制代码');
    }, 1800);
  }

  el.preview.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('.code-copy') : null;
    if (!btn) return;
    var block = btn.closest('.code-block');
    var codeEl = block && block.querySelector('pre code');
    if (!codeEl) return;
    copyText(codeEl.textContent, '代码已复制', function () { markCodeCopied(btn); });
  });

  function safeFileName(name) {
    var s = String(name || '').trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').slice(0, 60).trim();
    return s || '未命名文稿';
  }

  function downloadFile(filename, content, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 800);
  }

  var EXPORT_CSS = `
:root{color-scheme:light;--paper:#ffffff;--paper-2:#faf9fe;--wash:#f5f3fb;--ink:#15121d;--ink-2:#514b60;--ink-3:#8a8497;--line:#e6e3ef;--line-2:#f1eff7;--line-strong:#d7d2e4;--accent:#6b4bff;--c2:#d81b60;--c3:#e58a00;--c4:#1f6f5c;--star:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M12 0C12.9 7.9 16.1 11.1 24 12C16.1 12.9 12.9 16.1 12 24C11.1 16.1 7.9 12.9 0 12C7.9 11.1 11.1 7.9 12 0Z'/%3E%3C/svg%3E");}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--paper:#0e0c15;--paper-2:#141120;--wash:#17131f;--ink:#f1eff8;--ink-2:#aea8bf;--ink-3:#78728c;--line:#272235;--line-2:#1c1828;--line-strong:#3a3350;--accent:#8d6dff;--c2:#ff7fb4;--c3:#ffb055;--c4:#4fbf9a;}}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font-family:"Urbanist",-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;font-size:15.5px;line-height:1.9;-webkit-font-smoothing:antialiased}
::selection{background:rgba(162,75,255,.2)}
.prose{max-width:780px;margin:0 auto;padding:clamp(36px,6vw,64px) clamp(20px,4vw,32px) 88px;overflow-wrap:break-word;word-break:break-word}
.prose>:first-child{margin-top:0}.prose>:last-child{margin-bottom:0}
.prose h1,.prose h2,.prose h3,.prose h4,.prose h5,.prose h6{margin:1.9em 0 .75em;font-weight:650;line-height:1.3;letter-spacing:-.02em;color:var(--ink)}
.prose h1{position:relative;margin-bottom:.7em;padding:0 0 .5em 1.26em;border-bottom:1px solid var(--line);font-size:clamp(1.75rem,5vw,2.3rem);line-height:1.2;letter-spacing:-.035em}
.prose h1::before{content:"";position:absolute;left:0;top:.26em;width:.68em;height:.68em;background:var(--accent);-webkit-mask:var(--star) center/contain no-repeat;mask:var(--star) center/contain no-repeat}
.prose h2{position:relative;margin-top:2.1em;padding:1em 0 0 1.16em;border-top:1px solid var(--line);font-size:1.42rem;letter-spacing:-.025em}
.prose h2::before{content:"";position:absolute;left:.02em;top:1.36em;width:.58em;height:.58em;background:var(--accent);-webkit-mask:var(--star) center/contain no-repeat;mask:var(--star) center/contain no-repeat}
.prose h1+h2{margin-top:0;padding-top:0;border-top:0}.prose h1+h2::before{top:.36em}
.prose h2+h3{margin-top:1.15em}.prose h3{font-size:1.16rem}.prose h4{font-size:1rem}.prose h5{font-size:.92rem}
.prose h6{font-family:ui-monospace,"SF Mono",Consolas,monospace;font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--ink-3)}
.prose p{margin:0 0 1.15em}
.prose a{color:var(--accent);text-decoration:underline;text-decoration-color:color-mix(in srgb,var(--accent) 38%,transparent);text-underline-offset:.24em}
.prose strong{font-weight:700}.prose em{font-style:italic}.prose del{color:var(--ink-3)}
.prose mark{padding:0 .22em;background:color-mix(in srgb,var(--accent) 18%,transparent);color:var(--ink)}
.prose img{display:block;max-width:100%;height:auto;margin:1.5em auto;border:1px solid var(--line);background:var(--paper-2)}
.prose hr{margin:2.2em 0;border:0;border-top:1px solid var(--line)}
.prose .link-card{display:flex;align-items:center;gap:14px;margin:1.5em 0;padding:14px 16px;border:1px solid var(--line);background:var(--paper-2);color:var(--ink);text-decoration:none;transition:border-color .28s ease,background-color .28s ease,transform .28s ease,box-shadow .28s ease}
.prose .link-card+.link-card{margin-top:0}
.prose .link-card:hover{border-color:var(--accent);background:var(--paper);color:var(--ink);text-decoration:none;transform:translateY(-2px);box-shadow:0 14px 30px -22px var(--accent),0 0 0 1px color-mix(in srgb,var(--accent) 16%,transparent)}
.prose .link-card__icon{display:grid;place-items:center;flex:none;width:46px;height:46px;border:1px solid color-mix(in srgb,var(--accent) 34%,var(--line));background:var(--paper);transition:background-color .28s ease,border-color .28s ease}
.prose .link-card__icon::before{content:"";width:22px;height:22px;background:var(--accent);-webkit-mask:var(--star) center/contain no-repeat;mask:var(--star) center/contain no-repeat;transition:transform .45s cubic-bezier(.16,1,.3,1),background-color .28s ease}
.prose .link-card:hover .link-card__icon{border-color:var(--accent);background:var(--accent)}.prose .link-card:hover .link-card__icon::before{background:#fff;transform:rotate(90deg)}
.prose .link-card__body{display:flex;flex-direction:column;gap:4px;flex:1;min-width:0}
.prose .link-card__title{display:-webkit-box;overflow:hidden;font-size:15px;font-weight:650;line-height:1.45;letter-spacing:-.005em;color:var(--ink);overflow-wrap:anywhere;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.prose .link-card__title code{padding:0;border:0;background:transparent;font-size:.88em}
.prose .link-card__url{display:flex;align-items:baseline;min-width:0;overflow:hidden;font-family:"Lekton",ui-monospace,"SF Mono",Consolas,monospace;font-size:10.5px;line-height:1.5;letter-spacing:.04em;color:var(--ink-3);white-space:nowrap}
.prose .link-card__host{flex:none;max-width:100%;overflow:hidden;text-overflow:ellipsis;color:var(--ink-2)}.prose .link-card__path{min-width:0;overflow:hidden;text-overflow:ellipsis}
.prose .link-card__go{display:grid;place-items:center;flex:none;width:36px;height:36px;border:1px solid var(--line);background:var(--paper);color:var(--ink-3);transition:color .28s ease,border-color .28s ease,background-color .28s ease}
.prose .link-card__go svg{width:16px;height:16px;transition:transform .28s ease}.prose .link-card:hover .link-card__go{border-color:var(--accent);background:var(--accent);color:#fff}.prose .link-card:hover .link-card__go svg{transform:translate(2px,-2px)}
.prose code{padding:.1em .36em;border:1px solid var(--line);background:var(--wash);font-family:"Lekton",ui-monospace,"SF Mono",Consolas,monospace;font-size:.84em;color:var(--ink)}
.prose blockquote{position:relative;margin:1.4em 0;padding:14px 52px 14px 18px;border-left:2px solid var(--accent);background:var(--paper-2);color:var(--ink-2)}
.prose blockquote::after{content:"";position:absolute;top:12px;right:12px;width:24px;height:24px;background:color-mix(in srgb,var(--accent) 44%,transparent);-webkit-mask:var(--star) center/contain no-repeat;mask:var(--star) center/contain no-repeat}
.prose blockquote>:first-child{margin-top:0}.prose blockquote>:last-child{margin-bottom:0}.prose blockquote p{margin:.35em 0}.prose blockquote blockquote{margin:.8em 0;background:transparent}
.prose ul,.prose ol{margin:0 0 1.2em;padding-left:1.5em}.prose li{margin:.3em 0;padding-left:.15em}.prose li::marker{color:var(--accent);font-weight:600}.prose li>p{margin:.35em 0}.prose li>p:first-child{margin-top:0}.prose li>p:last-child{margin-bottom:0}.prose li>ul,.prose li>ol{margin:.35em 0 .4em}
.prose li.task-item{display:flex;align-items:flex-start;gap:.65em;margin-left:-1.5em;padding-left:0;list-style:none}.prose .task-body{flex:1;min-width:0}.prose .task-body>:first-child{margin-top:0}.prose .task-body>:last-child{margin-bottom:0}
.prose .task-check{-webkit-appearance:none;appearance:none;display:inline-grid;place-content:center;flex:none;width:14px;height:14px;margin:.46em 0 0;border:1px solid var(--line-strong);background:var(--paper);opacity:1}.prose .task-check:checked{border-color:var(--accent);background:var(--accent)}.prose .task-check:checked::before{content:"";width:8px;height:4px;border-left:1.6px solid #fff;border-bottom:1.6px solid #fff;transform:rotate(-45deg) translate(1px,-1px)}
.prose .code-block{position:relative;margin:1.4em 0;border:1px solid var(--line);background:var(--paper-2)}
.prose .code-block pre{margin:0;padding:42px 18px 16px;overflow-x:auto;font-family:"Lekton",ui-monospace,"SF Mono",Consolas,monospace;font-size:12.5px;line-height:1.78;tab-size:2;color:var(--ink)}
.prose .code-block code{display:block;padding:0;border:0;background:none;font-family:inherit;font-size:inherit;white-space:pre;overflow-wrap:normal}
.prose .code-lang{position:absolute;top:0;left:0;display:inline-flex;align-items:center;height:30px;padding:0 11px;border-right:1px solid var(--line);border-bottom:1px solid var(--line);background:var(--paper);font-family:"Lekton",ui-monospace,"SF Mono",Consolas,monospace;font-size:8.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--ink-3);pointer-events:none}
.prose .code-copy{position:absolute;top:0;right:0;display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 11px;border:0;border-left:1px solid var(--line);border-bottom:1px solid var(--line);background:var(--paper);font-family:"Lekton",ui-monospace,"SF Mono",Consolas,monospace;font-size:10px;font-weight:700;letter-spacing:.08em;color:var(--ink-3);cursor:pointer;white-space:nowrap;transition:color .28s ease,background-color .28s ease}
.prose .code-copy svg{width:12px;height:12px;flex:none}.prose .code-copy .icon-check{display:none}.prose .code-copy:hover{color:var(--accent);background:var(--paper-2)}.prose .code-copy.is-copied{color:var(--c4)}.prose .code-copy.is-copied .icon-copy{display:none}.prose .code-copy.is-copied .icon-check{display:block}
.prose .tok-com{color:var(--ink-3)}.prose .tok-str{color:color-mix(in srgb,var(--c4) 82%,var(--ink) 18%)}.prose .tok-num{color:color-mix(in srgb,var(--c3) 76%,var(--ink) 24%)}.prose .tok-key{color:var(--accent);font-weight:700}.prose .tok-lit{color:color-mix(in srgb,var(--c2) 76%,var(--ink) 24%)}.prose .tok-fn{color:color-mix(in srgb,var(--c2) 58%,var(--accent) 42%)}.prose .tok-tag{color:color-mix(in srgb,var(--c2) 76%,var(--ink) 24%)}.prose .tok-attr{color:var(--accent)}.prose .tok-pun{color:var(--ink-3)}
.prose .table-wrap{margin:1.4em 0;overflow-x:auto;border:1px solid var(--line);background:var(--paper)}
.prose table{width:100%;border-collapse:collapse;font-size:13.5px;line-height:1.65}
.prose th,.prose td{padding:10px 14px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
.prose th{background:var(--paper-2);font-family:ui-monospace,"SF Mono",Consolas,monospace;font-size:9.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-2);white-space:nowrap}
.prose tbody tr:last-child td{border-bottom:0}
@media (max-width:640px){.prose{font-size:15px;line-height:1.85;padding:28px 18px 64px}.prose h1{font-size:1.65rem}.prose h2{font-size:1.28rem}.prose blockquote{padding:12px 44px 12px 14px}.prose blockquote::after{top:10px;right:10px;width:20px;height:20px}.prose .link-card{gap:11px;padding:12px}.prose .link-card__icon{width:40px;height:40px}.prose .link-card__icon::before{width:19px;height:19px}.prose .link-card__go{width:32px;height:32px}.prose .link-card__title{font-size:14.5px}.prose .code-block pre{padding:40px 14px 14px;font-size:12px}.prose th,.prose td{padding:8px 10px}}
`;

  var EXPORT_SCRIPT = `(function(){document.addEventListener('click',function(e){var btn=e.target&&e.target.closest?e.target.closest('.code-copy'):null;if(!btn)return;var block=btn.closest('.code-block');var code=block&&block.querySelector('pre code');if(!code)return;var text=code.textContent;function mark(){var txt=btn.querySelector('.code-copy__txt');btn.classList.add('is-copied');if(txt)txt.textContent='已复制';btn.setAttribute('aria-label','已复制');clearTimeout(btn._copyTimer);btn._copyTimer=setTimeout(function(){btn.classList.remove('is-copied');if(txt)txt.textContent='复制';btn.setAttribute('aria-label','复制代码');},1800);}function fallback(){var ta=document.createElement('textarea');ta.value=text;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.top='-1000px';ta.style.opacity='0';document.body.appendChild(ta);ta.focus();ta.select();var ok=false;try{ok=document.execCommand('copy');}catch(err){}document.body.removeChild(ta);if(ok)mark();}if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(text).then(mark,fallback);}else{fallback();}});})();`;

  function buildDocument(title, articleHtml) {
    var safeTitle = window.MarkLab.escapeHtml(title || '未命名文稿');
    return '<!doctype html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
      '<title>' + safeTitle + '</title>\n' +
      '<meta name="generator" content="Mark Lab">\n' +
      '<meta name="color-scheme" content="light dark">\n' +
      '<style>\n' + EXPORT_CSS.trim() + '\n</style>\n' +
      '</head>\n<body>\n<article class="prose">\n' + (articleHtml || '') + '\n</article>\n' +
      '<script>\n' + EXPORT_SCRIPT + '\n</script>\n</body>\n</html>\n';
  }

  function articleForExport() {
    var tmp = document.createElement('div');
    tmp.innerHTML = renderedHtml;
    addCodeCopyButtons(tmp);
    return tmp.innerHTML;
  }

  el.exportBtn.addEventListener('click', function () {
    var title = el.docTitle.value.trim() || '未命名文稿';
    var doc = buildDocument(title, articleForExport());
    var filename = safeFileName(title) + '.html';
    downloadFile(filename, doc, 'text/html;charset=utf-8');
    toast('已导出 ' + filename, 'ok');
  });

  // ---------------------------------------------------------------- 拖入文件
  function loadDocument(text, title) {
    el.editor.value = String(text || '').replace(/\r\n?/g, '\n');
    if (typeof title === 'string' && title.trim()) {
      state.title = title.trim().slice(0, 80);
      el.docTitle.value = state.title;
      syncTitleChrome();
    }
    render();
    saveDraftNow();
    el.editor.scrollTop = 0;
    el.previewScroll.scrollTop = 0;
  }

  function readFile(file) {
    if (!file) return;
    if (file.size > MAX_FILE_SIZE) {
      toast('文件太大啦，上限是 5 MB', 'error');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var name = String(file.name || '未命名文稿').replace(/\.[^.]+$/, '');
      loadDocument(String(reader.result || ''), name);
      toast('已载入 ' + file.name, 'ok');
    };
    reader.onerror = function () { toast('读取文件失败', 'error'); };
    reader.readAsText(file, 'utf-8');
  }

  function hasFileDrag(e) {
    var dt = e.dataTransfer;
    if (!dt) return false;
    var types = dt.types || [];
    for (var i = 0; i < types.length; i++) if (types[i] === 'Files') return true;
    return false;
  }

  window.addEventListener('dragenter', function (e) {
    if (!hasFileDrag(e)) return;
    e.preventDefault();
    el.dropOverlay.classList.add('is-on');
  });
  window.addEventListener('dragover', function (e) {
    if (!hasFileDrag(e)) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'copy'; } catch (err) {}
    el.dropOverlay.classList.add('is-on');
  });
  window.addEventListener('dragleave', function (e) {
    if (e.relatedTarget) return;
    el.dropOverlay.classList.remove('is-on');
  });
  window.addEventListener('drop', function (e) {
    if (!hasFileDrag(e)) return;
    e.preventDefault();
    el.dropOverlay.classList.remove('is-on');
    var files = e.dataTransfer.files;
    if (files && files.length) readFile(files[0]);
  });

  // ---------------------------------------------------------------- 编辑辅助
  function applyEdit(from, to, inserted, selStart, selEnd) {
    var ta = el.editor;
    ta.setRangeText(inserted, from, to, 'end');
    if (typeof selStart === 'number') {
      ta.setSelectionRange(from + selStart, from + (typeof selEnd === 'number' ? selEnd : selStart));
    } else {
      var p = from + inserted.length;
      ta.setSelectionRange(p, p);
    }
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function wrapSelection(before, after, placeholder) {
    var ta = el.editor;
    ta.focus();
    var start = ta.selectionStart;
    var end = ta.selectionEnd;
    var selected = ta.value.slice(start, end);
    var inner = selected || placeholder;
    applyEdit(start, end, before + inner + after, before.length, before.length + inner.length);
  }

  function insertLink() {
    var ta = el.editor;
    ta.focus();
    var start = ta.selectionStart;
    var end = ta.selectionEnd;
    var selected = ta.value.slice(start, end).trim();
    var label = selected || '链接文字';
    var url = 'https://';
    var inserted = '[' + label + '](' + url + ')';
    var urlStart = 1 + label.length + 2;
    if (selected) {
      applyEdit(start, end, inserted, urlStart, urlStart + url.length);
    } else {
      applyEdit(start, end, inserted, 1, 1 + label.length);
    }
  }

  function handleEnter(e) {
    var ta = el.editor;
    if (ta.selectionStart !== ta.selectionEnd) return;
    var pos = ta.selectionStart;
    var val = ta.value;
    var lineStart = val.lastIndexOf('\n', pos - 1) + 1;
    var lineEnd = val.indexOf('\n', pos);
    if (lineEnd === -1) lineEnd = val.length;
    var before = val.slice(lineStart, pos);
    var after = val.slice(pos, lineEnd);
    if (after.trim() !== '') return;

    var m = before.match(/^(\s*)(?:([-+*])|(\d+)([.)]))[ \t]+(\[[ xX]\][ \t]+)?(.*)$/);
    if (m) {
      e.preventDefault();
      if (!m[6].trim()) {
        applyEdit(lineStart, pos, '', 0, 0);
        return;
      }
      var indent = m[1];
      var marker = m[2] ? (m[2] + ' ') : ((parseInt(m[3], 10) + 1) + m[4] + ' ');
      var next = indent + marker + (m[5] ? '[ ] ' : '');
      applyEdit(pos, pos, '\n' + next, next.length + 1, next.length + 1);
      return;
    }

    var q = before.match(/^(\s*>[ \t]?)(.*)$/);
    if (q) {
      e.preventDefault();
      if (!q[2].trim()) {
        applyEdit(lineStart, pos, '', 0, 0);
        return;
      }
      applyEdit(pos, pos, '\n' + q[1], q[1].length + 1, q[1].length + 1);
    }
  }

  function handleTab(e) {
    var ta = el.editor;
    e.preventDefault();
    var start = ta.selectionStart;
    var end = ta.selectionEnd;
    var val = ta.value;

    if (!e.shiftKey && start === end) {
      applyEdit(start, end, '  ', 2, 2);
      return;
    }

    var ls = val.lastIndexOf('\n', start - 1) + 1;
    var blockEnd = end;
    if (end > start && val.charAt(end - 1) === '\n') blockEnd = end - 1;
    var block = val.slice(ls, blockEnd);
    var lines = block.split('\n');

    if (!e.shiftKey) {
      var added = 0;
      var indented = lines.map(function (l) {
        added += 2;
        return '  ' + l;
      }).join('\n');
      ta.setRangeText(indented, ls, blockEnd, 'end');
      ta.setSelectionRange(start + 2, Math.max(start + 2, end + added));
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }

    var removedTotal = 0;
    var firstRemoved = 0;
    var outdented = lines.map(function (l, idx) {
      var mm = l.match(/^ {1,2}/);
      var r = mm ? mm[0].length : 0;
      if (idx === 0) firstRemoved = r;
      removedTotal += r;
      return l.slice(r);
    }).join('\n');
    if (!removedTotal) return;
    ta.setRangeText(outdented, ls, blockEnd, 'end');
    ta.setSelectionRange(Math.max(ls, start - firstRemoved), Math.max(ls, end - removedTotal));
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  el.editor.addEventListener('keydown', function (e) {
    if (e.isComposing || e.keyCode === 229) return;
    var mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey) {
      var k = String(e.key || '').toLowerCase();
      if (k === 'b') { e.preventDefault(); wrapSelection('**', '**', '加粗文字'); return; }
      if (k === 'i') { e.preventDefault(); wrapSelection('*', '*', '斜体文字'); return; }
      if (k === 'k') { e.preventDefault(); insertLink(); return; }
      return;
    }
    if (e.altKey) return;
    if (e.key === 'Tab') { handleTab(e); return; }
    if (e.key === 'Enter' && !e.shiftKey) { handleEnter(e); return; }
  });

  // ---------------------------------------------------------------- 顶栏快捷键
  window.addEventListener('keydown', function (e) {
    if (e.defaultPrevented) return;
    var mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && String(e.key || '').toLowerCase() === 's') {
      e.preventDefault();
      saveDraftNow();
      toast('草稿已保存到本地', 'ok');
      return;
    }
    if (mod || e.altKey) return;
    if (inEditContext(e.target)) return;
    if (String(e.key || '').toLowerCase() === 't') {
      e.preventDefault();
      toggleTheme(e);
    }
  }, { passive: false });

  // ---------------------------------------------------------------- 绑定输入
  el.editor.addEventListener('input', function () {
    render();
    scheduleSave();
  });

  el.docTitle.addEventListener('input', function () {
    state.title = el.docTitle.value.trim();
    syncTitleChrome();
    scheduleSave();
  });
  el.docTitle.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      el.docTitle.blur();
    }
  });
  el.docTitle.addEventListener('blur', function () {
    state.title = el.docTitle.value.trim();
    syncTitleChrome();
    scheduleSave();
  });

  window.addEventListener('pagehide', function () {
    if (saveTimer || el.saveState.textContent === '正在保存…') saveDraftNow();
  });

  // ---------------------------------------------------------------- 初始化
  var sampleText = el.sampleDoc
    ? el.sampleDoc.textContent.replace(/^\n+/, '').replace(/\s+$/, '') + '\n'
    : '';
  var draft = loadDraft();
  if (draft) {
    state.title = typeof draft.title === 'string' ? draft.title : DEFAULT_TITLE;
    el.editor.value = draft.text;
    el.saveState.textContent = '已恢复草稿';
  } else {
    state.title = DEFAULT_TITLE;
    el.editor.value = sampleText;
    el.saveState.textContent = '已自动保存';
  }
  el.docTitle.value = state.title;
  syncTitleChrome();
  setMode('preview');
  setView('edit');
  render();
})();
