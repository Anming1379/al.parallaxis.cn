# Mark Lab

一个纯前端、完全本地的 Markdown 编辑器与 HTML 转换器：左栏写作，右栏实时排版。视觉沿用 parallaxis.cn / Glyph Lab 的白纸紫墨体系，Urbanist + Lekton、细边框、直角、四角星，提供明暗两套主题。

## 使用

直接双击 `pages/mark-lab.html` 即可使用，不需要构建、服务器或联网。也可以从 ALambda 首页（`../index.html`）的 Mark Lab 卡片进入；页面左上角的品牌可返回首页。

也可以从项目根目录启动任意静态服务器：

```bash
python -m http.server 8765
# http://127.0.0.1:8765/pages/mark-lab.html
```

## 功能

- 左栏 Markdown 编辑，右栏实时预览；编辑区与预览区滚动同步
- 预览区可在「排版」与「HTML」源码之间切换，源码同样带有语法着色
- 代码块顶部左侧显示语言标签、右侧带「复制」按钮，一键复制原始代码并短暂反馈「已复制」；导出的完整 HTML 同样保留复制功能
- 一键复制 HTML 片段（干净的语义 HTML，不含界面按钮），或导出内嵌样式与复制脚本的完整 HTML 页面（可离线打开，跟随系统明暗）
- 示例文稿首次打开自动载入，之后内容与主题自动保存在 `localStorage`
- 支持直接拖入 `.md` / `.markdown` / `.txt` 文件（上限 5 MB），文稿标题可点击重命名
- 链接卡片：单独成行的链接（`[标题](https://…)`、`<https://…>` 或裸链接）渲染为整块可点击卡片，悬停有动效，点击在新页面打开；行内网页链接同样在新页面打开
- 零依赖 Markdown 解析：ATX 标题与 Setext 标题、强调、加粗、删除线、高亮 `==文字==`、行内代码、链接、图片、自动链接、引用、有序/无序/嵌套列表、任务清单、表格（含对齐）、围栏与缩进代码块、分隔线
- 轻量语法高亮：JavaScript/TypeScript/C/C++/C#/Java/Go/Rust/Python/HTML/CSS/JSON/YAML/Shell 等常见语言
- 安全约定：原始 HTML 一律转义显示；链接只放行 `http(s)`、`mailto`、`tel`、`ftp` 与相对地址，阻断 `javascript:`、`data:` 等危险协议
- 窄屏（≤ 840px）自动收为单栏，通过顶部「编辑 / 预览」标签切换
- 键盘与触屏可用，尊重 `prefers-reduced-motion`

## 快捷键

- `Ctrl/Cmd + B` 加粗选区、`Ctrl/Cmd + I` 斜体、`Ctrl/Cmd + K` 插入链接
- `Tab` / `Shift + Tab` 插入或调整缩进（多行选区按行缩进）
- 在列表、任务清单、引用行尾按 `Enter` 自动续行；空列表项再按一次退出
- `Ctrl/Cmd + S` 立即保存草稿到本地
- 焦点不在输入框时按 `T` 切换明暗主题

## 目录

```text
pages/mark-lab.html   页面结构与示例文稿
pages/style.css       视觉系统、预览排版与响应式
pages/markdown.js     零依赖 Markdown → HTML 解析器与语法高亮
pages/app.js          界面状态、快捷键、草稿与导入导出
```

## AI 生成与许可

本页由 AI（DeepSeek）生成，并经人工审核与验收；代码与文档以 [MIT License](../LICENSE) 开源，Copyright (c) 2026 Anming。

## 浏览器

面向支持 CSS 自定义属性、`color-mix()`、FileReader 与 Blob 下载的现代浏览器（Chrome、Edge、Firefox、Safari 近期版本）。

导出的 HTML 不依赖本项目素材，字体在未安装 Urbanist / Lekton 时自动回落到系统字体；预览区使用的四角星为内联 SVG 数据 URI。
