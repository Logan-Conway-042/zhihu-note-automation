/**
 * 知乎编辑器 DOM 选择器集中配置。
 * 如果知乎改版导致选择器失效，只需修改此文件。
 */
export const selectors = {
  // Draft.js 编辑器容器
  editorRoot: '.public-DraftEditor-content',

  // 工具栏按钮（aria-label 精确匹配）
  formatButtons: {
    bold: 'button[aria-label="加粗"]',
    italic: 'button[aria-label="斜体"]',
    heading: 'button[aria-label="标题"]',       // 点击可在 H1/H2/正文间循环
    quote: 'button[aria-label="引用"]',
    list: 'button[aria-label="列表"]',
    code: 'button[aria-label="代码块"]',
    divider: 'button[aria-label="分割线"]',
    clearFormat: 'button[aria-label="清除格式"]',
  },

  // 工具栏"注释"按钮的匹配文本（同时匹配按钮和弹窗内的元素）
  noteButtonText: '注释',

  // 注释弹窗中的输入框
  // 实测结构：<input type="text" placeholder="输入注释文本" class="Input">
  noteDialogInput: 'input[placeholder="输入注释文本"]',

  // 确认按钮的正则匹配（"插入" 或 "确定"）
  noteDialogConfirm: /插入|确定/,
};
