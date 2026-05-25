import { test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { parseArticle, dryRun } from '../parser/parseArticle';
import { injectTokens } from '../parser/injectTokens';
import {
  readEditorContent,
  fillEditorContent,
} from '../browser/editorActions';
import { insertOneNoteWithRetry, InsertNoteResult } from '../browser/noteActions';
import { finalValidate, formatFinalLog } from '../browser/validators';

// ============================================================
// 配置
// ============================================================
const ARTICLE_PATH = process.env.ZHIHU_ARTICLE_PATH || 'input/article.md';
const EDIT_URL =
  process.env.ZHIHU_EDIT_URL ||
  'https://zhuanlan.zhihu.com/p/2028195409772781801/edit';
const BACKUP_DIR = 'backup';

// ============================================================
// Dry-run
// ============================================================
test('dry-run：解析并报告文章完整性', async () => {
  const raw = fs.readFileSync(ARTICLE_PATH, 'utf-8');
  const report = dryRun(raw);

  console.log('\n======== Dry-Run 报告 ========');
  console.log(`正文字符数：${report.bodyCharCount}`);
  console.log(`notes 数量：${report.noteCount}`);
  console.log(`脚注引用：${report.referencedLabels.join(', ') || '无'}`);
  console.log(`脚注定义：${report.definedLabels.join(', ') || '无'}`);

  if (report.unmatchedRefs.length > 0) {
    console.log(`\n[!] 未匹配引用：${report.unmatchedRefs.join(', ')}`);
  }
  if (report.unusedDefs.length > 0) {
    console.log(`[!] 未被引用定义：${report.unusedDefs.join(', ')}`);
  }

  if (report.ok) {
    console.log('\n[OK] 文章完整性检查通过');
  } else {
    console.log('\n[FAIL] 文章完整性检查未通过，请修复后重试');
  }
  console.log('===============================\n');

  if (!report.ok) {
    throw new Error(
      `文章完整性检查失败：${report.unmatchedRefs.length} 个未匹配引用，${report.unusedDefs.length} 个未使用定义`
    );
  }
});

// ============================================================
// 脚注注入（不处理任何格式）
// ============================================================
test('将 Obsidian 脚注转为知乎原生注释', async ({ page }) => {
  // 1. 解析
  const raw = fs.readFileSync(ARTICLE_PATH, 'utf-8');
  const { body, notes } = parseArticle(raw);
  const { text, tokenMap } = injectTokens(body, notes);

  // 2. 导航
  await page.goto(EDIT_URL);

  // 3. 备份
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const oldContent = await readEditorContent(page);
  if (oldContent.trim().length > 0) {
    const now = new Date();
    const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const backupPath = path.join(BACKUP_DIR, `${stamp}.txt`);
    fs.writeFileSync(backupPath, oldContent, 'utf-8');
    console.log(`[备份] 原草稿已保存到 ${backupPath}`);
  } else {
    console.log('[备份] 编辑器为空，跳过备份');
  }

  // 4. 写入
  await fillEditorContent(page, text);
  console.log(`[写入] 正文已写入（${body.length} 字符，${notes.size} 条脚注）`);

  // 验证 token
  await page.waitForTimeout(500);
  const editorContent = await readEditorContent(page);
  let missing = 0;
  for (const [, token] of tokenMap) {
    if (!editorContent.includes(token)) missing++;
  }
  if (missing > 0) {
    console.log(`[!] ${missing}/${tokenMap.size} 个 token 丢失`);
  } else {
    console.log(`[OK] 全部 ${tokenMap.size} 个 token 已写入`);
  }

  // 5. 逐条插入脚注
  const results: Map<string, InsertNoteResult> = new Map();
  let successCount = 0;
  let markerCount = 0;

  for (const [label, note] of notes.entries()) {
    const token = tokenMap.get(label)!;
    markerCount++;
    await test.step(`脚注 [^${label}] (${markerCount}/${notes.size})`, async () => {
      const result = await insertOneNoteWithRetry(page, token, note, markerCount);
      results.set(label, result);
      if (result.success) {
        successCount++;
        if (result.validation) console.log(`  ${result.validation}`);
      } else {
        console.error(`  [失败] [^${label}]: ${result.lastError}`);
      }
    });
  }

  console.log(`\n[脚注] ${successCount}/${notes.size} 条插入成功`);

  // 6. 终末校验
  await test.step('终末校验', async () => {
    const v = await finalValidate(page, notes.size);
    console.log(formatFinalLog(v));
  });

  console.log('[提示] 如需格式处理，请再运行 npm run format');
  console.log('[提示] 检查无误后手动点"发布"');
});
