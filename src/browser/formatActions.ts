import { Page } from '@playwright/test';
import { selectors } from '../config/selectors';
import type { FormatToken } from '../parser/formatParser';

// ============================================================
// Format token 结构常量
// ============================================================
const TOKEN_PREFIX = '[[[ZH_FMT_';
const TOKEN_SUFFIX = ']]]';

/**
 * 从 format token 字符串中提取 type、id 和 innerText。
 */
function parseFormatToken(token: string): { type: string; id: string; innerText: string } | null {
  // [[[ZH_FMT_B_abcd_text]]]
  const re = /^\[\[\[ZH_FMT_([A-Z0-9]+)_([a-z0-9]+)_(.+?)\]\]\]$/;
  const m = token.match(re);
  if (!m) return null;
  return { type: m[1], id: m[2], innerText: m[3] };
}

/**
 * 计算 format token 中 innerText 的 prefix 长度。
 * 例如 [[[ZH_FMT_B_abcd_TEXT]]] → prefix 是 [[[ZH_FMT_B_abcd_
 * 总 token 格式: [[[ZH_FMT_ + TYPE + _ + ID + _ + innerText + ]]]
 */
function getPrefixLen(token: string): number {
  // 从末尾往前找: suffix 是 ]]]
  // innerText 前面是 [[[ZH_FMT_TYPE_ID_
  // prefix 结束位置 = token.length - innerText.length - 3
  const lastUnderscoreBeforeEnd = token.lastIndexOf('_', token.length - 4);
  return lastUnderscoreBeforeEnd + 1; // 包含最后一个 _
}

/**
 * 应用单条格式到编辑器。
 *
 * 流程：
 *   1. 在 DOM 中找到 format token
 *   2. 将 token 替换为纯 innerText
 *   3. 选中 innerText
 *   4. 点击格式按钮
 *
 * @returns true 如果成功
 */
export async function applyOneFormat(
  page: Page,
  ft: FormatToken
): Promise<boolean> {
  const { type, token, innerText } = ft;
  const ariaLabel = typeToAriaLabel(type);
  if (!ariaLabel) {
    console.log(`  [skip] 不支持的格式类型: ${type}`);
    return false;
  }

  // Step 1+2+3: 在 DOM 中替换 token → 选中 innerText
  const selected = await page.evaluate(
    ({ editorSelector, token, innerText }) => {
      const root = document.querySelector(editorSelector);
      if (!root) return false;

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;

      while ((node = walker.nextNode())) {
        const text = node.nodeValue || '';
        const idx = text.indexOf(token);
        if (idx >= 0) {
          // 替换 token 为 innerText
          node.nodeValue = text.replace(token, innerText);

          // 选中新文本
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + innerText.length);

          const sel = window.getSelection();
          if (!sel) return false;
          sel.removeAllRanges();
          sel.addRange(range);

          // 触发 selectionchange 让 Draft.js 感知选区变化
          document.dispatchEvent(
            new Event('selectionchange', { bubbles: true })
          );
          return true;
        }
      }
      return false;
    },
    { editorSelector: selectors.editorRoot, token, innerText }
  );

  if (!selected) {
    console.log(`  [warn] 未找到 format token: ${token.substring(0, 30)}...`);
    return false;
  }

  await page.waitForTimeout(100);

  // Step 4: 点击格式按钮
  const btnSelector = `button[aria-label="${ariaLabel}"]`;
  const btn = page.locator(btnSelector);
  await btn.click();
  await page.waitForTimeout(200);

  return true;
}

/**
 * 应用标题格式。标题按钮是切换式的：
 *   第一次点击 → H1, 第二次 → H2, 第三次 → 正文
 * 所以需要根据目标层级决定点击次数。
 */
export async function applyHeadingFormat(
  page: Page,
  ft: FormatToken
): Promise<boolean> {
  const { token, innerText } = ft;
  const level = ft.type; // 'H1', 'H2', 'H3'

  // Step 1: 替换 token → 选中
  const selected = await page.evaluate(
    ({ editorSelector, token, innerText }) => {
      const root = document.querySelector(editorSelector);
      if (!root) return false;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const text = node.nodeValue || '';
        const idx = text.indexOf(token);
        if (idx >= 0) {
          node.nodeValue = text.replace(token, innerText);
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + innerText.length);
          const sel = window.getSelection();
          if (!sel) return false;
          sel.removeAllRanges();
          sel.addRange(range);
          document.dispatchEvent(
            new Event('selectionchange', { bubbles: true })
          );
          return true;
        }
      }
      return false;
    },
    { editorSelector: selectors.editorRoot, token, innerText }
  );

  if (!selected) {
    console.log(`  [warn] 未找到 heading token: ${token.substring(0, 30)}...`);
    return false;
  }

  await page.waitForTimeout(100);

  // Step 2: 标题按钮是切换式的，点击次数 = 目标层级
  //   H1 → 点 1 次
  //   H2 → 点 2 次（前提是当前是正文，偶尔需要 3 次）
  //   保守策略：先清除格式，再点对应次数
  const headingBtn = page.locator(selectors.formatButtons.heading);
  const clickCount = level === 'H1' ? 1 : level === 'H2' ? 2 : 3;

  // 先清除格式确保从正文状态开始
  try {
    const clearBtn = page.locator(selectors.formatButtons.clearFormat);
    if (await clearBtn.isVisible().catch(() => false)) {
      await clearBtn.click();
      await page.waitForTimeout(150);
    }
  } catch { /* 忽略 */ }

  for (let i = 0; i < clickCount; i++) {
    await headingBtn.click();
    await page.waitForTimeout(100);
  }

  return true;
}

/**
 * 类型映射：FormatType → aria-label
 */
function typeToAriaLabel(type: string): string | null {
  switch (type) {
    case 'B':   return '加粗';
    case 'I':   return '斜体';
    case 'BI':  return '加粗'; // 先加粗，斜体需要额外处理
    default:    return null;   // 标题由 applyHeadingFormat 处理
  }
}

/**
 * 应用所有格式。
 * 标题单独处理（需要切换点击），粗体/斜体用通用流程。
 * 粗斜体（BI）特殊处理：先加粗，再对同一段文本加斜体。
 */
export async function applyAllFormats(
  page: Page,
  tokens: FormatToken[]
): Promise<{ success: number; failed: number }> {
  let success = 0;
  let failed = 0;

  for (const ft of tokens) {
    try {
      let ok: boolean;
      if (ft.type === 'H1' || ft.type === 'H2' || ft.type === 'H3') {
        ok = await applyHeadingFormat(page, ft);
      } else if (ft.type === 'BI') {
        // 粗斜体：先替换 token → 选中 → 加粗 → 再选中同一段文字 → 斜体
        ok = await applyOneFormat(page, { ...ft, type: 'B' });
        if (ok) {
          await page.waitForTimeout(100);
          ok = await selectAndApplyFormat(page, ft.innerText, 'I');
        }
      } else {
        ok = await applyOneFormat(page, ft);
      }

      if (ok) {
        success++;
      } else {
        failed++;
        console.log(`  [fail] ${ft.type}: "${ft.innerText.substring(0, 30)}"`);
      }
    } catch (err) {
      failed++;
      console.log(`  [err] ${ft.type}: ${err}`);
    }
  }

  return { success, failed };
}

// ============================================================
// 原地模式（In-Place）：编辑器里已有 **text** 原始标记
// 此模式不写正文，只扫描已有标记 → 选中 → 应用格式 → 删除标记
// ============================================================

/**
 * 原地模式：在编辑器已有内容上应用所有格式。
 *
 * 与 applyAllFormats 的区别：
 *   - applyAllFormats 假设编辑器中是 format token（[[[ZH_FMT_...]]]）
 *   - applyAllFormatsInPlace 假设编辑器中是原始 Markdown（**bold**、*italic*、
 *     # heading 等），直接从 DOM 中定位这些原始标记并原地应用格式
 *
 * 使用场景：先跑 npm run notes 插入脚注，再跑 npm run format 原地应用格式。
 */
export async function applyAllFormatsInPlace(
  page: Page,
  tokens: FormatToken[]
): Promise<{ success: number; failed: number }> {
  let success = 0;
  let failed = 0;

  for (const ft of tokens) {
    try {
      let ok: boolean;
      if (ft.type === 'H1' || ft.type === 'H2' || ft.type === 'H3') {
        // 知乎没有 H3，降级为粗体
        const effectiveType = ft.type === 'H3' ? 'B' : ft.type;
        if (effectiveType === 'B') {
          ok = await applyInlineInPlace(page, ft.innerText, '**');
        } else {
          ok = await applyHeadingInPlace(page, ft);
        }
      } else if (ft.type === 'BI') {
        ok = await applyInlineInPlace(page, ft.innerText, '***');
        if (ok) {
          await page.waitForTimeout(100);
          // 加粗后再加斜体（文本已无 *** 标记，需用 selectAndApplyFormat）
          ok = await selectAndApplyFormat(page, ft.innerText, 'I');
        }
      } else if (ft.type === 'B') {
        ok = await applyInlineInPlace(page, ft.innerText, '**');
      } else if (ft.type === 'I') {
        ok = await applyInlineInPlace(page, ft.innerText, '*');
      } else {
        ok = false;
      }

      if (ok) {
        success++;
      } else {
        failed++;
        console.log(`  [fail] ${ft.type}: "${ft.innerText.substring(0, 30)}"`);
      }
    } catch (err) {
      failed++;
      console.log(`  [err] ${ft.type}: ${err}`);
    }
  }

  return { success, failed };
}

/**
 * 原地应用行内格式（粗体、斜体）。
 *
 * 在 DOM 中搜索 marker + innerText + marker（如 **text**），
 * 选中内部文本 → 点击格式按钮 → 删除 marker 字符。
 */
async function applyInlineInPlace(
  page: Page,
  innerText: string,
  marker: string
): Promise<boolean> {
  const pattern = marker + innerText + marker;
  const ariaLabel = markerToAriaLabel(marker);

  // 在 DOM 中找到 pattern，选中 innerText 部分，点击格式按钮，删除 marker
  const ok = await page.evaluate(
    ({ editorSelector, pattern, innerText, marker }) => {
      const root = document.querySelector(editorSelector);
      if (!root) return false;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;

      while ((node = walker.nextNode())) {
        const text = node.nodeValue || '';
        const idx = text.indexOf(pattern);
        if (idx >= 0) {
          // 计算 innerText 在 pattern 中的偏移和长度
          const innerStart = idx + marker.length;
          const innerLen = innerText.length;

          // 选中 innerText
          const sel = window.getSelection();
          if (!sel) return false;
          const range = document.createRange();
          range.setStart(node, innerStart);
          range.setEnd(node, innerStart + innerLen);
          sel.removeAllRanges();
          sel.addRange(range);
          document.dispatchEvent(
            new Event('selectionchange', { bubbles: true })
          );

          // 返回 true 给外部，然后外部点击按钮
          // 注意：此时还不能删 marker，因为 Draft.js 需要先应用格式
          return true;
        }
      }
      return false;
    },
    { editorSelector: selectors.editorRoot, pattern, innerText, marker }
  );

  if (!ok) {
    console.log(`  [warn] 未找到 pattern: "${pattern.substring(0, 40)}"`);
    return false;
  }

  await page.waitForTimeout(80);

  // 点击格式按钮
  await page.locator(`button[aria-label="${ariaLabel}"]`).click();
  await page.waitForTimeout(200);

  // 删除 marker 字符（** 或 *）
  await removeMarkersInPlace(page, marker, innerText);

  return true;
}

/**
 * 原地应用标题格式。
 *
 * 在 DOM 中搜索行首的 # / ## / ### + 标题文本，
 * 选中标题行 → 删除 # 前缀 → 点击标题按钮。
 */
async function applyHeadingInPlace(
  page: Page,
  ft: FormatToken
): Promise<boolean> {
  const { type, innerText } = ft;
  const prefix = type === 'H1' ? '# ' : type === 'H2' ? '## ' : '### ';
  const pattern = prefix + innerText;

  const ok = await page.evaluate(
    ({ editorSelector, pattern, prefix, innerText }) => {
      const root = document.querySelector(editorSelector);
      if (!root) return false;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;

      while ((node = walker.nextNode())) {
        const text = node.nodeValue || '';
        const idx = text.indexOf(pattern);
        if (idx >= 0 && (idx === 0 || text[idx - 1] === '\n')) {
          // 先删除 # 前缀
          node.nodeValue = text.replace(pattern, innerText);

          // 选中标题文本
          const sel = window.getSelection();
          if (!sel) return false;
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + innerText.length);
          sel.removeAllRanges();
          sel.addRange(range);
          document.dispatchEvent(
            new Event('selectionchange', { bubbles: true })
          );
          return true;
        }
      }
      return false;
    },
    { editorSelector: selectors.editorRoot, pattern, prefix, innerText }
  );

  if (!ok) {
    console.log(`  [warn] 未找到标题: "${pattern.substring(0, 40)}"`);
    return false;
  }

  await page.waitForTimeout(80);

  // 标题按钮切换式点击
  const headingBtn = page.locator(selectors.formatButtons.heading);
  const clickCount = type === 'H1' ? 1 : type === 'H2' ? 2 : 3;

  try {
    const clearBtn = page.locator(selectors.formatButtons.clearFormat);
    if (await clearBtn.isVisible().catch(() => false)) {
      await clearBtn.click();
      await page.waitForTimeout(150);
    }
  } catch { /* 忽略 */ }

  for (let i = 0; i < clickCount; i++) {
    await headingBtn.click();
    await page.waitForTimeout(100);
  }

  return true;
}

/**
 * 删除格式标记字符（如 ** 和 *）。
 * 在应用格式后，标记字符可能已被 Draft.js 分离到不同文本节点，
 * 因此使用 TreeWalker 逐个检查并删除。
 */
async function removeMarkersInPlace(
  page: Page,
  marker: string,
  innerText: string
) {
  await page.evaluate(
    ({ editorSelector, marker, innerText }) => {
      const root = document.querySelector(editorSelector);
      if (!root) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;

      while ((node = walker.nextNode())) {
        let text = node.nodeValue || '';

        // 查找紧邻 innerText 的 marker
        const beforeIdx = text.indexOf(marker + innerText);
        const afterIdx = text.indexOf(innerText + marker);

        if (beforeIdx >= 0) {
          // 删除 innerText 前面的 marker
          text = text.slice(0, beforeIdx) + text.slice(beforeIdx + marker.length);
          node.nodeValue = text;
          // 继续在同一节点查找
          if (text.includes(marker + innerText)) continue;
        }

        if (afterIdx >= 0) {
          // 删除 innerText 后面的 marker
          const startIdx = afterIdx + innerText.length;
          text = node.nodeValue || '';
          node.nodeValue = text.slice(0, startIdx) + text.slice(startIdx + marker.length);
        }
      }
    },
    { editorSelector: selectors.editorRoot, marker, innerText }
  );
}

/**
 * marker → aria-label 映射（反向）
 */
function markerToAriaLabel(marker: string): string {
  if (marker === '**' || marker === '***') return '加粗';
  if (marker === '*') return '斜体';
  return '加粗';
}

/**
 * 选中指定文本并应用格式（不涉及 token 替换）。
 * 用于已经去除了格式标记的纯文本。
 */
async function selectAndApplyFormat(
  page: Page,
  text: string,
  type: string
): Promise<boolean> {
  const ariaLabel = typeToAriaLabel(type);
  if (!ariaLabel) return false;

  const selected = await page.evaluate(
    ({ editorSelector, text }) => {
      const root = document.querySelector(editorSelector);
      if (!root) return false;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const v = node.nodeValue || '';
        const idx = v.indexOf(text);
        if (idx >= 0) {
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + text.length);
          const sel = window.getSelection();
          if (!sel) return false;
          sel.removeAllRanges();
          sel.addRange(range);
          document.dispatchEvent(new Event('selectionchange', { bubbles: true }));
          return true;
        }
      }
      return false;
    },
    { editorSelector: selectors.editorRoot, text }
  );

  if (!selected) return false;

  await page.waitForTimeout(100);
  await page.locator(`button[aria-label="${ariaLabel}"]`).click();
  await page.waitForTimeout(200);

  return true;
}
