# zhihu-note-automation

将 Obsidian `[^n]` 脚注自动转为知乎原生注释，同时支持 Markdown 格式（粗体、斜体、标题）的原地应用。

## 快速开始

```bash
git clone https://github.com/Logan-Conway-042/zhihu-note-automation.git
cd zhihu-note-automation
npm install
npm run auth          # 首次：扫码登录知乎
npm run dry           # 检查文章完整性
npm run notes         # 注入脚注
npm run format        # 应用格式
```

## 使用

```bash
# 方式 1：默认文件（input/article.md）
npm run notes
npm run format

# 方式 2：指定文章和编辑页
$env:ZHIHU_ARTICLE_PATH = "C:/path/to/文章.md"
$env:ZHIHU_EDIT_URL = "https://zhuanlan.zhihu.com/p/文章ID/edit"
npm run notes
npm run format
```

## 文章格式

```markdown
# 标题

这是**粗体**和*斜体*测试。[^1]

[^1]: 脚注内容写在这里。
```

## 命令

| 命令 | 作用 |
|------|------|
| `npm run dry` | 检查脚注引用是否一一对应 |
| `npm run notes` | 写入正文 + 插入原生注释 |
| `npm run format` | 扫描 ** * # 标记 → 应用格式 |
| `npm run auth` | 刷新知乎登录态 |
| `npm run debug` | 带 Trace 调试 |

## 注意事项

- 知乎编辑器基于 Draft.js，不要用 `execCommand` 操作 DOM
- 标题只有 H1 和 H2（无 H3）
- 注释按钮需要先选中文本再点击
- 登录态保存在 `playwright/.auth/`（已 gitignore）
