# AGENTS.md — zhihu-note-automation

## 项目概述

将 Obsidian 格式的 `[^n]` 脚注文章自动注入为知乎专栏原生注释，同时支持 Markdown 格式标记（粗体、斜体、标题）的原地应用。

## 技术栈

TypeScript + Playwright Test + Node.js。知乎编辑器基于 Draft.js。

## 目录结构

```
├── input/article.md              # 测试范文（《雨天的咖啡馆》，8 条脚注）
├── src/
│   ├── config/selectors.ts       # ❗ 知乎 DOM 定位器（改版时只改这里）
│   ├── parser/
│   │   ├── parseArticle.ts       # 解析 [^n] 脚注定义 + dryRun()
│   │   ├── injectTokens.ts       # [^n] → [[[ZH_NOTE_xxxx]]]
│   │   └── formatParser.ts       # **bold** *italic* # heading → format token
│   ├── browser/
│   │   ├── editorActions.ts      # 编辑器读写（keyboard.insertText，非 execCommand）
│   │   ├── noteActions.ts        # 注释插入 + 重试（最多 3 次）
│   │   ├── formatActions.ts      # 格式应用（工具条模式 + 原地模式）
│   │   └── validators.ts         # 逐条校验 + 终末校验
│   └── tests/
│       ├── zhihu-note.spec.ts    # 🅰️ npm run notes
│       └── zhihu-format.spec.ts  # 🅱️ npm run format
├── scripts/auth.mjs              # 保存知乎登录态
├── scripts/run.mjs               # 快捷封装
├── playwright.config.ts
├── package.json
└── tsconfig.json
```

## 两条独立命令（完全解耦，互不干扰）

```bash
npm run dry      # Dry-run 检查文章完整性（不需浏览器）
npm run notes    # 只做脚注：写入正文 + 插入原生注释
npm run format   # 只做格式：扫描已有 ** * # 标记 → 工具条按钮 → 删标记
npm run auth     # 刷新登录态
npm run debug    # 带 Trace 的调试模式
npm run report   # 打开 HTML 报告
```

## 核心技术教训

### Draft.js 编辑器自动化

- ❌ `execCommand('insertText')` 不触发 beforeinput/input 事件，Draft.js 不会更新 EditorState，实测丢失 2/3 内容
- ✅ `page.keyboard.insertText()` 触发完整键盘事件链，46/46 注释 100% 成功
- ❌ `locator.fill()` 对 contenteditable 无效（Draft.js 不识别）
- ⚠️ HTML 粘贴可保留 H2 标题，但 strong/em 会被知乎过滤降级

### 知乎编辑器限制

- 标题按钮在 H1 → H2 → 正文 间循环，**没有 H3**（H3 自动降级为粗体）
- 注释按钮需要**先选中文本**才能触发（而非光标位置插入）
- 工具栏按钮有 aria-label：`加粗` `斜体` `标题` `引用` `列表` `代码块` `分割线`

### 格式处理两步走

1. `npm run notes` 写入正文 + 插入脚注（正文中 `**` `*` `#` 标记原样保留）
2. `npm run format` 扫描编辑器现有内容中的标记 → 原地应用格式

两步可以颠倒顺序、也可以只跑其中一个。

## 环境配置

- Node.js v20+、npm 10+
- 登录态保存在 `playwright/.auth/zhihu.json`（`.gitignore` 已排除）
- 浏览器 profile 在 `playwright/.profile/`（`.gitignore` 已排除）
- 备份目录 `backup/`（`.gitignore` 已排除）
- Windows PowerShell 编码需设为 UTF-8：`chcp 65001`
- 使用 `$env:ZHIHU_ARTICLE_PATH` 和 `$env:ZHIHU_EDIT_URL` 指定文章和编辑页

## 项目隔离

- zhihu-note-automation 是独立 git 仓库，已推送到 GitHub
- 不要以 `PROJECTS/` 根目录作为工作区打开
- 每次只打开 zhihu-note-automation 作为工作区
