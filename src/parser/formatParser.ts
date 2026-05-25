/**
 * Markdown 格式解析器：识别粗体、斜体、标题等格式标记，
 * 替换为可定位的 format token。
 *
 * Token 格式：[[[ZH_FMT_<TYPE>_<ID>_<TEXT>]]]
 *
 *   TYPE: B=粗体, I=斜体, BI=粗斜体, H1/H2/H3=标题
 *   ID:   4 位随机标识符
 *   TEXT: 格式化目标文本内容
 *
 * 处理顺序：三连星 → 双星 → 单星 → 标题行
 * 确保贪婪匹配下不错误拆分。
 */

type FormatType = 'B' | 'I' | 'BI' | 'H1' | 'H2' | 'H3';

export type FormatToken = {
  type: FormatType;
  token: string;
  /** 格式化目标文本 */
  innerText: string;
};

export type FormatParseResult = {
  /** 注入 format token 后的正文 */
  text: string;
  /** 所有 format token 列表（按正文中出现顺序） */
  tokens: FormatToken[];
};

function randId(): string {
  return Math.random().toString(36).slice(2, 6);
}

function makeToken(type: FormatType, text: string): string {
  return `[[[ZH_FMT_${type}_${randId()}_${text}]]]`;
}

/**
 * 解析 Markdown 正文中的格式标记，注入 format token。
 *
 * 处理优先级：
 *   1. 标题行（行级，^#{1,3} ）
 *   2. ***粗斜体***（三连星，必须比双星先处理）
 *   3. **粗体**（双星）
 *   4. *斜体*（单星）
 *
 * 注意：不处理脚注 [^n]（由 injectTokens 单独处理）。
 */
export function parseFormats(body: string): FormatParseResult {
  let text = body;
  const tokens: FormatToken[] = [];

  // ---- 1. 标题行 ----
  // 知乎编辑器只支持 H1 和 H2（标题按钮在 H1→H2→正文 间循环），
  // H3 降级为粗体（**text**）。
  text = text.replace(/^#{1,3} (.+)$/gm, (match, titleText: string) => {
    const level = match.match(/^(#{1,3})/)![1].length;
    if (level === 3) {
      // H3 → 降级为粗体
      const token = makeToken('B', titleText.trim());
      tokens.push({ type: 'B', token, innerText: titleText.trim() });
      return token;
    }
    const type = `H${level}` as FormatType;
    const token = makeToken(type, titleText.trim());
    tokens.push({ type, token, innerText: titleText.trim() });
    return token;
  });

  // ---- 2. ***粗斜体*** ----
  text = text.replace(/\*\*\*(.+?)\*\*\*/g, (_m, inner: string) => {
    const token = makeToken('BI', inner);
    tokens.push({ type: 'BI', token, innerText: inner });
    return token;
  });

  // ---- 3. **粗体** ----
  text = text.replace(/\*\*(.+?)\*\*/g, (_m, inner: string) => {
    const token = makeToken('B', inner);
    tokens.push({ type: 'B', token, innerText: inner });
    return token;
  });

  // ---- 4. *斜体* ----
  text = text.replace(/\*(.+?)\*/g, (_m, inner: string) => {
    const token = makeToken('I', inner);
    tokens.push({ type: 'I', token, innerText: inner });
    return token;
  });

  return { text, tokens };
}
