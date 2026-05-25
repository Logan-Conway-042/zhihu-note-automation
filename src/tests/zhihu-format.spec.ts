import { test } from '@playwright/test';
import fs from 'node:fs';
import {
  readEditorContent,
  fillEditorContent,
} from '../browser/editorActions';
import { parseFormats, FormatToken } from '../parser/formatParser';
import { applyAllFormatsInPlace } from '../browser/formatActions';

// ============================================================
// 配置
// ============================================================
/** 如果编辑器为空，从此文件读取内容写入 */
const FALLBACK_PATH = process.env.ZHIHU_ARTICLE_PATH || 'input/article.md';
const EDIT_URL =
  process.env.ZHIHU_EDIT_URL ||
  'https://zhuanlan.zhihu.com/p/2028195409772781801/edit';

// ============================================================
// 纯格式处理（不碰脚注）
//
// 工作方式：
//   1. 导航到编辑页
//   2. 如果编辑器有内容 → 直接扫描格式标记
//      如果编辑器为空 → 从 FALLBACK_PATH 写入正文 → 再扫描
//   3. 原地扫描 **bold**、*italic*、# heading 等标记
//   4. 逐个：选中内部文本 → 点工具栏按钮 → 删标记字符
//
// 与 npm run notes 完全解耦。
// ============================================================
test('应用 Markdown 格式到知乎编辑器', async ({ page }) => {
  await page.goto(EDIT_URL);
  await page.waitForLoadState('networkidle');

  // ---- 读取或写入 ----
  let content = await readEditorContent(page);

  if (!content || content.trim().length === 0) {
    if (!fs.existsSync(FALLBACK_PATH)) {
      console.log('[提示] 编辑器为空且无输入文件，退出');
      return;
    }
    const raw = fs.readFileSync(FALLBACK_PATH, 'utf-8');
    await fillEditorContent(page, raw);
    console.log(`[写入] 从 ${FALLBACK_PATH} 写入 ${raw.length} 字符`);
    content = raw;
  } else {
    console.log(`[读取] 编辑器现有 ${content.length} 字符`);
  }

  // ---- 扫描格式 ----
  const { tokens } = parseFormats(content);
  if (tokens.length === 0) {
    console.log('[格式] 未检测到格式标记');
    return;
  }

  const breakdown = countByType(tokens);
  console.log(
    `[格式] 检测到 ${tokens.length} 个标记: ` +
    Object.entries(breakdown).map(([k, v]) => `${k}=${v}`).join(', ')
  );

  // ---- 应用 ----
  const { success, failed } = await applyAllFormatsInPlace(page, tokens);
  console.log(`[格式] ${success}/${tokens.length} 成功`);

  if (failed > 0) {
    console.log('[!] 部分失败，可重新运行');
  }

  // ---- 残留检查 ----
  const finalContent = await readEditorContent(page);
  const remaining = (finalContent.match(/\*\*[^\s]|\*(?!\*)[^\s]|^#{1,3} /gm) || []).length;
  if (remaining > 0) {
    console.log(`[!] 约 ${remaining} 处格式标记残留，可重新运行`);
  } else {
    console.log('[OK] 无格式标记残留');
  }

  console.log('[提示] 检查无误后手动点"发布"');
});

function countByType(tokens: FormatToken[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const t of tokens) {
    counts[t.type] = (counts[t.type] || 0) + 1;
  }
  return counts;
}
