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

- 脚注编号随意，但正文引用和文末定义必须一一对应
- 格式脚本会原地修改编辑器内容，放心不会丢字
- 知乎只支持 H1 和 H2 标题，`###` 会自动变成加粗
- 脚本不会自动点"发布"，最终发布由你人工确认
- 如果登录过期，重新运行 `npm run auth` 扫码即可
