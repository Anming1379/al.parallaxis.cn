# Glyph Lab

一个纯前端、完全本地的字体预览工具。拖入字体文件即可查看矢量样张、可变字体轴、命名实例、字符覆盖情况，所有解析都在浏览器里完成，文件不会离开本机。

页面视觉沿用 parallaxis.cn 的白纸紫墨体系：Urbanist + Lekton、细边框与紫色强调，提供明暗两套主题，整体收敛成一块单屏工作台：左侧样张，右侧参数。

## 使用

直接双击 `pages/glyph-lab.html` 即可，不需要构建、服务器或联网。也可以从 ALambda 首页（根目录 `index.html`）的工具卡片进入；页面右上角的网格按钮可返回首页。

用任意静态服务器打开：

```bash
python -m http.server 8765
# http://127.0.0.1:8765/pages/glyph-lab.html
```

## 功能

- 支持 TTF、OTF、WOFF、WOFF2，可一次拖入多款字体
- 顶栏自定义字体下拉切换已载入字体，下拉列表与当前按钮都用各字体自己的字体渲染名称，样张、轴、字符区同步更新
- 全局隐藏滚动条（页面、参数面板、字符区、输入框与下拉列表），仍可用滚轮、触控和键盘滚动
- 手动输入预览文字：右侧「预览文字」多行输入框实时同步样张（最多 2000 字符，支持换行），也可以直接点击样张编辑（点击画布空白处即可开始输入，样张内回车换行、粘贴保留换行），双向同步，内置 5 段长格言快速预设（鲁迅、王小波、加缪、狄更斯、王尔德）；样张文字固定左对齐
- 缺字高亮：样张中实时高亮当前字体 `cmap` 未包含的字符（玫红底纹与波浪下划线，悬停可看缺字内容）
- 字号滑杆 8–220 px，默认 24 px，实时应用到样张
- 解析 `fvar` 表，自动生成可变轴滑块与命名实例下拉；静态字体显示对应空状态
- 字符表按大写、小写、数字、标点、中文取样分组，缺字自动标记
- 覆盖检测：输入任意文字，逐个码位检查字体是否真正包含对应字形
- 字体元信息折叠展示：格式、大小、字形数、码位数、UPM、轴、实例、版本、设计者
- 首屏放样张和全部可调参数，字符与覆盖作为次要内容向下滚动
- 明暗主题切换（与 ALambda 其它页面共用偏好），键盘与移动端可用，无第三方运行时依赖

## 限制

- TTC / OTC 字体合集暂不支持，需要先拆成单个字体
- 单个文件上限 80 MB，最多同时保留 200 款字体；超过上限时自动替换最先载入的字体
- WOFF2 无法在纯前端高效解压 `fvar` 表，轴信息按常用轴估算，并在界面上标注；其 `cmap` 也无法读取，因此 WOFF2 不做缺字高亮与覆盖检测；样张本身仍使用真实字体渲染
- 缺字高亮与覆盖检测依据 `cmap` 码位表，不等同于逐字形轮廓校验

## 目录

```text
pages/glyph-lab.html       Glyph Lab 页面结构
assets/css/style.css       Glyph Lab 视觉系统与响应式布局
assets/js/font-parse.js    sfnt / WOFF 解析、FontFace 加载
assets/js/app.js           Glyph Lab 界面状态与交互
assets/font/               自托管 Urbanist、Lekton 及 OFL 许可证（全站共用）
assets/img/favicon.svg     站点图标
```

## 相关页面

- ALambda 首页：`../index.html`
- Mark Lab（Markdown 工作台）：`mark-lab.html`，说明见 `mark-lab.md`

## AI 生成与许可

本页由 AI（DeepSeek）生成，并经人工审核与验收；代码与文档以 [MIT License](../LICENSE) 开源，Copyright (c) 2026 Anming。

## 字体许可

界面字体 Urbanist 与 Lekton 以 SIL Open Font License 1.1 授权，许可证文本位于 `assets/font/`。用户载入的字体只在本机浏览器内使用，不会被复制或上传。

## 浏览器

面向支持 `FontFace`、CSS 自定义属性与 `font-variation-settings` 的现代浏览器（Chrome、Edge、Firefox、Safari 近期版本）。
