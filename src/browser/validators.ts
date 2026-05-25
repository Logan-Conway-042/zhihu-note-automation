import { Page } from '@playwright/test';
import { selectors } from '../config/selectors';

// ============================================================
// 逐条校验：每次插入注释后验证结果
// ============================================================

/**
 * 检查注释弹窗是否已关闭。
 * 弹窗关闭后，输入框应该不可见。
 */
export async function checkNoteDialogClosed(page: Page): Promise<boolean> {
  try {
    const input = page.locator(selectors.noteDialogInput);
    // 检查弹窗是否隐藏：用 waitFor 的反向逻辑
    await input.waitFor({ state: 'hidden', timeout: 3000 });
    return true;
  } catch {
    // 如果 3 秒后仍然可见，说明弹窗没关
    return false;
  }
}

/**
 * 验证指定 token 是否已从编辑器中清除。
 * 使用 TreeWalker 遍历文本节点检查残留。
 */
export async function validateTokenRemoved(
  page: Page,
  token: string
): Promise<boolean> {
  const found = await page.evaluate(
    ({ editorSelector, token }) => {
      const root = document.querySelector(editorSelector);
      if (!root) return false;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        if ((node.nodeValue || '').includes(token)) {
          return true; // token 仍在，清除失败
        }
      }
      return false; // 未找到 token，清除成功
    },
    { editorSelector: selectors.editorRoot, token }
  );
  return !found;
}

/**
 * 统计编辑器正文中的脚注角标数量。
 *
 * Draft.js 插入注释后，会在正文中生成 <sup> 元素作为角标。
 * 此函数统计 .public-DraftEditor-content 下所有 sup 元素，
 * 作为"已插入的脚注数量"的近似值。
 *
 * 注意：此方法为启发式统计，如果正文本身包含 sup 标签则可能高估。
 */
export async function countBodyFootnoteMarkers(page: Page): Promise<number> {
  const count = await page.evaluate(
    ({ editorSelector }) => {
      const root = document.querySelector(editorSelector);
      if (!root) return 0;
      const sups = root.querySelectorAll('sup');
      return sups.length;
    },
    { editorSelector: selectors.editorRoot }
  );
  return count;
}

/**
 * 统计文末注释列表中的条目数。
 *
 * 知乎在插入注释后会在文末生成一个注释列表容器。
 * 选择器为推测值，需根据实测调整。
 * 如果无法定位容器，返回 -1 表示"无法统计"。
 */
export async function countBottomFootnoteList(page: Page): Promise<number> {
  // 文末注释列表可能的选择器（按优先级尝试）
  const candidateSelectors = [
    '.public-DraftStyleDefault-ol', // Draft.js 有序列表
    '[data-block="true"] ol',       // 带 data-block 的有序列表
    '.public-DraftEditor-content ol', // 编辑器内的 ol
  ];

  for (const sel of candidateSelectors) {
    try {
      const list = page.locator(sel).last(); // 最后一个 ol 大概率是注释列表
      const count = await list.locator('li').count();
      if (count > 0) return count;
    } catch {
      continue;
    }
  }

  return -1; // 无法统计
}

/**
 * 逐条插入后的综合校验结果。
 */
export type PerNoteValidation = {
  /** 弹窗是否已关闭 */
  dialogClosed: boolean;
  /** token 是否已清除 */
  tokenRemoved: boolean;
  /** 编辑器正文中的角标数量（当前累计值） */
  bodyMarkerCount: number;
  /** 文末注释列表条数（-1 表示无法统计） */
  bottomNoteCount: number;
  /** 综合：是否通过 */
  passed: boolean;
};

/**
 * 逐条插入后执行综合校验。
 *
 * @param page Playwright Page
 * @param token 本条注释的占位 token
 * @param expectedCount 期望累计注释数（用于对比 bodyMarkerCount）
 */
export async function validatePerNote(
  page: Page,
  token: string,
  expectedCount: number
): Promise<PerNoteValidation> {
  const dialogClosed = await checkNoteDialogClosed(page);
  const tokenRemoved = await validateTokenRemoved(page, token);
  const bodyMarkerCount = await countBodyFootnoteMarkers(page);
  const bottomNoteCount = await countBottomFootnoteList(page);

  const passed = dialogClosed && tokenRemoved && bodyMarkerCount >= expectedCount;

  return {
    dialogClosed,
    tokenRemoved,
    bodyMarkerCount,
    bottomNoteCount,
    passed,
  };
}

/**
 * 格式化逐条校验日志。
 */
export function formatPerNoteLog(
  label: string,
  v: PerNoteValidation
): string {
  const status = v.passed ? 'OK' : 'FAIL';
  const parts = [
    `[${status}] [^${label}]`,
    `弹窗关闭=${v.dialogClosed}`,
    `token清除=${v.tokenRemoved}`,
    `角标数=${v.bodyMarkerCount}`,
  ];
  if (v.bottomNoteCount >= 0) {
    parts.push(`文末注释=${v.bottomNoteCount}`);
  }
  return parts.join(' ');
}

// ============================================================
// 全量结束后总校验
// ============================================================

export type FinalValidation = {
  /** 残留 token 文本 */
  residualText: string;
  /** 是否还有 token 残留 */
  hasResidualToken: boolean;
  /** 正文是否为空 */
  bodyEmpty: boolean;
  /** 脚注角标总数 */
  bodyMarkerCount: number;
  /** 文末注释条数 */
  bottomNoteCount: number;
  /** 期望注释数 */
  expectedCount: number;
  /** 综合是否通过 */
  allPassed: boolean;
};

/**
 * 全量注入结束后的终末校验。
 */
export async function finalValidate(
  page: Page,
  expectedCount: number
): Promise<FinalValidation> {
  const bodyMarkerCount = await countBodyFootnoteMarkers(page);
  const bottomNoteCount = await countBottomFootnoteList(page);

  const residual = await page.evaluate(
    ({ editorSelector }) => {
      const root = document.querySelector(editorSelector);
      const text = root?.textContent || '';
      const has = /\[\[\[ZH_NOTE_/.test(text);
      return {
        hasResidualToken: has,
        bodyEmpty: text.trim().length === 0,
        residualText: has
          ? text.slice(
              Math.max(0, text.indexOf('[[[ZH_NOTE_') - 20),
              text.indexOf('[[[ZH_NOTE_') + 30
            )
          : '',
      };
    },
    { editorSelector: selectors.editorRoot }
  );

  const allPassed =
    !residual.hasResidualToken &&
    !residual.bodyEmpty &&
    bodyMarkerCount >= expectedCount;

  return {
    residualText: residual.residualText,
    hasResidualToken: residual.hasResidualToken,
    bodyEmpty: residual.bodyEmpty,
    bodyMarkerCount,
    bottomNoteCount,
    expectedCount,
    allPassed,
  };
}

/**
 * 格式化终末校验日志。
 */
export function formatFinalLog(v: FinalValidation): string {
  const status = v.allPassed ? 'OK' : 'FAIL';
  return [
    `\n======== Post-Check [${status}] ========`,
    `Token 残留：${v.hasResidualToken ? '是 [!]' : '否'}`,
    `正文为空：${v.bodyEmpty ? '是 [!]' : '否'}`,
    `角标总数：${v.bodyMarkerCount}（期望 >= ${v.expectedCount}）${v.bodyMarkerCount >= v.expectedCount ? ' [OK]' : ' [!]'}`,
    `文末注释：${v.bottomNoteCount >= 0 ? v.bottomNoteCount + ' 条' : '无法统计'}`,
    v.hasResidualToken ? `残留上下文：...${v.residualText}...` : '',
    '====================================\n',
  ]
    .filter(Boolean)
    .join('\n');
}
