/* ==========================================================================
   Glyph Lab — app.js
   界面状态、拖放、渲染与交互。字体解析在 font-parse.js
   ========================================================================== */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };

  var root = document.documentElement;
  var reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  var darkMQ = window.matchMedia('(prefers-color-scheme: dark)');
  var THEME_KEY = 'alambda.theme';
  var MAX_FONTS = 500;
  var MAX_FILE_SIZE = (window.GlyphFontParse && window.GlyphFontParse.MAX_FILE_SIZE) || 80 * 1024 * 1024;
  var SAMPLE_MIN = 8;
  var SAMPLE_MAX = 220;
  var SAMPLE_DEFAULT = 24;

  var el = {
    themeBtn: $('#themeBtn'),
    openBtn: $('#openBtn'),
    dropzone: $('#dropzone'),
    fileInput: $('#fileInput'),
    dropOverlay: $('#dropOverlay'),
    toast: $('#toast'),
    fontCount: $('#fontCount'),
    fontPicker: $('#fontPicker'),
    fontSelect: $('#fontSelect'),
    fontSelectLabel: $('#fontSelectLabel'),
    fontMenu: $('#fontMenu'),
    previewEmpty: $('#previewEmpty'),
    studio: $('#studio'),
    fontName: $('#fontName'),
    fontMeta: $('#fontMeta'),
    fontBadges: $('#fontBadges'),
    removeBtn: $('#removeBtn'),
    display: $('#display'),
    sampleInput: $('#sampleInput'),
    displayCount: $('#displayCount'),
    presets: $('#presets'),
    sizeRange: $('#sizeRange'),
    sizeValue: $('#sizeValue'),
    metaList: $('#metaList'),
    axesEmpty: $('#axesEmpty'),
    axesEmptyTitle: $('#axesEmptyTitle'),
    axesNote: $('#axesNote'),
    axesPanel: $('#axesPanel'),
    resetAxes: $('#resetAxes'),
    instances: $('#instances'),
    instancesNote: $('#instancesNote'),
    instancesSelect: $('#instancesSelect'),
    axesGrid: $('#axesGrid'),
    secondary: $('#chars'),
    charsNote: $('#charsNote'),
    charsPanel: $('#charsPanel'),
    charGroups: $('#charGroups'),
    coverage: $('#coverage'),
    coverageInput: $('#coverageInput'),
    coverageSummary: $('#coverageSummary'),
    coverageResult: $('#coverageResult')
  };

  var fonts = [];
  var activeId = null;
  var seq = 0;
  var loadChain = Promise.resolve();
  var toastTimer = 0;
  /* 默认字号 24px，各端一致；滑杆范围 8–220 */
  var sampleSize = SAMPLE_DEFAULT;

  // ---------------------------------------------------------------- 小工具
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function fmtInt(n) {
    if (!isFinite(n)) return '—';
    try { return new Intl.NumberFormat('en-US').format(n); }
    catch (e) { return String(n); }
  }

  function formatBytes(n) {
    if (!isFinite(n) || n < 0) return '—';
    if (n < 1024) return n + ' B';
    var kb = n / 1024;
    if (kb < 1024) return (kb < 10 ? kb.toFixed(1) : Math.round(kb)) + ' KB';
    var mb = kb / 1024;
    return (mb < 10 ? mb.toFixed(1) : Math.round(mb)) + ' MB';
  }

  function shortText(value, max) {
    var s = String(value || '').replace(/\s+/g, ' ').trim();
    if (!s) return '';
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
  }

  function activeFont() {
    for (var i = 0; i < fonts.length; i++) {
      if (fonts[i].id === activeId) return fonts[i];
    }
    return null;
  }

  function switchFontByStep(step) {
    if (fonts.length < 2) return false;
    var index = -1;
    for (var i = 0; i < fonts.length; i++) {
      if (fonts[i].id === activeId) { index = i; break; }
    }
    if (index === -1) index = 0;
    var nextIndex = (index + step + fonts.length) % fonts.length;
    if (nextIndex === index) return false;
    activeId = fonts[nextIndex].id;
    renderAll();
    return true;
  }

  function isLikelyFontName(name) {
    return /\.(ttf|otf|woff2?|ttc)$/i.test(String(name || ''));
  }

  function isLikelyFont(file) {
    if (isLikelyFontName(file.name)) return true;
    return /font|opentype|truetype|woff/.test(String(file.type || '').toLowerCase());
  }

  function setVar(name, value) {
    root.style.setProperty(name, value);
  }

  // ---------------------------------------------------------------- toast
  function toast(message, type, duration) {
    window.clearTimeout(toastTimer);
    el.toast.textContent = message;
    el.toast.className = 'toast is-on' +
      (type === 'error' ? ' is-error' : type === 'ok' ? ' is-ok' : '');
    if (duration !== 0) {
      toastTimer = window.setTimeout(function () {
        el.toast.classList.remove('is-on');
      }, duration || 3400);
    }
  }

  // ---------------------------------------------------------------- 主题
  function readSavedTheme() {
    try { return localStorage.getItem(THEME_KEY) || localStorage.getItem('glyphlab.theme'); } catch (e) { return null; }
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

  function inEditContext(target) {
    if (!target) return false;
    var tag = String(target.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
  }

  el.themeBtn.addEventListener('click', function (e) { toggleTheme(e); });

  window.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    if (inEditContext(e.target)) return;
    var key = String(e.key || '').toLowerCase();
    if (key === 't' || (e.shiftKey && key === 'a')) {
      e.preventDefault();
      toggleTheme(e);
    }
  }, { passive: false });

  var onSystemTheme = function (e) {
    if (!readSavedTheme()) applyTheme(e.matches ? 'dark' : 'light');
  };
  if (darkMQ.addEventListener) darkMQ.addEventListener('change', onSystemTheme);
  else if (darkMQ.addListener) darkMQ.addListener(onSystemTheme);

  // ---------------------------------------------------------------- 文件入口
  function openPicker() {
    el.fileInput.value = '';
    el.fileInput.click();
  }

  el.openBtn.addEventListener('click', openPicker);

  el.dropzone.addEventListener('click', openPicker);
  el.dropzone.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPicker();
    }
  });

  el.fileInput.addEventListener('change', function () {
    if (el.fileInput.files && el.fileInput.files.length) queueFiles(el.fileInput.files);
    el.fileInput.value = '';
  });

  var dragDepth = 0;
  function hasFileDrag(e) {
    var dt = e.dataTransfer;
    if (!dt) return false;
    var types = dt.types;
    if (!types) return true;
    for (var i = 0; i < types.length; i++) {
      if (types[i] === 'Files') return true;
    }
    return false;
  }

  function showDropOverlay() { el.dropOverlay.classList.add('is-on'); }
  function hideDropOverlay() {
    dragDepth = 0;
    el.dropOverlay.classList.remove('is-on');
  }

  window.addEventListener('dragenter', function (e) {
    if (!hasFileDrag(e)) return;
    e.preventDefault();
    dragDepth++;
    showDropOverlay();
  });

  window.addEventListener('dragover', function (e) {
    if (!hasFileDrag(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });

  window.addEventListener('dragleave', function (e) {
    if (!hasFileDrag(e)) return;
    if (dragDepth > 0) dragDepth--;
    if (dragDepth <= 0) hideDropOverlay();
  });

  var MAX_DROP_DEPTH = 16;

  /* 递归读取拖入的文件夹（FileSystemEntry），把其中所有字体文件收集起来 */
  function collectEntryFiles(entry, out, depth) {
    return new Promise(function (resolve) {
      if (!entry || depth > MAX_DROP_DEPTH) { resolve(); return; }
      if (entry.isFile) {
        if (!isLikelyFontName(entry.name)) { resolve(); return; }
        entry.file(function (file) {
          if (isLikelyFont(file)) out.push(file);
          resolve();
        }, function () { resolve(); });
        return;
      }
      if (!entry.isDirectory) { resolve(); return; }
      var reader = entry.createReader();
      var children = [];
      function readNext() {
        reader.readEntries(function (batch) {
          if (!batch || !batch.length) {
            var chain = Promise.resolve();
            children.forEach(function (child) {
              chain = chain.then(function () { return collectEntryFiles(child, out, depth + 1); });
            });
            chain.then(resolve, resolve);
            return;
          }
          children = children.concat(Array.prototype.slice.call(batch));
          readNext();
        }, function () { resolve(); });
      }
      readNext();
    });
  }

  function collectEntryRoots(entries) {
    var out = [];
    var chain = Promise.resolve();
    entries.forEach(function (entry) {
      chain = chain.then(function () { return collectEntryFiles(entry, out, 0); });
    });
    return chain.then(function () { return out; });
  }

  window.addEventListener('drop', function (e) {
    var dt = e.dataTransfer;
    if (!dt) return;
    var files = dt.files ? Array.prototype.slice.call(dt.files) : [];
    var entries = [];
    var hasDirectory = false;
    var items = dt.items;
    if (items && items.length) {
      for (var i = 0; i < items.length; i++) {
        var item = items[i];
        if (!item || item.kind !== 'file') continue;
        var entry = null;
        try { entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null; } catch (err) { entry = null; }
        if (!entry) continue;
        entries.push(entry);
        if (entry.isDirectory) hasDirectory = true;
      }
    }
    if (!hasDirectory && !files.length && !entries.length) return;
    e.preventDefault();
    hideDropOverlay();

    /* 普通文件直接走原路径；包含文件夹时递归收集字体（可混合拖入） */
    if (!hasDirectory && files.length) {
      queueFiles(files);
      return;
    }
    if (hasDirectory) toast('正在读取拖入的字体…', 'info', 0);
    collectEntryRoots(entries).then(function (collected) {
      if (collected.length) {
        queueFiles(collected);
      } else {
        toast('拖入的文件或文件夹里没有找到字体哦。支持 .ttf / .otf / .woff / .woff2。', 'error', 4200);
      }
    }).catch(function (err) {
      console.error('[GlyphLab]', err);
      toast('读取文件夹时出了点问题：' + (err && err.message ? err.message : '未知错误'), 'error', 4500);
    });
  });

  window.addEventListener('dragend', hideDropOverlay);
  window.addEventListener('blur', hideDropOverlay);

  function queueFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    loadChain = loadChain.then(function () {
      return processFiles(files);
    }).catch(function (err) {
      console.error('[GlyphLab]', err);
      toast('读取时出了点问题：' + (err && err.message ? err.message : '未知错误'), 'error', 4500);
    });
  }

  function evictOldestFont() {
    var oldest = fonts.shift();
    if (!oldest) return null;
    try { document.fonts.delete(oldest.face); } catch (e) {}
    if (activeId === oldest.id) activeId = fonts.length ? fonts[0].id : null;
    return oldest;
  }

  async function processFiles(files) {
    var fontFiles = files.filter(isLikelyFont);
    var nonFont = files.length - fontFiles.length;
    if (!fontFiles.length) {
      toast('这些文件不是字体哦。支持 .ttf / .otf / .woff / .woff2。', 'error', 4200);
      return;
    }

    var candidates = [];
    var duplicates = 0;
    var oversized = 0;

    for (var i = 0; i < fontFiles.length; i++) {
      var file = fontFiles[i];
      if (file.size > MAX_FILE_SIZE) {
        oversized++;
        continue;
      }
      var key = file.name + '|' + file.size + '|' + (file.lastModified || 0);
      var dup = fonts.some(function (f) { return f.key === key; }) ||
        candidates.some(function (f) { return f._key === key; });
      if (dup) {
        duplicates++;
        continue;
      }
      file._key = key;
      candidates.push(file);
    }

    if (!candidates.length) {
      var reason = [];
      if (duplicates) reason.push(duplicates + ' 个已经载入');
      if (oversized) reason.push(oversized + ' 个超过 80 MB');
      if (nonFont) reason.push(nonFont + ' 个不是字体');
      toast('没有新的字体可以载入' + (reason.length ? '：' + reason.join('，') : ''), 'error', 4200);
      return;
    }

    var loaded = 0;
    var failed = 0;
    var replaced = 0;
    var lastError = null;

    for (var j = 0; j < candidates.length; j++) {
      var current = candidates[j];
      toast('正在读取 ' + (j + 1) + '/' + candidates.length + ' · ' + current.name, 'info', 0);
      try {
        var font = await window.GlyphFontParse.loadFontFile(current);
        font.id = 'font-' + (++seq);
        font.key = current._key;
        /* 超过上限时自动替换最先载入的字体 */
        if (fonts.length >= MAX_FONTS && evictOldestFont()) replaced++;
        fonts.push(font);
        activeId = font.id;
        loaded++;
      } catch (err) {
        failed++;
        lastError = err;
        console.error('[GlyphLab] 无法载入 ' + current.name, err);
      }
    }

    if (loaded) {
      var report = ['已载入 ' + loaded + ' 款字体'];
      if (replaced) report.push('自动替换 ' + replaced + ' 款最早载入的字体');
      if (failed) report.push(failed + ' 款失败');
      if (duplicates) report.push(duplicates + ' 个重复');
      if (oversized) report.push(oversized + ' 个过大');
      if (nonFont) report.push(nonFont + ' 个非字体');
      toast(report.join(' · '), 'ok', 4200);
    } else {
      toast('没有字体载入成功' + (lastError ? '：' + lastError.message : '。'), 'error', 5000);
    }

    renderAll();
  }

  // ---------------------------------------------------------------- 总渲染
  function renderAll() {
    if (activeId && !fonts.some(function (f) { return f.id === activeId; })) {
      activeId = fonts.length ? fonts[0].id : null;
    }
    var active = activeFont();

    el.previewEmpty.hidden = fonts.length > 0;
    el.studio.hidden = fonts.length === 0;
    el.secondary.hidden = fonts.length === 0;
    el.fontCount.hidden = fonts.length === 0;
    el.fontCount.textContent = pad2(fonts.length) + (fonts.length === 1 ? ' FONT' : ' FONTS');

    renderFontPicker();
    applyActiveFont(active);
    paintSampleText(
      sampleTextFromDisplay(),
      document.activeElement === el.display ? getDisplaySelection() : null
    );

    if (active) {
      renderStage(active);
      renderAxes(active);
      renderChars(active);
      updateSampleCount();
    } else {
      renderAxes(null);
      renderChars(null);
    }
  }

  function closeFontMenu() {
    if (!el.fontMenu || !el.fontSelect) return;
    el.fontMenu.hidden = true;
    el.fontSelect.setAttribute('aria-expanded', 'false');
  }

  function openFontMenu(focusLast) {
    if (!fonts.length) return;
    el.fontMenu.hidden = false;
    el.fontSelect.setAttribute('aria-expanded', 'true');
    var items = Array.prototype.slice.call(el.fontMenu.querySelectorAll('.font-menu__item'));
    if (!items.length) return;
    var index = focusLast ? items.length - 1 : 0;
    if (!focusLast) {
      for (var i = 0; i < items.length; i++) {
        if (items[i].dataset.fontId === activeId) { index = i; break; }
      }
    }
    items[index].focus();
  }

  function renderFontPicker() {
    el.fontMenu.textContent = '';
    fonts.forEach(function (font) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'font-menu__item';
      item.dataset.fontId = font.id;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', font.id === activeId ? 'true' : 'false');
      item.textContent = font.family;
      item.title = font.fullName || font.family;
      item.style.fontFamily = '"' + font.internalName + '", var(--font-sans)';
      item.style.fontVariationSettings = axisCss(font);
      el.fontMenu.appendChild(item);
    });
    el.fontPicker.hidden = !fonts.length;
    var active = activeFont();
    el.fontSelectLabel.textContent = active ? active.family : '—';
    el.fontSelect.title = active ? '当前字体：' + active.family + '，点击切换（← / →）' : '切换字体';
    closeFontMenu();
  }

  el.fontSelect.addEventListener('click', function () {
    if (el.fontMenu.hidden) openFontMenu();
    else closeFontMenu();
  });

  el.fontSelect.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openFontMenu(e.key === 'ArrowUp');
    } else if (e.key === 'Escape' && !el.fontMenu.hidden) {
      e.preventDefault();
      closeFontMenu();
    }
  });

  el.fontMenu.addEventListener('click', function (e) {
    var item = e.target.closest ? e.target.closest('.font-menu__item') : null;
    if (!item) return;
    var id = item.dataset.fontId;
    closeFontMenu();
    if (id && fonts.some(function (f) { return f.id === id; })) {
      activeId = id;
      renderAll();
    }
    el.fontSelect.focus();
  });

  el.fontMenu.addEventListener('keydown', function (e) {
    var items = Array.prototype.slice.call(el.fontMenu.querySelectorAll('.font-menu__item'));
    if (!items.length) return;
    var index = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(index + 1 + items.length) % items.length].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(index - 1 + items.length) % items.length].focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1].focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeFontMenu();
      el.fontSelect.focus();
    } else if (e.key === 'Tab') {
      closeFontMenu();
    }
  });

  document.addEventListener('pointerdown', function (e) {
    if (!el.fontPicker || el.fontPicker.hidden) return;
    if (el.fontPicker.contains(e.target)) return;
    closeFontMenu();
  });

  function addBadge(text, cls) {
    var badge = document.createElement('span');
    badge.className = 'badge' + (cls ? ' ' + cls : '');
    badge.textContent = text;
    el.fontBadges.appendChild(badge);
  }

  function renderStage(font) {
    el.fontName.textContent = font.family;

    var pieces = [];
    if (font.style) pieces.push(font.style);
    pieces.push(formatBytes(font.fileSize));
    el.fontMeta.textContent = pieces.join(' · ');

    el.fontBadges.textContent = '';
    if (font.guessed) {
      addBadge('WOFF2', 'badge--woff2');
      addBadge('COMMON AXES');
    } else {
      addBadge(font.axes.length ? 'VARIABLE' : 'STATIC', font.axes.length ? 'badge--vf' : 'badge--static');
      addBadge(font.format);
      if (font.axes.length) addBadge(font.axes.length + ' AXES');
    }

    renderMeta(font);
    el.removeBtn.dataset.fontId = font.id;
  }

  function renderMeta(font) {
    var meta = font.meta || {};
    var rows = [];
    if (meta.style) rows.push(['样式 / STYLE', meta.style]);
    rows.push(['格式 / FORMAT', font.format]);
    rows.push(['大小 / SIZE', formatBytes(font.fileSize)]);
    if (meta.numGlyphs) rows.push(['字形 / GLYPHS', fmtInt(meta.numGlyphs)]);
    if (font.cmap && font.cmap.size) rows.push(['码位 / CODEPOINTS', fmtInt(font.cmap.size)]);
    if (meta.upm) rows.push(['单位 / UPM', String(meta.upm)]);
    rows.push(['轴 / AXES', font.axes.length
      ? font.axes.map(function (a) { return a.tag; }).join(' · ') + (font.guessed ? '（预估）' : '')
      : (font.format === 'WOFF2' ? '不可读' : '静态')]);
    if (font.instances.length) rows.push(['实例 / INSTANCES', fmtInt(font.instances.length)]);
    if (meta.version) rows.push(['版本 / VERSION', shortText(meta.version.split(';')[0], 46)]);
    if (meta.designer) rows.push(['设计 / DESIGNER', shortText(meta.designer, 46)]);

    el.metaList.textContent = '';
    rows.forEach(function (pair) {
      var row = document.createElement('div');
      row.className = 'meta__row';
      var dt = document.createElement('dt');
      dt.textContent = pair[0];
      var dd = document.createElement('dd');
      dd.textContent = pair[1];
      dd.title = pair[1];
      row.appendChild(dt);
      row.appendChild(dd);
      el.metaList.appendChild(row);
    });
  }

  function applyActiveFont(font) {
    setVar('--font-active', font ? '"' + font.internalName + '"' : '"Urbanist"');
    setVar('--font-axes', font ? axisCss(font) : 'normal');
  }

  function removeFont(id) {
    var index = -1;
    for (var i = 0; i < fonts.length; i++) {
      if (fonts[i].id === id) { index = i; break; }
    }
    if (index === -1) return;
    var font = fonts[index];
    try { document.fonts.delete(font.face); } catch (e) {}
    fonts.splice(index, 1);
    if (activeId === id) {
      var next = fonts[Math.min(index, fonts.length - 1)];
      activeId = next ? next.id : null;
    }
    renderAll();
    toast('已移除「' + font.family + '」', 'info', 2400);
  }

  el.removeBtn.addEventListener('click', function () {
    if (activeId) removeFont(activeId);
  });

  // ---------------------------------------------------------------- 可变轴
  var VALID_AXIS_TAG = /^[A-Za-z0-9]{4}$/;

  function clampNum(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function axisCss(font) {
    if (!font || !font.axes || !font.axes.length) return 'normal';
    var parts = [];
    for (var i = 0; i < font.axes.length; i++) {
      var axis = font.axes[i];
      if (!VALID_AXIS_TAG.test(String(axis.tag || ''))) continue;
      var value = font.values ? font.values[axis.tag] : axis.default;
      if (!isFinite(value)) value = axis.default;
      if (!isFinite(value)) continue;
      value = clampNum(value, axis.min, axis.max);
      parts.push('"' + axis.tag + '" ' + Math.round(value * 1000) / 1000);
    }
    return parts.length ? parts.join(', ') : 'normal';
  }

  function fmtAxis(value, step) {
    if (!isFinite(value)) return '—';
    if (step >= 1) return String(Math.round(value));
    if (step >= 0.1) return value.toFixed(1).replace(/\.0$/, '');
    return value.toFixed(2).replace(/\.?0+$/, '');
  }

  function axisMainLabel(axis) {
    return axis.fontName || axis.en || axis.zh || axis.tag;
  }

  function axisSubLabel(axis) {
    if (axis.zh && axis.zh !== axisMainLabel(axis)) return axis.zh;
    if (axis.en && axis.en !== axisMainLabel(axis)) return axis.en;
    return '';
  }

  function axisFill(input, axis, value) {
    var pct = axis.max > axis.min ? ((value - axis.min) / (axis.max - axis.min)) * 100 : 0;
    input.style.setProperty('--fill', clampNum(pct, 0, 100).toFixed(2) + '%');
  }

  function currentInstanceIndex(font) {
    for (var i = 0; i < font.instances.length; i++) {
      var coords = font.instances[i].coords;
      var active = true;
      var tags = Object.keys(coords);
      for (var j = 0; j < tags.length; j++) {
        var tag = tags[j];
        var axis = null;
        for (var k = 0; k < font.axes.length; k++) {
          if (font.axes[k].tag === tag) { axis = font.axes[k]; break; }
        }
        if (!axis) continue;
        var value = font.values[tag];
        if (!isFinite(value)) { active = false; break; }
        var tolerance = Math.max(0.011, (axis.step || 1) / 2);
        if (Math.abs(value - coords[tag]) > tolerance) { active = false; break; }
      }
      if (active) return i;
    }
    return -1;
  }

  function syncInstanceSelect(font) {
    if (!font.instances.length) return;
    var index = currentInstanceIndex(font);
    el.instancesSelect.value = index >= 0 ? String(index) : '';
  }

  function renderAxes(font) {
    if (!font) {
      el.axesEmpty.hidden = false;
      el.axesPanel.hidden = true;
      el.axesEmptyTitle.textContent = '等一款字体';
      el.axesNote.textContent = 'AUTO DETECT';
      el.axesGrid.textContent = '';
      el.resetAxes.hidden = true;
      el.instances.hidden = true;
      el.instancesSelect.textContent = '';
      el.instancesNote.textContent = '—';
      return;
    }

    if (!font.axes.length) {
      el.axesEmpty.hidden = false;
      el.axesPanel.hidden = true;
      el.axesEmptyTitle.textContent = '静态字体 · 无可变轴';
      el.axesNote.textContent = 'STATIC';
      el.axesGrid.textContent = '';
      el.resetAxes.hidden = true;
      el.instances.hidden = true;
      el.instancesSelect.textContent = '';
      el.instancesNote.textContent = '—';
      return;
    }

    el.axesEmpty.hidden = true;
    el.axesPanel.hidden = false;
    el.resetAxes.hidden = false;
    el.axesNote.textContent = font.guessed ? 'ESTIMATED AXES' : font.axes.length + (font.axes.length === 1 ? ' AXIS' : ' AXES');

    el.instances.hidden = !font.instances.length;
    el.instancesSelect.textContent = '';
    el.instancesNote.textContent = font.instances.length ? font.instances.length + ' INSTANCES' : '—';

    if (font.instances.length) {
      var custom = document.createElement('option');
      custom.value = '';
      custom.textContent = '自定义 / CUSTOM';
      el.instancesSelect.appendChild(custom);

      font.instances.forEach(function (instance, index) {
        var option = document.createElement('option');
        option.value = String(index);
        option.textContent = instance.name;
        var coordText = Object.keys(instance.coords).map(function (tag) {
          return tag + ' ' + instance.coords[tag];
        }).join(' · ');
        option.title = coordText || '命名实例';
        el.instancesSelect.appendChild(option);
      });
    }

    el.axesGrid.textContent = '';

    font.axes.forEach(function (axis) {
      var value = font.values[axis.tag];
      if (!isFinite(value)) value = axis.default;
      value = clampNum(value, axis.min, axis.max);

      var card = document.createElement('div');
      card.className = 'axis';

      var top = document.createElement('div');
      top.className = 'axis__top';

      var tag = document.createElement('span');
      tag.className = 'axis__tag';
      tag.textContent = axis.tag;

      var name = document.createElement('span');
      name.className = 'axis__name';
      name.textContent = axisMainLabel(axis);
      var sub = axisSubLabel(axis);
      if (sub) {
        var em = document.createElement('em');
        em.textContent = sub;
        name.appendChild(em);
      }
      if (axis.guessed) name.title = '常用轴估算，不一定是字体真实轴';

      var valueEl = document.createElement('span');
      valueEl.className = 'axis__val';
      valueEl.textContent = fmtAxis(value, axis.step);

      top.appendChild(tag);
      top.appendChild(name);
      top.appendChild(valueEl);

      var input = document.createElement('input');
      input.type = 'range';
      input.className = 'range axis__range';
      input.min = String(axis.min);
      input.max = String(axis.max);
      input.step = String(axis.step || 1);
      input.value = String(value);
      input.setAttribute('aria-label', axisMainLabel(axis) + ' ' + axis.tag);
      input.setAttribute('aria-valuetext', fmtAxis(value, axis.step));

      var scale = document.createElement('div');
      scale.className = 'axis__scale';
      var minEl = document.createElement('span');
      minEl.textContent = fmtAxis(axis.min, axis.step);
      var defEl = document.createElement('span');
      defEl.className = 'axis__def';
      defEl.textContent = 'DEFAULT ' + fmtAxis(axis.default, axis.step);
      var maxEl = document.createElement('span');
      maxEl.textContent = fmtAxis(axis.max, axis.step);
      scale.appendChild(minEl);
      scale.appendChild(defEl);
      scale.appendChild(maxEl);

      card.appendChild(top);
      card.appendChild(input);
      card.appendChild(scale);
      el.axesGrid.appendChild(card);

      axisFill(input, axis, value);

      input.addEventListener('input', function () {
        var next = parseFloat(input.value);
        if (!isFinite(next)) return;
        font.values[axis.tag] = next;
        valueEl.textContent = fmtAxis(next, axis.step);
        input.setAttribute('aria-valuetext', fmtAxis(next, axis.step));
        axisFill(input, axis, next);
        setVar('--font-axes', axisCss(font));
        syncInstanceSelect(font);
      });
    });

    syncInstanceSelect(font);
  }

  el.resetAxes.addEventListener('click', function () {
    var font = activeFont();
    if (!font || !font.axes.length) return;
    font.axes.forEach(function (axis) { font.values[axis.tag] = axis.default; });
    applyActiveFont(font);
    renderAxes(font);
    toast('已复位到默认轴值', 'info', 1800);
  });

  el.instancesSelect.addEventListener('change', function () {
    var font = activeFont();
    if (!font || !font.instances.length) return;
    var index = parseInt(el.instancesSelect.value, 10);
    var instance = font.instances[index];
    if (!instance) return;
    font.axes.forEach(function (axis) {
      var value = instance.coords[axis.tag];
      if (isFinite(value)) font.values[axis.tag] = clampNum(value, axis.min, axis.max);
    });
    applyActiveFont(font);
    renderAxes(font);
  });

  // ---------------------------------------------------------------- 字符表
  var CHAR_GROUPS = [
    { key: 'upper', title: '大写', en: 'UPPERCASE', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
    { key: 'lower', title: '小写', en: 'LOWERCASE', chars: 'abcdefghijklmnopqrstuvwxyz' },
    { key: 'digit', title: '数字', en: 'DIGITS', chars: '0123456789' },
    { key: 'punct', title: '标点', en: 'PUNCTUATION', chars: '.,:;!?@#%&*()[]{}/\\_-–—…“”‘’' },
    { key: 'cjk', title: '中文取样', en: 'CJK SAMPLE', chars: '永和九年岁在癸丑暮春之初会于会稽山阴之兰亭修禊事也群贤毕至少长咸集' }
  ];

  function codePointLabel(cp) {
    var hex = cp.toString(16).toUpperCase();
    while (hex.length < 4) hex = '0' + hex;
    return 'U+' + hex;
  }

  function visibleChar(cp) {
    if (cp === 32) return '␣';
    if (cp < 32 || cp === 127) return '·';
    return String.fromCodePoint(cp);
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (err) {
        // 落到旧接口
      }
    }
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0;';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    document.body.removeChild(area);
    return ok;
  }

  async function copyCharacter(ch, cp) {
    var ok = await copyText(ch);
    if (!ok) {
      toast('复制失败，可以手动选中这个字符', 'error', 2600);
      return;
    }
    var name = cp === 32 ? '空格' : (cp < 32 || cp === 127 ? '控制字符' : ch);
    toast('已复制「' + name + '」 ' + codePointLabel(cp), 'ok', 2200);
  }

  function renderChars(font) {
    if (!font) {
      el.charsPanel.hidden = true;
      el.charsNote.textContent = 'A–Z · 0–9';
      el.charGroups.textContent = '';
      updateCoverage(null);
      return;
    }

    el.charsPanel.hidden = false;

    var cmap = font.cmap && typeof font.cmap.has === 'function' && font.cmap.size ? font.cmap : null;
    el.charsNote.textContent = cmap ? fmtInt(cmap.size) + ' CODEPOINTS' : 'PREVIEW ONLY';

    el.charGroups.textContent = '';
    var groups = CHAR_GROUPS.filter(function (group) {
      return group.key !== 'cjk' || !!cmap;
    });

    groups.forEach(function (group) {
      var chars = Array.from(group.chars);
      var missingCount = 0;
      var grid = document.createElement('div');
      grid.className = 'char-grid';

      chars.forEach(function (ch) {
        var cp = ch.codePointAt(0);
        var missing = !!cmap && !cmap.has(cp);
        if (missing) missingCount++;

        var tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'char' + (missing ? ' is-missing' : '');
        tile.title = (missing ? '缺少 ' : '复制 ') + ch + ' · ' + codePointLabel(cp);
        tile.setAttribute('aria-label', (missing ? '缺少字符 ' : '复制字符 ') + ch + '，' + codePointLabel(cp));

        var glyph = document.createElement('span');
        glyph.className = 'char__glyph';
        glyph.textContent = ch;
        var code = document.createElement('span');
        code.className = 'char__code';
        code.textContent = codePointLabel(cp).replace('U+', '');
        tile.appendChild(glyph);
        tile.appendChild(code);
        tile.addEventListener('click', function () { copyCharacter(ch, cp); });
        grid.appendChild(tile);
      });

      var section = document.createElement('section');
      section.className = 'char-group';
      var head = document.createElement('div');
      head.className = 'char-group__head';
      var title = document.createElement('p');
      title.className = 'char-group__title';
      title.textContent = group.title;
      var en = document.createElement('span');
      en.textContent = group.en;
      title.appendChild(en);
      var count = document.createElement('span');
      count.className = 'char-group__count';
      count.textContent = cmap
        ? (chars.length - missingCount) + ' / ' + chars.length
        : chars.length + ' GLYPHS';
      head.appendChild(title);
      head.appendChild(count);
      section.appendChild(head);
      section.appendChild(grid);
      el.charGroups.appendChild(section);
    });

    updateCoverage(font);
  }

  function updateCoverage(font) {
    var cmap = font && font.cmap && typeof font.cmap.has === 'function' && font.cmap.size ? font.cmap : null;

    if (!cmap) {
      el.coverage.classList.add('is-disabled');
      el.coverageInput.disabled = true;
      el.coverageSummary.textContent = font ? '无法读取 cmap，覆盖检测不可用。' : '—';
      el.coverageResult.textContent = '';
      return;
    }

    el.coverage.classList.remove('is-disabled');
    el.coverageInput.disabled = false;

    var raw = String(el.coverageInput.value || '');
    var all = Array.from(raw);
    var list = [];
    var seen = new Set();
    for (var i = 0; i < all.length; i++) {
      var cpItem = all[i].codePointAt(0);
      if (seen.has(cpItem)) continue;
      seen.add(cpItem);
      list.push(cpItem);
    }

    var uniqueCount = list.length;
    var truncated = uniqueCount > 240;
    if (truncated) list = list.slice(0, 240);

    el.coverageResult.textContent = '';

    if (!list.length) {
      el.coverageSummary.textContent = '输入文字后开始检测。';
      return;
    }

    var covered = 0;
    var missing = 0;
    list.forEach(function (cp) {
      var ok = cmap.has(cp);
      if (ok) covered++; else missing++;

      var tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'cov' + (ok ? '' : ' is-missing');
      tile.title = visibleChar(cp) + ' · ' + codePointLabel(cp) + (ok ? ' · 已覆盖' : ' · 缺少');
      var glyph = document.createElement('span');
      glyph.className = 'cov__glyph';
      glyph.textContent = visibleChar(cp);
      var code = document.createElement('span');
      code.className = 'cov__code';
      code.textContent = cp === 32 ? 'SPACE' : codePointLabel(cp);
      tile.appendChild(glyph);
      tile.appendChild(code);
      tile.addEventListener('click', function () { copyCharacter(String.fromCodePoint(cp), cp); });
      el.coverageResult.appendChild(tile);
    });

    var pct = Math.round((covered / list.length) * 100);
    el.coverageSummary.textContent = '';
    el.coverageSummary.appendChild(document.createTextNode('覆盖 '));
    var strong = document.createElement('strong');
    strong.textContent = covered + ' / ' + list.length;
    el.coverageSummary.appendChild(strong);
    el.coverageSummary.appendChild(document.createTextNode(' 个码位 · ' + pct + '%'));
    var state = document.createElement('span');
    state.className = missing ? 'is-bad' : 'is-ok';
    state.textContent = (missing ? ' · 缺 ' + missing + ' 个' : ' · 全部覆盖') + (truncated ? '（仅前 240 个）' : '');
    el.coverageSummary.appendChild(state);
  }

  el.coverageInput.addEventListener('input', function () {
    var font = activeFont();
    if (font) updateCoverage(font);
  });

  // ---------------------------------------------------------------- 样张
  function applySampleSize() {
    sampleSize = clampNum(sampleSize, SAMPLE_MIN, SAMPLE_MAX);
    el.display.style.fontSize = sampleSize + 'px';
    el.sizeRange.value = String(sampleSize);
    el.sizeValue.textContent = sampleSize + ' PX';
    var pct = ((sampleSize - SAMPLE_MIN) / (SAMPLE_MAX - SAMPLE_MIN)) * 100;
    el.sizeRange.style.setProperty('--fill', pct.toFixed(2) + '%');
  }

  el.sizeRange.addEventListener('input', function () {
    var next = parseFloat(el.sizeRange.value);
    if (!isFinite(next)) return;
    sampleSize = next;
    applySampleSize();
  });

  var SAMPLE_LIMIT = 2000;
  var SAMPLE_SENTINEL = '\u200B';
  var composingSample = false;

  function stripSampleSentinel(value) {
    return String(value == null ? '' : value).split(SAMPLE_SENTINEL).join('');
  }

  function sampleTextFromDisplay() {
    return stripSampleSentinel(el.display.textContent || '');
  }

  function clampSampleText(value) {
    var text = stripSampleSentinel(value);
    var chars = Array.from(text);
    return chars.length > SAMPLE_LIMIT ? chars.slice(0, SAMPLE_LIMIT).join('') : text;
  }

  function placeCaretAtEnd(node) {
    if (!node) return;
    if (node === el.display) {
      var end = sampleTextFromDisplay().length;
      restoreDisplaySelection({ start: end, end: end });
      return;
    }
    var range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
    var selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }

  function updateSampleCount(text) {
    if (typeof text !== 'string') text = sampleTextFromDisplay();
    var count = Array.from(text).length;
    el.displayCount.textContent = count + (count === 1 ? ' CHARACTER' : ' CHARACTERS');
  }

  function activeCharMap() {
    var font = activeFont();
    if (font && font.cmap && typeof font.cmap.has === 'function' && font.cmap.size) return font.cmap;
    return null;
  }

  function isMissingGlyph(ch, cmap) {
    if (!cmap) return false;
    var cp = ch.codePointAt(0);
    if (cp === 10 || cp === 13 || cp === 32 || cp === 9 || cp === 0x200b) return false;
    if (/\s/.test(ch) || cp < 32 || (cp >= 0x7f && cp <= 0x9f)) return false;
    return !cmap.has(cp);
  }

  function buildSampleFragment(text) {
    var cmap = activeCharMap();
    var frag = document.createDocumentFragment();
    var chars = Array.from(text);
    var run = '';
    var runMissing = false;

    function flush() {
      if (!run) return;
      if (runMissing) {
        var span = document.createElement('span');
        span.className = 'sample-miss';
        span.textContent = run;
        var runChars = Array.from(run);
        span.title = '当前字体缺少：' + (runChars.length > 12 ? runChars.slice(0, 12).join('') + '…' : run);
        frag.appendChild(span);
      } else {
        frag.appendChild(document.createTextNode(run));
      }
      run = '';
      runMissing = false;
    }

    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i];
      var miss = isMissingGlyph(ch, cmap);
      if (run && miss !== runMissing) flush();
      runMissing = miss;
      run += ch;
    }
    flush();
    return frag;
  }

  function textHasMissing(text) {
    var cmap = activeCharMap();
    if (!cmap) return false;
    var chars = Array.from(text);
    for (var i = 0; i < chars.length; i++) {
      if (isMissingGlyph(chars[i], cmap)) return true;
    }
    return false;
  }

  function getDisplaySelection() {
    var selection = window.getSelection();
    if (!selection || !selection.rangeCount) return null;
    var range = selection.getRangeAt(0);
    if (!el.display.contains(range.startContainer) || !el.display.contains(range.endContainer)) return null;
    function offsetOf(node, offset) {
      var r = document.createRange();
      r.selectNodeContents(el.display);
      r.setEnd(node, offset);
      return stripSampleSentinel(r.toString()).length;
    }
    return {
      start: offsetOf(range.startContainer, range.startOffset),
      end: offsetOf(range.endContainer, range.endOffset)
    };
  }

  function restoreDisplaySelection(saved) {
    if (!saved) return;
    var walker = document.createTreeWalker(el.display, NodeFilter.SHOW_TEXT);
    var nodes = [];
    var current;
    while ((current = walker.nextNode())) nodes.push(current);
    var selection = window.getSelection();
    if (!selection) return;
    var range = document.createRange();
    if (!nodes.length) {
      range.selectNodeContents(el.display);
      range.collapse(false);
    } else {
      var canonicalTotal = sampleTextFromDisplay().length;
      function locate(pos) {
        if (pos >= canonicalTotal) {
          var last = nodes[nodes.length - 1];
          return { node: last, offset: last.data.length };
        }
        var acc = 0;
        for (var i = 0; i < nodes.length; i++) {
          var data = nodes[i].data;
          var clean = stripSampleSentinel(data);
          if (pos <= acc + clean.length) {
            var want = pos - acc;
            var unit = 0;
            var seen = 0;
            for (; unit < data.length; unit++) {
              if (data.charAt(unit) === SAMPLE_SENTINEL) continue;
              if (seen >= want) break;
              seen++;
            }
            return { node: nodes[i], offset: unit };
          }
          acc += clean.length;
        }
        var lastNode = nodes[nodes.length - 1];
        return { node: lastNode, offset: lastNode.data.length };
      }
      var startAt = locate(Math.max(0, saved.start));
      var endAt = locate(Math.max(0, saved.end));
      range.setStart(startAt.node, startAt.offset);
      range.setEnd(endAt.node, endAt.offset);
    }
    selection.removeAllRanges();
    selection.addRange(range);
  }

  /* 写入纯文字（textarea、预设、初始化），同时按当前字体重新高亮缺字 */
  function setDisplayContent(text) {
    el.display.textContent = '';
    el.display.appendChild(buildSampleFragment(text));
    /* 行尾换行后补一个零宽哨兵，避免 Chromium 把新字符插到换行前面 */
    if (text && text.charAt(text.length - 1) === '\n') {
      el.display.appendChild(document.createTextNode(SAMPLE_SENTINEL));
    }
  }

  /* 只在需要、缺字高亮或行尾哨兵变化时重建样张 DOM，避免打断普通输入 */
  function paintSampleText(text, selection) {
    var raw = el.display.textContent || '';
    var hasSentinel = raw.indexOf(SAMPLE_SENTINEL) !== -1;
    var wantsSentinel = text.charAt(text.length - 1) === '\n';
    var hasSpans = !!el.display.querySelector('.sample-miss');
    if (!hasSpans && hasSentinel === wantsSentinel && !textHasMissing(text)) return;
    setDisplayContent(text);
    restoreDisplaySelection(selection);
  }

  /* source: 'input' 来自右侧输入框，'display' 来自样张直接编辑，其余为两者都写入 */
  function syncSample(text, source) {
    text = String(text == null ? '' : text);
    if (source !== 'display') setDisplayContent(text);
    if (source !== 'input' && el.sampleInput.value !== text) {
      el.sampleInput.value = text;
    }
    el.display.classList.toggle('is-empty', !text);
    updateSampleCount(text);
  }

  function insertDisplayText(value) {
    var selection = window.getSelection();
    if (!selection || !selection.rangeCount) return false;
    var range = selection.getRangeAt(0);
    if (!el.display.contains(range.commonAncestorContainer)) return false;
    var current = sampleTextFromDisplay();
    var remaining = SAMPLE_LIMIT - (Array.from(current).length - Array.from(range.toString()).length);
    if (remaining <= 0) return false;
    var chars = Array.from(stripSampleSentinel(value));
    if (!chars.length) return false;
    var text = chars.length > remaining ? chars.slice(0, remaining).join('') : chars.join('');
    range.deleteContents();
    var node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    el.display.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  el.sampleInput.addEventListener('input', function () {
    var text = clampSampleText(el.sampleInput.value);
    if (text !== el.sampleInput.value) el.sampleInput.value = text;
    syncSample(text, 'input');
  });

  el.display.addEventListener('compositionstart', function () {
    composingSample = true;
  });

  el.display.addEventListener('compositionend', function () {
    composingSample = false;
    var selection = getDisplaySelection();
    var text = clampSampleText(sampleTextFromDisplay());
    setDisplayContent(text);
    restoreDisplaySelection(selection);
    if (el.sampleInput.value !== text) el.sampleInput.value = text;
    el.display.classList.toggle('is-empty', !text);
    updateSampleCount(text);
  });

  el.display.addEventListener('input', function () {
    if (composingSample) {
      var composingText = sampleTextFromDisplay();
      if (el.sampleInput.value !== composingText) el.sampleInput.value = composingText;
      el.display.classList.toggle('is-empty', !composingText);
      updateSampleCount(composingText);
      return;
    }
    var selection = getDisplaySelection();
    var raw = sampleTextFromDisplay();
    var text = clampSampleText(raw);
    if (text !== raw || (!text && el.display.innerHTML !== '')) {
      setDisplayContent(text);
      restoreDisplaySelection(selection);
      raw = text;
    } else {
      paintSampleText(raw, selection);
    }
    if (el.sampleInput.value !== text) el.sampleInput.value = text;
    el.display.classList.toggle('is-empty', !raw);
    updateSampleCount(raw);
  });

  el.display.addEventListener('keydown', function (e) {
    if (e.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      insertDisplayText('\n');
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'Backspace' || e.key === 'Delete')) {
      var selection = getDisplaySelection();
      var text = sampleTextFromDisplay();
      if (text.charAt(text.length - 1) === '\n' && selection &&
          selection.start === selection.end && selection.start === text.length) {
        e.preventDefault();
        if (e.key === 'Backspace') {
          var next = text.slice(0, -1);
          setDisplayContent(next);
          restoreDisplaySelection({ start: next.length, end: next.length });
          syncSample(next, 'display');
        }
      }
    }
  });

  /* 失焦时把浏览器可能插入的 <br>/<div> 归一成纯文字，同时保留缺字高亮 */
  el.display.addEventListener('blur', function () {
    var text = sampleTextFromDisplay();
    setDisplayContent(text);
    syncSample(text, 'display');
  });

  el.display.addEventListener('paste', function (e) {
    e.preventDefault();
    var clipboard = e.clipboardData || window.clipboardData;
    var text = clipboard ? clipboard.getData('text/plain') : '';
    text = String(text || '').replace(/\r\n?/g, '\n').replace(/\t/g, ' ');
    insertDisplayText(text);
  });

  /* 点击样张空白处也能直接开始输入 */
  (function () {
    var canvas = el.display.parentElement;
    if (!canvas) return;
    canvas.addEventListener('click', function (e) {
      if (e.target === el.display || el.display.contains(e.target)) return;
      el.display.focus();
      placeCaretAtEnd(el.display);
    });
  })();

  el.presets.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('button[data-sample]') : null;
    if (!btn) return;
    syncSample(clampSampleText(btn.getAttribute('data-sample') || ''), 'presets');
    el.display.focus();
    placeCaretAtEnd(el.display);
  });

  // ---------------------------------------------------------------- 全局快捷键 / 收尾
  window.addEventListener('keydown', function (e) {
    if (e.defaultPrevented) return;
    var key = String(e.key || '').toLowerCase();

    if (key === 'escape') {
      hideDropOverlay();
      if (el.toast.classList.contains('is-on')) {
        window.clearTimeout(toastTimer);
        el.toast.classList.remove('is-on');
      }
      return;
    }

    if (key === 'o' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      openPicker();
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (inEditContext(e.target)) return;
    if (key === 'o') {
      e.preventDefault();
      openPicker();
      return;
    }
    if (!e.shiftKey && (key === 'arrowleft' || key === 'arrowright') &&
        (!el.fontMenu || el.fontMenu.hidden)) {
      if (switchFontByStep(key === 'arrowleft' ? -1 : 1)) e.preventDefault();
    }
  });

  document.addEventListener('dragleave', function (e) {
    if (e.relatedTarget) return;
    hideDropOverlay();
  });

  if (!window.GlyphFontParse) {
    toast('字体解析脚本没有载入，请检查 assets/js/font-parse.js。', 'error', 8000);
  }

  (function initTheme() {
    var saved = readSavedTheme();
    var theme = saved === 'dark' || saved === 'light'
      ? saved
      : (darkMQ.matches ? 'dark' : 'light');
    applyTheme(theme);
  })();

  applySampleSize();
  syncSample(sampleTextFromDisplay(), 'init');
  renderAll();

})();
