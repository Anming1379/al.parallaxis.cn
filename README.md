# ALambda

[![AI Generated](https://img.shields.io/badge/AI-Generated-6b4bff?style=flat-square)](https://github.com/Anming1379/al.parallaxis.cn)
[![License: MIT](https://img.shields.io/badge/License-MIT-6b4bff?style=flat-square)](LICENSE)

ALambda 是一个纯前端、完全本地的工具网站。视觉沿用 parallaxis.cn 的白纸紫墨体系：Urbanist + Lekton、细边框、直角、四角星与紫色强调，提供明暗两套主题。所有工具都在浏览器里运行，不需要构建、安装或联网，文件不会离开本机。

仓库地址：https://github.com/Anming1379/al.parallaxis.cn

## 工具

- **Glyph Lab**（`pages/glyph-lab.html`）— 本地字体预览：拖入 TTF、OTF、WOFF、WOFF2 文件或整个字体文件夹（含子文件夹）即可批量查看矢量样张、可变字体轴、命名实例与字符覆盖，文件不会上传。
- **Mark Lab**（`pages/mark-lab.html`）— Markdown 工作台：左栏编辑、右栏实时预览，支持链接卡片、代码高亮与一键复制，可导出带样式的完整 HTML 页面。

## 使用

直接双击根目录 `index.html` 打开 ALambda 首页，从工具卡片进入各个工具即可，不需要构建、服务器或联网。

也可以用任意静态服务器打开：

```bash
python -m http.server 8765
# 首页            http://127.0.0.1:8765/
# Glyph Lab       http://127.0.0.1:8765/pages/glyph-lab.html
# Mark Lab        http://127.0.0.1:8765/pages/mark-lab.html
```

每个工具页都提供返回 ALambda 首页的入口；三个页面共用明暗主题偏好（`localStorage` 键 `alambda.theme`，兼容旧的 `glyphlab.theme` 与 `marklab.theme`）。

## 目录

```text
index.html                 ALambda 首页（导航与工具入口）
assets/css/home.css        首页视觉与响应式
assets/css/style.css       Glyph Lab 样式
assets/js/app.js           Glyph Lab 交互
assets/js/font-parse.js    Glyph Lab 字体解析
assets/font/               自托管 Urbanist、Lekton 及 OFL 许可证（全站共用）
assets/img/favicon.svg     站点图标
pages/glyph-lab.html       Glyph Lab 字体预览
pages/glyph-lab.md         Glyph Lab 说明
pages/mark-lab.html        Mark Lab Markdown 工作台
pages/style.css            Mark Lab 样式
pages/markdown.js          Mark Lab 解析器与语法高亮
pages/app.js               Mark Lab 交互与导入导出
pages/mark-lab.md          Mark Lab 说明
LICENSE                    MIT License
```

## AI 生成说明

本站网页的页面结构、样式、脚本与文档由 AI（DeepSeek）生成，并经人工审核与验收；网页首页页脚与仓库均已标注「网页由 AI 生成」。

## 开源许可

本项目代码与文档以 [MIT License](LICENSE) 开源，Copyright (c) 2026 Anming。

## 字体许可

界面字体 Urbanist 与 Lekton 以 SIL Open Font License 1.1 授权，许可证文本位于 `assets/font/`。用户载入的字体只在本机浏览器内使用，不会被复制或上传。

## 浏览器

面向支持 CSS 自定义属性、`color-mix()`、`FontFace` 与现代 JavaScript 的近期浏览器（Chrome、Edge、Firefox、Safari）。页面无第三方运行时依赖。
