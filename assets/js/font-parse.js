/* ==========================================================================
   Glyph Lab — font-parse.js
   浏览器端字体解析：TTF / OTF / WOFF / WOFF2
   - sfnt / WOFF 读取 name、fvar、maxp、head、OS/2、cmap
   - WOFF2 交给 FontFace 预览；可变轴使用常用轴兜底
   暴露 window.GlyphFontParse
   ========================================================================== */
(function (global) {
  'use strict';

  var SIG_TRUETYPE = 0x00010000;
  var SIG_OTTO = 0x4F54544F;
  var SIG_TRUE = 0x74727565;
  var SIG_TYP1 = 0x74797031;
  var SIG_TTCF = 0x74746366;
  var SIG_WOFF = 0x774F4646;
  var SIG_WOFF2 = 0x774F4632;

  var MAX_FILE_SIZE = 80 * 1024 * 1024;
  var VALID_TAG = /^[A-Za-z0-9]{4}$/;

  var AXIS_LABELS = {
    wght: { zh: '字重', en: 'Weight' },
    wdth: { zh: '字宽', en: 'Width' },
    slnt: { zh: '倾斜', en: 'Slant' },
    ital: { zh: '斜体', en: 'Italic' },
    opsz: { zh: '光学尺寸', en: 'Optical size' },
    GRAD: { zh: '等级', en: 'Grade' },
    XTRA: { zh: '特粗', en: 'Extra black' },
    XOPQ: { zh: '横竖对比', en: 'X opaque' },
    YOPQ: { zh: '纵横对比', en: 'Y opaque' },
    YTLC: { zh: '小写高度', en: 'Lowercase height' },
    YTUC: { zh: '大写高度', en: 'Uppercase height' },
    YTAS: { zh: '升部', en: 'Ascender' },
    YTDE: { zh: '降部', en: 'Descender' },
    YTFI: { zh: '图元', en: 'Figure' },
    YTRA: { zh: '横细', en: 'Thin stroke' },
    CASL: { zh: '随意', en: 'Casual' },
    CRSV: { zh: '曲线', en: 'Cursive' },
    MONO: { zh: '等宽', en: 'Monospace' },
    SOFT: { zh: '柔和', en: 'Softness' },
    WONK: { zh: '古怪', en: 'Wonky' },
    FILL: { zh: '填充', en: 'Fill' },
    HEXP: { zh: '六边形', en: 'Hex' },
    BNCE: { zh: '弹跳', en: 'Bounce' },
    INFM: { zh: '信息', en: 'Informality' },
    SPAC: { zh: '间距', en: 'Spacing' },
    EDPT: { zh: '山形', en: 'Extrusion depth' },
    BLED: { zh: '出血', en: 'Bleed' },
    SCAN: { zh: '扫描线', en: 'Scanlines' },
    POPS: { zh: '流行', en: 'Popsicle' },
    EXPO: { zh: '爆炸', en: 'Explode' },
    YEAA: { zh: '语气', en: 'Yeaaah' },
    SHLN: { zh: '阴影', en: 'Shadow' },
    HORZ: { zh: '水平', en: 'Horizontal' },
    VERT: { zh: '垂直', en: 'Vertical' },
    SHRP: { zh: '锐利', en: 'Sharpness' },
    TRCK: { zh: '字距', en: 'Tracking' }
  };

  var COMMON_AXES = [
    { tag: 'wght', min: 100, max: 900, def: 400, zh: '字重', en: 'Weight' },
    { tag: 'wdth', min: 75, max: 125, def: 100, zh: '字宽', en: 'Width', step: 0.5 },
    { tag: 'slnt', min: -12, max: 0, def: 0, zh: '倾斜', en: 'Slant', step: 0.5 },
    { tag: 'opsz', min: 8, max: 144, def: 14, zh: '光学尺寸', en: 'Optical size', step: 1 }
  ];

  // ---------------------------------------------------------------- 低层读取
  function u16(b, o) {
    if (o < 0 || o + 2 > b.length) return 0;
    return (b[o] << 8) | b[o + 1];
  }

  function u32(b, o) {
    if (o < 0 || o + 4 > b.length) return 0;
    return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  }

  function i32(b, o) {
    return u32(b, o) | 0;
  }

  function fixed(b, o) {
    return i32(b, o) / 65536;
  }

  function readTag(b, o) {
    if (o < 0 || o + 4 > b.length) return '';
    return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  }

  function roundNum(n) {
    var v = Math.round(n * 10000) / 10000;
    return Object.is(v, -0) ? 0 : v;
  }

  function sanitizeText(s) {
    return String(s || '')
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cleanFileName(name) {
    return String(name || '')
      .replace(/\.[^.]+$/, '')
      .replace(/_+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || '未命名字体';
  }

  // ---------------------------------------------------------------- 表目录
  function formatFromSignature(sig) {
    if (sig === SIG_WOFF) return 'WOFF';
    if (sig === SIG_WOFF2) return 'WOFF2';
    if (sig === SIG_OTTO) return 'OTF';
    if (sig === SIG_TRUETYPE || sig === SIG_TRUE || sig === SIG_TYP1) return 'TTF';
    return null;
  }

  function parseSfntDirectory(bytes) {
    var numTables = u16(bytes, 4);
    if (!numTables || numTables > 512) throw new Error('字体表目录损坏');
    var tables = Object.create(null);
    for (var i = 0; i < numTables; i++) {
      var o = 12 + i * 16;
      if (o + 16 > bytes.length) break;
      var tag = readTag(bytes, o);
      if (!VALID_TAG.test(tag)) continue;
      var offset = u32(bytes, o + 8);
      var length = u32(bytes, o + 12);
      if (!offset || !length || offset + length > bytes.length) continue;
      tables[tag] = { offset: offset, length: length };
    }
    if (!Object.keys(tables).length) throw new Error('读不到字体表');
    return tables;
  }

  function parseWoffDirectory(bytes) {
    if (bytes.length < 44) throw new Error('WOFF 文件头不完整');
    var numTables = u16(bytes, 12);
    if (!numTables || numTables > 512) throw new Error('WOFF 表目录损坏');
    var tables = Object.create(null);
    for (var i = 0; i < numTables; i++) {
      var o = 44 + i * 20;
      if (o + 20 > bytes.length) break;
      var tag = readTag(bytes, o);
      if (!VALID_TAG.test(tag)) continue;
      var offset = u32(bytes, o + 4);
      var compLength = u32(bytes, o + 8);
      var origLength = u32(bytes, o + 12);
      if (!compLength || offset + compLength > bytes.length) continue;
      tables[tag] = {
        offset: offset,
        compLength: compLength,
        origLength: origLength
      };
    }
    if (!Object.keys(tables).length) throw new Error('读不到 WOFF 表');
    return tables;
  }

  async function inflateZlib(data) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('浏览器不支持解压 WOFF');
    }
    var stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function createTableReader(bytes, tables, kind) {
    var cache = new Map();
    return function getTable(tag) {
      if (cache.has(tag)) return cache.get(tag);
      var entry = tables[tag];
      var promise;
      if (!entry) {
        promise = Promise.resolve(null);
      } else if (kind === 'sfnt') {
        promise = Promise.resolve(bytes.subarray(entry.offset, entry.offset + entry.length));
      } else if (entry.compLength >= entry.origLength) {
        promise = Promise.resolve(bytes.subarray(entry.offset, entry.offset + entry.compLength));
      } else {
        var slice = bytes.subarray(entry.offset, entry.offset + entry.compLength);
        promise = inflateZlib(slice).catch(function (err) {
          console.warn('[GlyphLab] 解压 ' + tag + ' 表失败', err);
          return null;
        });
      }
      cache.set(tag, promise);
      return promise;
    };
  }

  async function safeTable(getTable, tag) {
    try {
      return await getTable(tag);
    } catch (err) {
      console.warn('[GlyphLab] 读取 ' + tag + ' 表失败', err);
      return null;
    }
  }

  // ---------------------------------------------------------------- name
  function decodeName(bytes, start, length, platform) {
    var out = '';
    if (platform === 0 || platform === 3) {
      var end = start + length - (length % 2);
      for (var i = start; i < end; i += 2) {
        out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
      }
    } else {
      for (var j = 0; j < length; j++) out += String.fromCharCode(bytes[start + j]);
    }
    return sanitizeText(out);
  }

  function nameKey(platform, language) {
    if (platform === 3) {
      if ([0x804, 0x404, 0x1004, 0x1404, 0x7C04, 0x304].indexOf(language) !== -1) return 'zh';
      if ([0x409, 0x809, 0x0].indexOf(language) !== -1) return 'en';
      return 'other';
    }
    if (platform === 0 || platform === 1) return 'en';
    return 'other';
  }

  function parseNameTable(t) {
    var map = Object.create(null);
    if (!t || t.length < 6) return map;
    var count = Math.min(u16(t, 2), 2000);
    var stringOffset = u16(t, 4);
    for (var i = 0; i < count; i++) {
      var o = 6 + i * 12;
      if (o + 12 > t.length) break;
      var platform = u16(t, o);
      var language = u16(t, o + 4);
      var nameID = u16(t, o + 6);
      var length = u16(t, o + 8);
      var offset = u16(t, o + 10);
      var start = stringOffset + offset;
      if (!nameID || !length || start + length > t.length) continue;
      var text = decodeName(t, start, length, platform);
      if (!text) continue;
      var key = nameKey(platform, language);
      var item = map[nameID] || (map[nameID] = {});
      if (!item[key]) item[key] = text;
    }
    return map;
  }

  function pickName(map, id) {
    var item = map && map[id];
    if (!item) return '';
    return item.zh || item.en || item.other || '';
  }

  // ---------------------------------------------------------------- fvar
  function axisStep(axis) {
    var range = axis.max - axis.min;
    if (!(range > 0)) return 1;
    var ints = [axis.min, axis.default, axis.max].every(function (v) {
      return Math.abs(v - Math.round(v)) < 1e-6;
    });
    if (ints) return 1;
    if (range <= 2) return 0.01;
    if (range <= 20) return 0.1;
    return 0.5;
  }

  function parseFvar(t, names) {
    if (!t || t.length < 16) return { axes: [], instances: [] };
    var axesOffset = u16(t, 4);
    var axisCount = Math.min(u16(t, 8), 128);
    var axisSize = u16(t, 10);
    var instanceCount = Math.min(u16(t, 12), 256);
    var instanceSize = u16(t, 14);
    if (!axisCount || axisSize < 20) return { axes: [], instances: [] };

    var axes = [];
    var tagsByIndex = [];

    for (var i = 0; i < axisCount; i++) {
      var o = axesOffset + i * axisSize;
      if (o + 20 > t.length) {
        tagsByIndex.push(null);
        continue;
      }
      var tag = readTag(t, o);
      var safe = VALID_TAG.test(tag) ? tag : null;
      tagsByIndex.push(safe);
      if (!safe) continue;

      var min = roundNum(fixed(t, o + 4));
      var def = roundNum(fixed(t, o + 8));
      var max = roundNum(fixed(t, o + 12));
      if (!isFinite(min) || !isFinite(def) || !isFinite(max)) continue;
      if (min > max) {
        var swap = min;
        min = max;
        max = swap;
      }
      def = Math.min(max, Math.max(min, def));
      if (max - min < 1e-6) continue;

      var nameID = u16(t, o + 18);
      var fontName = pickName(names, nameID);
      var label = AXIS_LABELS[safe];
      var axis = {
        tag: safe,
        min: min,
        max: max,
        default: def,
        zh: label ? label.zh : (fontName || safe),
        en: label ? label.en : '',
        fontName: fontName,
        guessed: false
      };
      axis.step = axisStep(axis);
      axes.push(axis);
    }

    var instances = [];
    var instBase = axesOffset + axisCount * axisSize;
    for (var j = 0; j < instanceCount; j++) {
      var p = instBase + j * instanceSize;
      if (p + 4 > t.length) break;
      var instName = pickName(names, u16(t, p)) || ('Instance ' + (j + 1));
      var coords = {};
      var valid = true;
      for (var k = 0; k < axisCount; k++) {
        var co = p + 4 + k * 4;
        if (co + 4 > t.length) {
          valid = false;
          break;
        }
        var axisTag = tagsByIndex[k];
        if (axisTag) coords[axisTag] = roundNum(fixed(t, co));
      }
      if (!valid) break;
      if (Object.keys(coords).length) {
        instances.push({ name: instName, coords: coords });
      }
    }

    return { axes: axes, instances: instances };
  }

  // ---------------------------------------------------------------- cmap
  function parseCmapSubtable(t, off, format) {
    var set = new Set();
    var i, cp, glyph, count;

    if (format === 12 || format === 13) {
      var groups = Math.min(u32(t, off + 12), 200000);
      var base = off + 16;
      for (i = 0; i < groups; i++) {
        var g = base + i * 12;
        if (g + 12 > t.length) break;
        var start = u32(t, g);
        var end = u32(t, g + 4);
        var startGlyph = u32(t, g + 8);
        if (end < start) continue;
        if (end - start > 2000000) continue;
        for (cp = start; cp <= end; cp++) {
          if (format === 12) {
            glyph = startGlyph + (cp - start);
          } else {
            glyph = startGlyph;
          }
          if (glyph !== 0) set.add(cp);
          if (cp > 0x10FFFF) break;
          if (set.size > 1000000) return set;
        }
      }
      return set;
    }

    if (format === 4) {
      var segCount = u16(t, off + 6) >> 1;
      if (!segCount) return set;
      var endArr = off + 14;
      var startArr = endArr + segCount * 2 + 2;
      var deltaArr = startArr + segCount * 2;
      var rangeArr = deltaArr + segCount * 2;
      if (rangeArr + segCount * 2 > t.length) return set;
      for (i = 0; i < segCount; i++) {
        var segEnd = u16(t, endArr + i * 2);
        var segStart = u16(t, startArr + i * 2);
        if (segStart > segEnd) continue;
        var delta = u16(t, deltaArr + i * 2);
        var rangeOffset = u16(t, rangeArr + i * 2);
        if (segEnd === 0xFFFF && segStart === 0xFFFF) continue;
        for (cp = segStart; cp <= segEnd && cp !== 0xFFFF; cp++) {
          if (rangeOffset === 0) {
            glyph = (cp + delta) & 0xFFFF;
          } else {
            var glyphOff = rangeArr + i * 2 + rangeOffset + (cp - segStart) * 2;
            glyph = u16(t, glyphOff);
            if (glyph) glyph = (glyph + delta) & 0xFFFF;
          }
          if (glyph !== 0) set.add(cp);
          if (set.size > 1000000) return set;
        }
      }
      return set;
    }

    if (format === 6) {
      var first = u16(t, off + 6);
      count = Math.min(u16(t, off + 8), 65535);
      for (i = 0; i < count; i++) {
        glyph = u16(t, off + 10 + i * 2);
        if (glyph) set.add(first + i);
      }
      return set;
    }

    if (format === 0) {
      for (i = 0; i < 256; i++) {
        glyph = u16(t, off + 6 + i);
        if (glyph) set.add(i);
      }
    }
    return set;
  }

  function parseCmap(t) {
    if (!t || t.length < 4) return null;
    var count = Math.min(u16(t, 2), 64);
    var records = [];
    for (var i = 0; i < count; i++) {
      var o = 4 + i * 8;
      if (o + 8 > t.length) break;
      var platform = u16(t, o);
      var encoding = u16(t, o + 2);
      var sub = u32(t, o + 4);
      if (sub + 2 > t.length) continue;
      var format = u16(t, sub);
      var score = 0;
      if (format === 12) score = 1000;
      else if (format === 13) score = 900;
      else if (format === 4) score = 700;
      else if (format === 6) score = 500;
      else if (format === 0) score = 300;
      else continue;
      if (platform === 3 && encoding === 10) score += 120;
      else if (platform === 3 && encoding === 1) score += 90;
      else if (platform === 0) score += 70;
      else if (platform === 3 && encoding === 0) score += 50;
      records.push({ sub: sub, format: format, score: score });
    }
    records.sort(function (a, b) { return b.score - a.score; });

    var parsedAny = false;
    for (var j = 0; j < records.length; j++) {
      try {
        var set = parseCmapSubtable(t, records[j].sub, records[j].format);
        parsedAny = true;
        if (set.size) return set;
      } catch (err) {
        console.warn('[GlyphLab] cmap 子表解析失败', err);
      }
    }
    return parsedAny ? new Set() : null;
  }

  // ---------------------------------------------------------------- 汇总
  async function parseFontTables(getTable) {
    var buffers = await Promise.all(['name', 'fvar', 'maxp', 'head', 'OS/2', 'cmap'].map(function (tag) {
      return safeTable(getTable, tag);
    }));

    var nameT = buffers[0];
    var fvarT = buffers[1];
    var maxpT = buffers[2];
    var headT = buffers[3];
    var os2T = buffers[4];
    var cmapT = buffers[5];

    var names = nameT ? parseNameTable(nameT) : Object.create(null);
    var meta = {
      family: pickName(names, 16) || pickName(names, 1) || pickName(names, 4) || '',
      style: pickName(names, 17) || pickName(names, 2) || '',
      fullName: pickName(names, 4) || '',
      version: pickName(names, 5) || '',
      designer: pickName(names, 9) || '',
      manufacturer: pickName(names, 8) || '',
      copyright: pickName(names, 0) || '',
      license: pickName(names, 13) || '',
      numGlyphs: 0,
      upm: 0,
      weightClass: 0,
      italic: false
    };

    if (maxpT && maxpT.length >= 6) meta.numGlyphs = u16(maxpT, 4);
    if (headT && headT.length >= 46) {
      meta.upm = u16(headT, 18);
      meta.macStyle = u16(headT, 44);
    }
    if (os2T && os2T.length >= 64) {
      meta.weightClass = u16(os2T, 4);
      meta.fsSelection = u16(os2T, 62);
    }
    meta.italic = !!(meta.macStyle & 2) || !!(meta.fsSelection & 1);

    var fvar = fvarT ? parseFvar(fvarT, names) : { axes: [], instances: [] };
    var cmap = null;
    try {
      cmap = cmapT ? parseCmap(cmapT) : null;
    } catch (err) {
      console.warn('[GlyphLab] cmap 解析失败', err);
    }

    return {
      meta: meta,
      axes: fvar.axes,
      instances: fvar.instances,
      cmap: cmap
    };
  }

  function commonAxes() {
    return COMMON_AXES.map(function (raw) {
      var axis = {
        tag: raw.tag,
        min: raw.min,
        max: raw.max,
        default: raw.def,
        zh: raw.zh,
        en: raw.en,
        guessed: true
      };
      axis.step = raw.step || axisStep(axis);
      return axis;
    });
  }

  function initValues(axes) {
    var values = {};
    axes.forEach(function (a) { values[a.tag] = a.default; });
    return values;
  }

  // ---------------------------------------------------------------- 主入口
  async function loadFontFile(file) {
    if (!file) throw new Error('没有文件');
    if (!file.size) throw new Error('文件是空的');
    if (file.size > MAX_FILE_SIZE) throw new Error('文件超过 80 MB');
    if (!global.FontFace || !document.fonts) throw new Error('浏览器不支持 FontFace');

    var buffer = await file.arrayBuffer();
    var bytes = new Uint8Array(buffer);
    if (bytes.length < 12) throw new Error('文件太小，不像字体');

    var sig = u32(bytes, 0);
    if (sig === SIG_TTCF) throw new Error('TTC / OTC 字体合集暂不支持，请先拆成单个字体');
    var format = formatFromSignature(sig);
    if (!format) throw new Error('字体签名不对，可能不是 TTF / OTF / WOFF / WOFF2');

    var baseName = cleanFileName(file.name);
    var meta = {
      family: baseName,
      style: '',
      fullName: baseName,
      version: '',
      designer: '',
      manufacturer: '',
      numGlyphs: 0,
      upm: 0,
      weightClass: 0,
      italic: false
    };
    var axes = [];
    var instances = [];
    var cmap = null;
    var parsed = false;

    if (format !== 'WOFF2') {
      try {
        var tables = format === 'WOFF' ? parseWoffDirectory(bytes) : parseSfntDirectory(bytes);
        var reader = createTableReader(bytes, tables, format === 'WOFF' ? 'woff' : 'sfnt');
        var info = await parseFontTables(reader);
        meta = Object.assign(meta, info.meta);
        axes = info.axes;
        instances = info.instances;
        cmap = info.cmap;
        parsed = true;
      } catch (err) {
        console.warn('[GlyphLab] 字体表解析失败，继续尝试预览', err);
      }
    }

    if (!meta.family) meta.family = baseName;

    global.__glyphLabSeq = (global.__glyphLabSeq || 0) + 1;
    var internalName = 'GlyphLab' + global.__glyphLabSeq;

    var options = { display: 'block' };
    var hasItalicAxis = axes.some(function (a) { return a.tag === 'ital'; });
    if (meta.italic && !hasItalicAxis) options.style = 'italic';

    var wght = axes.find(function (a) { return a.tag === 'wght'; });
    if (wght) {
      var wmin = Math.max(1, Math.min(1000, Math.round(wght.min)));
      var wmax = Math.max(1, Math.min(1000, Math.round(wght.max)));
      if (wmin > wmax) {
        var sw = wmin;
        wmin = wmax;
        wmax = sw;
      }
      options.weight = wmin + ' ' + wmax;
    } else if (meta.weightClass >= 1 && meta.weightClass <= 1000) {
      options.weight = String(Math.round(meta.weightClass));
    }

    var face = new FontFace(internalName, buffer, options);
    document.fonts.add(face);
    try {
      await face.load();
    } catch (err) {
      document.fonts.delete(face);
      throw new Error('浏览器无法加载这款字体，可能文件损坏或格式不受支持');
    }

    var font = {
      internalName: internalName,
      face: face,
      format: format,
      family: meta.family || baseName,
      style: meta.style || '',
      fullName: meta.fullName || meta.family || baseName,
      meta: meta,
      parsed: parsed,
      guessed: false,
      axes: axes,
      instances: instances,
      cmap: cmap,
      values: initValues(axes),
      fileName: file.name,
      fileSize: file.size
    };

    if (format === 'WOFF2') {
      font.guessed = true;
      font.axes = commonAxes();
      font.instances = [];
      font.cmap = null;
      font.values = initValues(font.axes);
    }

    return font;
  }

  global.GlyphFontParse = {
    MAX_FILE_SIZE: MAX_FILE_SIZE,
    loadFontFile: loadFontFile,
    commonAxes: commonAxes
  };
})(window);
