import { Page } from '@playwright/test';
import { selectors } from '../config/selectors';
import { selectToken, removeToken } from './editorActions';
import { validatePerNote, formatPerNoteLog } from './validators';

// ============================================================
// 重试配置
// ============================================================
const RETRY_CONFIG = {
  /** 最大重试次数（含首次尝试，即共 N 次） */
  maxAttempts: 3,
  /** 每次重试前等待毫秒数 */
  retryDelayMs: 800,
};

// ============================================================
// 注释插入（单次，无重试）
// ============================================================

/**
 * 在知乎编辑器中插入一条原生注释（单次尝试）。
 *
 * 流程：
 * 1. 选中 token 文本（知乎 Draft.js 需要文字被选中才触发注释按钮）
 * 2. 点击工具栏"注释"按钮
 * 3. 在弹窗中填入注释内容
 * 4. 点击"插入"确认
 * 5. 从编辑器中删除 token 占位符
 */
export async function insertOneNote(
  page: Page,
  token: string,
  content: string
) {
  // 1. 选中 token —— Draft.js 需要文字被选中才能触发注释
  const found = await selectToken(page, token);
  if (!found) {
    throw new Error(`未找到 token：${token}`);
  }
  await page.waitForTimeout(150);

  // 2. 点击工具栏的"注释"按钮
  const noteBtn = page
    .locator('button')
    .filter({ hasText: selectors.noteButtonText })
    .first();
  await noteBtn.click();
  await page.waitForTimeout(300);

  // 3. 等待注释弹窗出现，找到输入框并填入内容
  const input = page.locator(selectors.noteDialogInput).last();
  await input.waitFor({ state: 'visible', timeout: 5000 });
  await input.click();
  await input.fill(content);

  // 4. 点击"插入"确认
  const confirmBtn = page
    .locator('button')
    .filter({ hasText: selectors.noteDialogConfirm })
    .last();
  await confirmBtn.click();

  // 等待 Draft.js 完成注释插入（增加等待确保渲染完成）
  await page.waitForTimeout(1000);

  // 5. 删除 token 占位符
  await removeToken(page, token);
}

// ============================================================
// 带重试和逐条校验的注释插入
// ============================================================

export type InsertNoteResult = {
  /** 是否成功 */
  success: boolean;
  /** 重试次数（含首次） */
  attempts: number;
  /** 最后一次错误（如果失败） */
  lastError?: string;
  /** 校验信息 */
  validation?: string;
};

/**
 * 带重试的注释插入。
 *
 * 每次插入后立即执行逐条校验：
 *   - 弹窗是否关闭
 *   - token 是否清除
 *   - 角标数量是否增长
 *
 * 校验失败也会触发重试。
 *
 * @param page  Playwright Page
 * @param token 锚点占位符
 * @param content 注释文本
 * @param expectedCount 插入后期望的累计角标数（用于校验）
 */
export async function insertOneNoteWithRetry(
  page: Page,
  token: string,
  content: string,
  expectedCount: number
): Promise<InsertNoteResult> {
  let lastError = '';
  let validationLog = '';

  for (let attempt = 1; attempt <= RETRY_CONFIG.maxAttempts; attempt++) {
    try {
      // 尝试插入
      await insertOneNote(page, token, content);

      // 逐条校验
      const v = await validatePerNote(page, token, expectedCount);
      validationLog = formatPerNoteLog(token, v);

      if (v.passed) {
        return { success: true, attempts: attempt, validation: validationLog };
      }

      // 校验未通过，记录原因
      const failures: string[] = [];
      if (!v.dialogClosed) failures.push('弹窗未关闭');
      if (!v.tokenRemoved) failures.push('token未清除');
      if (v.bodyMarkerCount < expectedCount) {
        failures.push(
          `角标数=${v.bodyMarkerCount}（期望>=${expectedCount}）`
        );
      }
      lastError = failures.join('; ');

      if (attempt < RETRY_CONFIG.maxAttempts) {
        console.log(
          `  [重试 ${attempt}/${RETRY_CONFIG.maxAttempts}] ${lastError}，等待 ${RETRY_CONFIG.retryDelayMs}ms...`
        );
        await page.waitForTimeout(RETRY_CONFIG.retryDelayMs);

        // 重试前尝试关闭可能残留的弹窗
        await tryDismissDialog(page);
        // 重试前尝试清理残留 token
        await tryCleanToken(page, token);
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);

      if (attempt < RETRY_CONFIG.maxAttempts) {
        console.log(
          `  [重试 ${attempt}/${RETRY_CONFIG.maxAttempts}] 异常: ${lastError}，等待 ${RETRY_CONFIG.retryDelayMs}ms...`
        );
        await page.waitForTimeout(RETRY_CONFIG.retryDelayMs);
        await tryDismissDialog(page);
        await tryCleanToken(page, token);
      }
    }
  }

  return {
    success: false,
    attempts: RETRY_CONFIG.maxAttempts,
    lastError,
    validation: validationLog,
  };
}

// ============================================================
// 重试辅助函数
// ============================================================

/**
 * 尝试关闭可能残留的注释弹窗。
 * 按 ESC 或查找取消/关闭按钮。
 */
async function tryDismissDialog(page: Page) {
  try {
    // 先试 ESC
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // 再检查弹窗是否还在
    const input = page.locator(selectors.noteDialogInput);
    if (await input.isVisible().catch(() => false)) {
      // 找取消/关闭按钮
      const cancelBtn = page
        .locator('button')
        .filter({ hasText: /取消|关闭|×/ })
        .first();
      if (await cancelBtn.isVisible().catch(() => false)) {
        await cancelBtn.click();
        await page.waitForTimeout(200);
      }
    }
  } catch {
    // 静默忽略
  }
}

/**
 * 尝试清理残留的 token。
 */
async function tryCleanToken(page: Page, token: string) {
  try {
    await removeToken(page, token);
  } catch {
    // token 可能已经不存在，静默忽略
  }
}
