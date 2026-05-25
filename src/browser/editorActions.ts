import { Page } from '@playwright/test';
import { selectors } from '../config/selectors';

/**
 * 将文章正文写入知乎 Draft.js 编辑器。
 *
 * 使用 Playwright 的 keyboard API 模拟真实键盘输入，
 * 确保 Draft.js 能正确拦截 beforeinput/input 事件并更新内部状态。
 * execCommand('insertText') 在 Draft.js 中不可靠，会随机丢失内容。
 */
export async function fillEditorContent(page: Page, text: string) {
  // 点击编辑器获取焦点
  const root = page.locator(selectors.editorRoot).first();
  await root.click();

  // 全选并删除现有内容
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');

  // 使用 keyboard.insertText 一次性写入（比 type 快，且能触发 Draft.js 事件）
  await page.keyboard.insertText(text);

  // 等待 Draft.js 处理完输入
  await page.waitForTimeout(800);
}

/**
 * 读取当前编辑器内容（用于备份）。
 * 在覆盖草稿前调用，由调用方负责写入文件。
 */
export async function readEditorContent(page: Page): Promise<string> {
  const content = await page.evaluate(
    ({ editorSelector }) => {
      const root = document.querySelector(editorSelector);
      return root?.textContent || '';
    },
    { editorSelector: selectors.editorRoot }
  );
  return content;
}

/**
 * 在 Draft.js 编辑器中选中一个 token。
 * 通过原生 Selection API 选中 token，并触发 selectionchange 事件
 * 让 Draft.js 感知选区变化。
 */
export async function selectToken(page: Page, token: string): Promise<boolean> {
  const ok = await page.evaluate(
    ({ editorSelector, token }) => {
      const root = document.querySelector(editorSelector);
      if (!root) return false;

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;

      while ((node = walker.nextNode())) {
        const text = node.nodeValue || '';
        const idx = text.indexOf(token);
        if (idx >= 0) {
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + token.length);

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
    { editorSelector: selectors.editorRoot, token }
  );

  return ok;
}

/**
 * 删除 Draft.js 编辑器中的一个 token。
 * 先选中 token，再用 execCommand('delete') 删除，
 * 确保 Draft.js 能正确更新内部状态。
 */
export async function removeToken(page: Page, token: string) {
  const ok = await page.evaluate(
    ({ editorSelector, token }) => {
      const root = document.querySelector(editorSelector) as HTMLElement;
      if (!root) return false;

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;

      while ((node = walker.nextNode())) {
        const text = node.nodeValue || '';
        const idx = text.indexOf(token);
        if (idx >= 0) {
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + token.length);

          const sel = window.getSelection();
          if (!sel) return false;
          sel.removeAllRanges();
          sel.addRange(range);

          document.execCommand('delete', false);
          return true;
        }
      }
      return false;
    },
    { editorSelector: selectors.editorRoot, token }
  );

  if (!ok) {
    // token 可能已被 Draft.js 在插入注释时消费，属正常情况，不抛异常
    console.log(`  [info] token 残留检查：${token} 已在编辑器中消失（可能已被 Draft.js 消费）`);
    return;
  }
}

/**
 * Post-check：注入完成后验证编辑器的完整性。
 */
export async function postCheck(page: Page): Promise<{
  hasResidualToken: boolean;
  bodyEmpty: boolean;
  residualText: string;
}> {
  const result = await page.evaluate(
    ({ editorSelector }) => {
      const root = document.querySelector(editorSelector);
      const text = root?.textContent || '';
      const hasResidual = /\[\[\[ZH_NOTE_/.test(text);
      return {
        hasResidualToken: hasResidual,
        bodyEmpty: text.trim().length === 0,
        residualText: hasResidual
          ? text.slice(Math.max(0, text.indexOf('[[[ZH_NOTE_') - 20), text.indexOf('[[[ZH_NOTE_') + 30)
          : '',
      };
    },
    { editorSelector: selectors.editorRoot }
  );

  return result;
}
