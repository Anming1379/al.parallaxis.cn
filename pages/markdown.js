/* ==========================================================================
   Mark Lab — markdown.js
   零依赖的 Markdown → HTML 渲染器 + 轻量语法高亮。
   安全约定：原始 HTML 一律转义；链接只放行 http(s) / mailto / tel / ftp
   与相对地址，阻断 javascript: 等危险协议。
   ========================================================================== */
(function (global) {
  'use strict';

  // ---------------------------------------------------------------- 转义
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeAttr(s) {
    return escapeHtml(s).replace(/\n/g, ' ');
  }

  function unescapeMd(s) {
    return String(s == null ? '' : s).replace(/\\([\\`*_{}\[\]()#+\-.!|~>])/g, '$1');
  }

  function safeUrl(url, forImage) {
    var u = String(url == null ? '' : url).trim().replace(/[\u0000-\u001f\u007f]/g, '');
    if (!u) return '';
    var m = u.match(/^([a-z][a-z0-9+.-]*):/i);
    if (m) {
      var scheme = m[1].toLowerCase();
      if (forImage) return (scheme === 'http' || scheme === 'https') ? u : '';
      if (!/^(https?|mailto|tel|ftp)$/.test(scheme)) return '';
    }
    return u;
  }

  // ---------------------------------------------------------------- 行内解析
  var RE_LINK = /(!?)\[((?:[^\[\]\\]|\\.|\[(?:[^\[\]\\]|\\.)*\])*)\]\(\s*(<[^>\n]*>|(?:[^()\s]|\([^()\s]*\))*)(?:\s+("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\)))?\s*\)/g;

  function emphasize(s) {
    return s
      .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>')
      .replace(/==(?=\S)([\s\S]*?\S)==/g, '<mark>$1</mark>')
      .replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^\w])\*(?=\S)([^*\n]*?\S)\*(?!\*)/g, '$1<em>$2</em>')
      .replace(/(^|[^\w])___(?=\S)([\s\S]*?\S)___(?!\w)/g, '$1<strong><em>$2</em></strong>')
      .replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, '$1<strong>$2</strong>')
      .replace(/(^|[^\w])_(?=\S)([^_\n]*?\S)_(?!\w)/g, '$1<em>$2</em>');
  }

  function renderInline(text) {
    var store = [];
    function hold(html) {
      store.push(html);
      return '\u0000' + (store.length - 1) + '\u0000';
    }

    var src = String(text == null ? '' : text).replace(/\u0000/g, '');

    // 1. 行内代码，先收起来避免被后续语法改写
    src = src.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, function (_, ticks, code) {
      if (/^ /.test(code) && / $/.test(code) && /\S/.test(code)) code = code.slice(1, -1);
      return hold('<code>' + escapeHtml(code) + '</code>');
    });

    // 2. 图片与链接
    src = src.replace(RE_LINK, function (all, bang, label, rawUrl, rawTitle) {
      var url = String(rawUrl || '').trim();
      if (url.charAt(0) === '<' && url.charAt(url.length - 1) === '>') url = url.slice(1, -1).trim();
      var title = rawTitle ? unescapeMd(rawTitle.slice(1, -1)) : '';

      if (bang) {
        var su = safeUrl(url, true);
        var alt = unescapeMd(label).replace(/\u0000\d+\u0000/g, '');
        if (!su) return hold(escapeHtml(alt));
        return hold('<img src="' + escapeAttr(su) + '" alt="' + escapeAttr(alt) + '"' +
          (title ? ' title="' + escapeAttr(title) + '"' : '') + ' loading="lazy">');
      }

      var inner = emphasize(escapeHtml(unescapeMd(label)));
      var linkUrl = safeUrl(url, false);
      if (!linkUrl) return hold(inner);
      var extra = /^(mailto|tel):/i.test(linkUrl) ? '' : ' target="_blank" rel="noopener noreferrer"';
      return hold('<a href="' + escapeAttr(linkUrl) + '"' +
        (title ? ' title="' + escapeAttr(title) + '"' : '') + extra + '>' + inner + '</a>');
    });

    // 3. 其余文本统一转义（原始 HTML 不会生效）
    src = escapeHtml(src);

    // 4. 自动链接：<https://…>、<mailto:…>、<邮箱>、裸链接
    src = src.replace(/&lt;((?:https?:\/\/|mailto:)[^\s&]+?)&gt;/g, function (_, url) {
      return hold('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>');
    });
    src = src.replace(/&lt;([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})&gt;/g, function (_, mail) {
      return hold('<a href="mailto:' + mail + '">' + mail + '</a>');
    });
    src = src.replace(/(^|[\s(（【「])(https?:\/\/[^\s<]+)/g, function (all, pre, raw) {
      var url = raw;
      var tail = '';
      var tm = url.match(/(?:[.,;:!?，。；：！？、）】》」』"']|&quot;)+$/);
      if (tm) { tail = tm[0]; url = url.slice(0, -tail.length); }
      while (url.charAt(url.length - 1) === ')') {
        var opens = (url.match(/\(/g) || []).length;
        var closes = (url.match(/\)/g) || []).length;
        if (closes > opens) { tail = ')' + tail; url = url.slice(0, -1); } else break;
      }
      if (!/^https?:\/\/[^\s]+$/i.test(url)) return all;
      return pre + hold('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>') + tail;
    });

    // 5. 强调类语法
    src = emphasize(src);
    src = src.replace(/\n/g, '<br>\n');

    // 6. 还原被收起来的片段（嵌套占位符递归展开）
    function restore(str) {
      return str.replace(/\u0000(\d+)\u0000/g, function (_, n) {
        var v = store[+n];
        return v == null ? '' : restore(v);
      });
    }
    return restore(src);
  }

  // ---------------------------------------------------------------- 语法高亮
  function paint(code, re, classes) {
    var out = '', last = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(code))) {
      if (m[0] === '') { re.lastIndex++; continue; }
      out += escapeHtml(code.slice(last, m.index));
      var cls = '';
      for (var g = 1; g < m.length; g++) {
        if (m[g] !== undefined && classes[g - 1]) { cls = classes[g - 1]; break; }
      }
      out += cls ? '<span class="' + cls + '">' + escapeHtml(m[0]) + '</span>' : escapeHtml(m[0]);
      last = m.index + m[0].length;
    }
    return out + escapeHtml(code.slice(last));
  }

  var KW = 'abstract|and|as|async|await|break|case|catch|class|const|continue|debugger|def|default|del|delete|do|elif|else|enum|except|export|extends|finally|fn|for|from|func|function|global|go|if|impl|import|in|instanceof|interface|is|lambda|let|local|match|mod|new|nonlocal|not|or|package|pass|private|protected|pub|public|raise|range|return|self|set|static|struct|super|switch|this|throw|trait|try|type|typeof|use|var|void|while|with|yield';

  function codeRegex(hashComments) {
    return new RegExp(
      '(\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*)' +
      '|(' + (hashComments ? '#[^\\n]*' : '(?!)') + ')' +
      '|("""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'|"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`)' +
      '|(\\b\\d[\\d_]*(?:\\.\\d+)?(?:[eE][+-]?\\d+)?\\b)' +
      '|\\b(' + KW + ')\\b' +
      '|\\b(true|false|null|undefined|None|True|False|nil|NaN|Infinity)\\b' +
      '|\\b([A-Za-z_$][\\w$]*)(?=\\s*\\()',
      'g');
  }
  var CODE_RE = codeRegex(false);
  var CODE_RE_HASH = codeRegex(true);
  var CODE_CLS = ['tok-com', 'tok-com', 'tok-str', 'tok-num', 'tok-key', 'tok-lit', 'tok-fn'];

  function highlightMarkup(code) {
    var out = '', last = 0, m;
    var tagRe = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\/?[A-Za-z][^>]*>/g;
    var attrRe = /(\s+)([A-Za-z_:][\w:.-]*)(\s*=\s*)?("[^"]*"|'[^']*'|[^\s"'>]+)?/g;
    while ((m = tagRe.exec(code))) {
      out += escapeHtml(code.slice(last, m.index));
      last = m.index + m[0].length;
      var tag = m[0];
      if (tag.indexOf('<!--') === 0 || tag.indexOf('<![CDATA[') === 0) {
        out += '<span class="tok-com">' + escapeHtml(tag) + '</span>';
        continue;
      }
      var tm = tag.match(/^(<\/?)([A-Za-z][\w:.-]*)([\s\S]*?)(\/?>)$/);
      if (!tm) { out += escapeHtml(tag); continue; }
      out += '<span class="tok-pun">' + escapeHtml(tm[1]) + '</span>' +
        '<span class="tok-tag">' + escapeHtml(tm[2]) + '</span>';
      var attrs = tm[3];
      var a, pos = 0;
      attrRe.lastIndex = 0;
      while ((a = attrRe.exec(attrs))) {
        out += escapeHtml(attrs.slice(pos, a.index));
        out += escapeHtml(a[1]) + '<span class="tok-attr">' + escapeHtml(a[2]) + '</span>' +
          (a[3] ? '<span class="tok-pun">' + escapeHtml(a[3]) + '</span>' : '') +
          (a[4] ? '<span class="tok-str">' + escapeHtml(a[4]) + '</span>' : '');
        pos = a.index + a[0].length;
      }
      out += escapeHtml(attrs.slice(pos));
      out += '<span class="tok-pun">' + escapeHtml(tm[4]) + '</span>';
    }
    return out + escapeHtml(code.slice(last));
  }

  var CSS_RE = /(\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(@[\w-]+)|(#[0-9a-fA-F]{3,8}\b)|([-\w]+)(?=\s*:)|(\b\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|dvh|svh|ch|s|ms|deg|fr)?\b)/g;
  var CSS_CLS = ['tok-com', 'tok-str', 'tok-key', 'tok-num', 'tok-attr', 'tok-num'];

  var JSON_RE = /("(?:\\.|[^"\\])*")(?=\s*:)|("(?:\\.|[^"\\])*")|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|(\b(?:true|false|null)\b)/g;
  var JSON_CLS = ['tok-attr', 'tok-str', 'tok-num', 'tok-lit'];

  var YAML_RE = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:''|[^'])*')|(^[ \t-]*[\w.-]+)(?=\s*:)|(\b-?\d+(?:\.\d+)?\b)|(\b(?:true|false|null|yes|no)\b)/gm;
  var YAML_CLS = ['tok-com', 'tok-str', 'tok-attr', 'tok-num', 'tok-lit'];

  var SH_RE = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'[^']*')|(\$\{?[\w@#?*-]+\}?)|(\b(?:if|then|else|elif|fi|for|while|do|done|case|esac|in|function|return|echo|export|local|cd|set|unset|source|alias|npm|npx|node|python|git)\b)|(\b\d+\b)/g;
  var SH_CLS = ['tok-com', 'tok-str', 'tok-lit', 'tok-key', 'tok-num'];

  function highlight(code, lang) {
    var src = String(code == null ? '' : code);
    try {
      var l = String(lang || '').toLowerCase();
      if (/^(html|htm|xml|svg|vue)$/.test(l)) return highlightMarkup(src);
      if (/^(css|scss|sass|less)$/.test(l)) return paint(src, CSS_RE, CSS_CLS);
      if (/^(json|jsonc|json5)$/.test(l)) return paint(src, JSON_RE, JSON_CLS);
      if (/^(ya?ml|toml|ini|conf|env)$/.test(l)) return paint(src, YAML_RE, YAML_CLS);
      if (/^(sh|bash|zsh|shell|console|powershell|ps1)$/.test(l)) return paint(src, SH_RE, SH_CLS);
      if (/^(py|python|rb|ruby|perl|pl|r)$/.test(l)) return paint(src, CODE_RE_HASH, CODE_CLS);
      return paint(src, CODE_RE, CODE_CLS);
    } catch (e) {
      return escapeHtml(src);
    }
  }

  // ---------------------------------------------------------------- 块级解析
  var RE = {
    blank: /^[ \t]*$/,
    fence: /^( {0,3})(`{3,}|~{3,})[ \t]*([^\s`]*)[^\n]*$/,
    heading: /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/,
    hr: /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/,
    quote: /^ {0,3}>[ \t]?/,
    ul: /^( {0,3})([-+*])[ \t]+(.*)$/,
    ol: /^( {0,3})(\d{1,9})[.)][ \t]+(.*)$/,
    tableDelim: /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/,
    setext: /^ {0,3}(=+|-+)[ \t]*$/
  };

  function renderCode(code, lang) {
    var raw = String(lang || '').trim().split(/\s+/)[0].replace(/[^a-zA-Z0-9_+#.-]/g, '').toLowerCase();
    var html = raw ? highlight(code, raw) : escapeHtml(code);
    return '<div class="code-block"' + (raw ? ' data-lang="' + escapeAttr(raw) + '"' : '') + '>' +
      (raw ? '<span class="code-lang" aria-hidden="true">' + escapeHtml(raw) + '</span>' : '') +
      '<pre><code>' + html + '</code></pre></div>';
  }

  // ---------------------------------------------------------------- 链接卡片
  var RE_SOLE_LINK = /^\[((?:[^\[\]\\]|\\.|\[(?:[^\[\]\\]|\\.)*\])*)\]\(\s*(<[^>\n]*>|(?:[^()\s]|\([^()\s]*\))*)(?:\s+("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\)))?\s*\)$/;
  var RE_SOLE_URL = /^(?:<((?:https?:\/\/)[^\s&]+?)>|((?:https?:\/\/)[^\s]+))$/i;

  function parseSoleLink(line) {
    var s = String(line == null ? '' : line).trim();
    if (!s) return null;
    var m = s.match(RE_SOLE_LINK);
    if (m) {
      var url = String(m[2] || '').trim();
      if (url.charAt(0) === '<' && url.charAt(url.length - 1) === '>') url = url.slice(1, -1).trim();
      var safe = safeUrl(url, false);
      if (!safe) return null;
      return { label: m[1], url: safe, title: m[3] ? unescapeMd(m[3].slice(1, -1)) : '' };
    }
    var a = s.match(RE_SOLE_URL);
    if (a) {
      var raw = String(a[1] || a[2] || '').trim();
      raw = raw.replace(/[.,;:!?，。；：！？、）】》」』"']+$/, '');
      while (raw.charAt(raw.length - 1) === ')') {
        var opens = (raw.match(/\(/g) || []).length;
        var closes = (raw.match(/\)/g) || []).length;
        if (closes > opens) raw = raw.slice(0, -1); else break;
      }
      var safeAuto = safeUrl(raw, false);
      if (!safeAuto) return null;
      return { label: null, url: safeAuto, title: '' };
    }
    return null;
  }

  function splitLinkUrl(url) {
    var m = String(url || '').match(/^[a-z][a-z0-9+.-]*:\/\/([^\/?#]+)(.*)$/i);
    if (m) {
      return {
        host: m[1].replace(/^www\./i, ''),
        path: (m[2] && m[2] !== '/') ? m[2] : ''
      };
    }
    return { host: String(url || ''), path: '' };
  }

  function renderLinkCard(link) {
    var parts = splitLinkUrl(link.url);
    var plain = link.label == null ? '' : unescapeMd(link.label).replace(/\s+/g, ' ').trim();
    var pathHtml = parts.path ? '<span class="link-card__path">' + escapeHtml(parts.path) + '</span>' : '';
    var body;
    if (plain) {
      var titleHtml = renderInline(link.label)
        .replace(/<\/?a\b[^>]*>/gi, '')
        .replace(/\n/g, ' ');
      body = '<span class="link-card__title">' + titleHtml + '</span>' +
        '<span class="link-card__url"><span class="link-card__host">' + escapeHtml(parts.host) + '</span>' + pathHtml + '</span>';
    } else {
      body = '<span class="link-card__title">' + escapeHtml(parts.host) + '</span>' +
        (pathHtml ? '<span class="link-card__url">' + pathHtml + '</span>' : '');
    }
    return '<a class="link-card" href="' + escapeAttr(link.url) + '" target="_blank" rel="noopener noreferrer"' +
      (link.title ? ' title="' + escapeAttr(link.title) + '"' : '') + '>' +
      '<span class="link-card__icon" aria-hidden="true"></span>' +
      '<span class="link-card__body">' + body + '</span>' +
      '<span class="link-card__go" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square"><path d="M7 17 17 7M9 7h8v8"/></svg></span>' +
      '</a>';
  }

  function startsBlock(line, nextLine) {
    if (RE.blank.test(line)) return true;
    if (RE.fence.test(line) || RE.heading.test(line) || RE.hr.test(line) || RE.quote.test(line) ||
        RE.ul.test(line) || RE.ol.test(line) || /^ {4}/.test(line)) return true;
    return line.indexOf('|') >= 0 && !!nextLine && nextLine.indexOf('|') >= 0 && RE.tableDelim.test(nextLine);
  }

  function splitRow(line) {
    var s = line.trim();
    if (s.charAt(0) === '|') s = s.slice(1);
    if (s.charAt(s.length - 1) === '|' && s.charAt(s.length - 2) !== '\\') s = s.slice(0, -1);
    var cells = [], cur = '';
    for (var j = 0; j < s.length; j++) {
      var ch = s.charAt(j);
      if (ch === '\\' && s.charAt(j + 1) === '|') { cur += '|'; j++; continue; }
      if (ch === '|') { cells.push(cur.trim()); cur = ''; continue; }
      cur += ch;
    }
    cells.push(cur.trim());
    return cells;
  }

  function isTableStart(lines, i) {
    var head = lines[i], delim = lines[i + 1];
    return !!delim && head.indexOf('|') >= 0 && delim.indexOf('|') >= 0 && RE.tableDelim.test(delim);
  }

  function parseList(lines, start) {
    var n = lines.length;
    var ordered = !!lines[start].match(RE.ol);
    var first = ordered ? lines[start].match(RE.ol) : lines[start].match(RE.ul);
    var base = first[1].length;
    var startNum = ordered ? parseInt(first[2], 10) : 1;
    var items = [];
    var i = start;

    while (i < n) {
      var line = lines[i];
      var m = ordered ? line.match(RE.ol) : line.match(RE.ul);
      if (!m || m[1].length !== base) break;

      var content = m[3];
      var contentStart = line.length - content.length;
      var contentLines = [content];
      i++;

      while (i < n) {
        var l = lines[i];
        var sib = ordered ? l.match(RE.ol) : l.match(RE.ul);
        if (sib && sib[1].length === base) break;
        var crossed = ordered ? l.match(RE.ul) : l.match(RE.ol);
        if (crossed && crossed[1].length === base) break;
        if (RE.blank.test(l)) { contentLines.push(''); i++; continue; }
        var indent = 0;
        while (indent < l.length && l.charAt(indent) === ' ') indent++;
        if (indent >= contentStart) { contentLines.push(l.slice(contentStart)); i++; continue; }
        // 懒惰续行：上一行不是空行且当前行不开启新块
        if (!RE.blank.test(contentLines[contentLines.length - 1]) && !startsBlock(l, lines[i + 1])) {
          contentLines.push(l); i++; continue;
        }
        break;
      }

      while (contentLines.length > 1 && RE.blank.test(contentLines[contentLines.length - 1])) contentLines.pop();

      var task = contentLines[0].match(/^\[([ xX])\][ \t]+(.*)$/);
      if (task) {
        contentLines[0] = task[2];
        var checked = task[1].toLowerCase() === 'x';
        items.push('<li class="task-item"><input class="task-check" type="checkbox" disabled' +
          (checked ? ' checked' : '') + ' aria-label="' + (checked ? '已完成' : '未完成') +
          '"><div class="task-body">' + renderBlocks(contentLines) + '</div></li>');
      } else {
        items.push('<li>' + renderBlocks(contentLines) + '</li>');
      }
    }

    var tag = ordered ? 'ol' : 'ul';
    var startAttr = ordered && startNum !== 1 ? ' start="' + startNum + '"' : '';
    return { html: '<' + tag + startAttr + '>\n' + items.join('\n') + '\n</' + tag + '>', next: i };
  }

  function renderBlocks(lines) {
    var out = [], i = 0, n = lines.length;

    while (i < n) {
      var line = lines[i];
      if (RE.blank.test(line)) { i++; continue; }

      // 围栏代码块
      var fm = line.match(RE.fence);
      if (fm) {
        var indent = fm[1].length;
        var fenceChar = fm[2].charAt(0);
        var fenceLen = fm[2].length;
        var lang = fm[3] || '';
        var closeRe = new RegExp('^ {0,3}' + (fenceChar === '`' ? '`' : '~') + '{' + fenceLen + ',}[ \\t]*$');
        var code = [];
        i++;
        while (i < n) {
          if (closeRe.test(lines[i])) { i++; break; }
          var strip = 0;
          while (strip < indent && lines[i].charAt(strip) === ' ') strip++;
          code.push(lines[i].slice(strip));
          i++;
        }
        out.push(renderCode(code.join('\n'), lang));
        continue;
      }

      // 缩进代码块
      if (/^ {4}/.test(line)) {
        var indented = [];
        while (i < n && (/^ {4}/.test(lines[i]) || RE.blank.test(lines[i]))) {
          indented.push(RE.blank.test(lines[i]) ? '' : lines[i].slice(4));
          i++;
        }
        while (indented.length && indented[indented.length - 1] === '') indented.pop();
        out.push(renderCode(indented.join('\n'), ''));
        continue;
      }

      // 标题
      var hm = line.match(RE.heading);
      if (hm) {
        var level = hm[1].length;
        var htext = (hm[2] || '').replace(/[ \t]+#+[ \t]*$/, '').trim();
        out.push('<h' + level + '>' + renderInline(htext) + '</h' + level + '>');
        i++;
        continue;
      }

      // 分隔线
      if (RE.hr.test(line)) {
        out.push('<hr>');
        i++;
        continue;
      }

      // 引用
      if (RE.quote.test(line)) {
        var q = [];
        while (i < n) {
          if (RE.quote.test(lines[i])) {
            q.push(lines[i].replace(RE.quote, ''));
            i++;
          } else if (!RE.blank.test(lines[i]) && q.length && !RE.blank.test(q[q.length - 1]) && !startsBlock(lines[i], lines[i + 1])) {
            q.push(lines[i]);
            i++;
          } else break;
        }
        out.push('<blockquote>\n' + renderBlocks(q) + '\n</blockquote>');
        continue;
      }

      // 列表
      if (RE.ul.test(line) || RE.ol.test(line)) {
        var list = parseList(lines, i);
        out.push(list.html);
        i = list.next;
        continue;
      }

      // 表格
      if (isTableStart(lines, i)) {
        var headCells = splitRow(line);
        var aligns = splitRow(lines[i + 1]).map(function (c) {
          var l = c.charAt(0) === ':';
          var r = c.charAt(c.length - 1) === ':';
          return l && r ? 'center' : r ? 'right' : l ? 'left' : '';
        });
        while (aligns.length < headCells.length) aligns.push('');
        i += 2;
        var rows = [];
        while (i < n && !RE.blank.test(lines[i]) && lines[i].indexOf('|') >= 0 &&
               !RE.fence.test(lines[i]) && !RE.heading.test(lines[i]) &&
               !RE.quote.test(lines[i]) && !RE.hr.test(lines[i])) {
          rows.push(splitRow(lines[i]));
          i++;
        }
        function cell(tag, content, idx) {
          var al = aligns[idx] || '';
          return '<' + tag + (al ? ' style="text-align:' + al + '"' : '') + '>' + renderInline(content || '') + '</' + tag + '>';
        }
        var table = '<div class="table-wrap"><table><thead><tr>' +
          headCells.map(function (c, idx) { return cell('th', c, idx); }).join('') + '</tr></thead>';
        if (rows.length) {
          table += '<tbody>' + rows.map(function (r) {
            return '<tr>' + headCells.map(function (_, idx) { return cell('td', r[idx] || '', idx); }).join('') + '</tr>';
          }).join('') + '</tbody>';
        }
        table += '</table></div>';
        out.push(table);
        continue;
      }

      // 独立成行的链接：渲染成可点击跳转的链接卡片
      var sole = parseSoleLink(line);
      if (sole) {
        out.push(renderLinkCard(sole));
        i++;
        continue;
      }

      // 段落（顺便识别 Setext 标题：下一行是 === 或 ---）
      var para = [line];
      i++;
      var setextLevel = 0;
      while (i < n) {
        var nl = lines[i];
        if (RE.blank.test(nl)) break;
        if (RE.setext.test(nl)) {
          setextLevel = nl.trim().charAt(0) === '=' ? 1 : 2;
          i++;
          break;
        }
        if (startsBlock(nl, lines[i + 1])) break;
        para.push(nl);
        i++;
      }
      if (setextLevel) {
        out.push('<h' + setextLevel + '>' + renderInline(para.join(' ')) + '</h' + setextLevel + '>');
      } else {
        out.push('<p>' + renderInline(para.join('\n')) + '</p>');
      }
    }

    return out.join('\n');
  }

  function renderMarkdown(src) {
    var text = String(src == null ? '' : src)
      .replace(/\r\n?/g, '\n')
      .replace(/\u0000/g, '')
      .replace(/\t/g, '    ');
    if (!text.trim()) return '';
    return renderBlocks(text.split('\n'));
  }

  var api = {
    render: renderMarkdown,
    highlight: highlight,
    escapeHtml: escapeHtml
  };

  global.MarkLab = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
