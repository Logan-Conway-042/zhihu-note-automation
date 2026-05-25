/**
 * 解析 Obsidian 风格脚注文章。
 *
 * 输入格式：
 *
 *   正文[^1]继续正文。[^2]
 *
 *   [^1]: 第一条注释
 *   [^2]: 第二条注释
 *
 * 脚注定义在文件末尾，无章节标题。
 * 每条定义以 [^label]: 开头，可跨多行直到下一条定义或文件结束。
 */

export type ParsedArticle = {
  body: string;
  notes: Map<string, string>;
};

export type DryRunReport = {
  bodyCharCount: number;
  noteCount: number;
  referencedLabels: string[];
  definedLabels: string[];
  unmatchedRefs: string[];
  unusedDefs: string[];
  ok: boolean;
};

/**
 * 解析原始文章，返回正文和脚注映射。
 */
export function parseArticle(raw: string): ParsedArticle {
  const defStart = raw.search(/^\[\^.+?\]: /m);

  if (defStart === -1) {
    throw new Error('未找到脚注定义（期望 [^label]: 格式）');
  }

  const body = raw.slice(0, defStart).trim();
  const notesBlock = raw.slice(defStart).trim();
  const notes = parseFootnotes(notesBlock);

  if (notes.size === 0) {
    throw new Error('未解析到任何脚注');
  }

  return { body, notes };
}

/**
 * 从脚注定义块中解析出 label → content 映射。
 * 每次调用创建新的正则，避免模块级 /g 标志的 lastIndex 状态污染。
 */
function parseFootnotes(block: string): Map<string, string> {
  const notes = new Map<string, string>();

  // 用 split 替代全局 exec 循环，彻底避免 lastIndex 问题
  const defStartRe = /^\[\^(.+?)\]:[ \t]*/gm;
  const segments: { label: string; start: number; end: number }[] = [];
  let m: RegExpExecArray | null;

  // 第一遍：找到所有定义的起止位置
  while ((m = defStartRe.exec(block)) !== null) {
    const label = m[1].trim();
    segments.push({ label, start: m.index + m[0].length, end: -1 });
  }

  // 第二遍：提取内容（每条定义从上一条结束到本条开始）
  for (let i = 0; i < segments.length; i++) {
    const end =
      i + 1 < segments.length
        ? block.lastIndexOf('\n', segments[i + 1].start - defStartRe.lastIndex + segments[i].start) // 粗糙边界，精确处理
        : block.length;

    // 更精确：找到下一条定义的 [^ 起始行之前
    let actualEnd: number;
    if (i + 1 < segments.length) {
      // 下一条起始行 = 从 segments[i+1].start 往回找 \n 或开头
      const nextStartLine =
        block.lastIndexOf('\n', segments[i + 1].start - 1);
      actualEnd = nextStartLine >= 0 ? nextStartLine : 0;
    } else {
      actualEnd = block.length;
    }

    const content = block.slice(segments[i].start, actualEnd).trim();
    notes.set(segments[i].label, content);
  }

  return notes;
}

/**
 * Dry-run：只解析不注入，返回完整性报告。
 */
export function dryRun(raw: string): DryRunReport {
  const defStart = raw.search(/^\[\^.+?\]: /m);

  if (defStart === -1) {
    return {
      bodyCharCount: raw.trim().length,
      noteCount: 0,
      referencedLabels: [],
      definedLabels: [],
      unmatchedRefs: [],
      unusedDefs: [],
      ok: false,
    };
  }

  const body = raw.slice(0, defStart).trim();
  const notesBlock = raw.slice(defStart).trim();
  const notes = parseFootnotes(notesBlock);

  // 提取正文中引用的 [^label]
  const refRe = /\[\^([^\]]+)\]/g;
  const referencedLabels: string[] = [];
  let rm: RegExpExecArray | null;
  while ((rm = refRe.exec(body)) !== null) {
    referencedLabels.push(rm[1]);
  }

  const definedLabels = [...notes.keys()];
  const unmatchedRefs = referencedLabels.filter((l) => !notes.has(l));
  const unusedDefs = definedLabels.filter((l) => !referencedLabels.includes(l));

  return {
    bodyCharCount: body.length,
    noteCount: notes.size,
    referencedLabels: [...new Set(referencedLabels)],
    definedLabels,
    unmatchedRefs,
    unusedDefs,
    ok: unmatchedRefs.length === 0 && unusedDefs.length === 0 && notes.size > 0,
  };
}
