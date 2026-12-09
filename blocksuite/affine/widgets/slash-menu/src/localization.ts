const chinese: Record<string, readonly [string, string]> = {
  Basic: ['基础', '基本'],
  List: ['列表', '清單'],
  Align: ['对齐', '對齊'],
  Style: ['样式', '樣式'],
  Page: ['页面', '頁面'],
  'Content & Media': ['内容与媒体', '內容與媒體'],
  'Edgeless Element': ['白板元素', '白板元素'],
  Date: ['日期', '日期'],
  Database: ['数据库', '資料庫'],
  Actions: ['操作', '操作'],
  Text: ['文本', '文字'],
  'Start typing with plain text.': ['输入纯文本。', '輸入純文字。'],
  'Other Headings': ['其他标题', '其他標題'],
  'Code Block': ['代码块', '程式碼區塊'],
  'Code snippet with formatting.': [
    '插入带格式的代码片段。',
    '插入帶格式的程式碼片段。',
  ],
  Quote: ['引用', '引用'],
  'Add a blockquote for emphasis.': [
    '插入引用块以突出内容。',
    '插入引用區塊以凸顯內容。',
  ],
  Divider: ['分隔线', '分隔線'],
  'Visually separate content.': ['用横线分隔内容。', '用橫線分隔內容。'],
  'Bulleted List': ['无序列表', '項目符號清單'],
  'Create a bulleted list.': [
    '创建带项目符号的列表。',
    '建立帶項目符號的清單。',
  ],
  'Numbered List': ['有序列表', '編號清單'],
  'Create a numbered list.': ['创建带编号的列表。', '建立帶編號的清單。'],
  'To-do List': ['待办列表', '待辦清單'],
  'Add tasks to a to-do list.': [
    '添加可勾选的待办事项。',
    '新增可勾選的待辦事項。',
  ],
  Todo: ['待办', '待辦'],
  Callout: ['提示框', '提示框'],
  'Let your words stand out.': ['突出显示重要文字。', '醒目顯示重要文字。'],
  'Inline equation': ['行内公式', '行內公式'],
  'Create a inline equation.': ['插入行内公式。', '插入行內公式。'],
  Equation: ['公式', '公式'],
  'Create a equation block.': ['插入公式块。', '插入公式區塊。'],
  'Formula block with LaTeX rendering.': [
    '插入 LaTeX 公式块。',
    '插入 LaTeX 公式區塊。',
  ],
  'Align left': ['左对齐', '靠左對齊'],
  'Align center': ['居中', '置中'],
  'Align right': ['右对齐', '靠右對齊'],
  'First-line indent': ['首行缩进', '首行縮排'],
  'Toggle a two-character indent for this paragraph.': [
    '切换当前段落的首行缩进（两个字宽）。',
    '切換目前段落的首行縮排（兩個字寬）。',
  ],
  Justify: ['两端对齐', '左右對齊'],
  Left: ['左对齐', '靠左對齊'],
  Center: ['居中', '置中'],
  Right: ['右对齐', '靠右對齊'],
  Bold: ['加粗', '粗體'],
  'Bold Text': ['加粗文本', '粗體文字'],
  Italic: ['斜体', '斜體'],
  Underline: ['下划线', '底線'],
  Strikethrough: ['删除线', '刪除線'],
  Strike: ['删除线', '刪除線'],
  'Inline Code': ['行内代码', '行內程式碼'],
  'New Doc': ['新建文档', '新增文件'],
  'Start a new document.': ['创建一篇新文档。', '建立新文件。'],
  'Linked Doc': ['链接文档', '連結文件'],
  'Link to another document.': ['链接到另一篇文档。', '連結至另一份文件。'],
  Table: ['表格', '表格'],
  'Create a simple table.': ['插入简单表格。', '插入簡單表格。'],
  Image: ['图片', '圖片'],
  'Insert an image.': ['插入图片。', '插入圖片。'],
  Link: ['链接', '連結'],
  'Add a bookmark for reference.': ['插入书签以供参考。', '插入書籤以供參考。'],
  Attachment: ['附件', '附件'],
  'Attach a file to document.': ['为文档添加附件。', '為文件新增附件。'],
  'Upload a PDF to document.': ['上传 PDF 到文档。', '上傳 PDF 至文件。'],
  Embed: ['嵌入内容', '嵌入內容'],
  'For Google Drive, and more.': [
    '嵌入 Google Drive 等内容。',
    '嵌入 Google Drive 等內容。',
  ],
  'Embed a YouTube video.': ['嵌入 YouTube 视频。', '嵌入 YouTube 影片。'],
  'Link to a GitHub repository.': [
    '链接到 GitHub 仓库。',
    '連結至 GitHub 儲存庫。',
  ],
  'Embed a Figma document.': ['嵌入 Figma 文档。', '嵌入 Figma 文件。'],
  'Embed a Loom video.': ['嵌入 Loom 视频。', '嵌入 Loom 影片。'],
  Frame: ['画框', '畫框'],
  'Insert a blank frame': ['插入空白画框', '插入空白畫框'],
  'Mind Map': ['思维导图', '心智圖'],
  'Insert a mind map': ['插入思维导图', '插入心智圖'],
  Group: ['组合', '群組'],
  Edgeless: ['白板', '白板'],
  Today: ['今天', '今天'],
  Tomorrow: ['明天', '明天'],
  Yesterday: ['昨天', '昨天'],
  Now: ['现在', '現在'],
  'Table View': ['表格视图', '表格檢視'],
  'Display items in a table format.': [
    '以表格形式显示条目。',
    '以表格顯示項目。',
  ],
  'Calendar View': ['日历视图', '行事曆檢視'],
  'Display items by date in a calendar.': [
    '在日历中按日期显示条目。',
    '在行事曆中按日期顯示項目。',
  ],
  'Kanban View': ['看板视图', '看板檢視'],
  'Visualize data in a dashboard.': [
    '在看板上展示条目。',
    '在看板上顯示項目。',
  ],
  'Move Up': ['上移', '上移'],
  'Shift this line up.': ['向上移动当前行。', '向上移動目前這一行。'],
  'Move Down': ['下移', '下移'],
  'Shift this line down.': ['向下移动当前行。', '向下移動目前這一行。'],
  Copy: ['复制', '複製'],
  'Copy / Duplicate': ['复制 / 创建副本', '複製／建立副本'],
  'Copy this line to clipboard.': [
    '复制当前行到剪贴板。',
    '複製目前這一行至剪貼簿。',
  ],
  'Copied to clipboard': ['已复制到剪贴板', '已複製至剪貼簿'],
  Duplicate: ['创建副本', '建立副本'],
  'Create a duplicate of this line.': [
    '创建当前行的副本。',
    '建立目前這一行的副本。',
  ],
  Delete: ['删除', '刪除'],
  'Remove this line permanently.': ['永久删除当前行。', '永久刪除目前這一行。'],
  'Heading 1': ['1 级标题', '1 級標題'],
  'Headings in the largest font.': ['插入 1 级标题。', '插入 1 級標題。'],
  'Heading 2': ['2 级标题', '2 級標題'],
  'Headings in the 2nd font size.': ['插入 2 级标题。', '插入 2 級標題。'],
  'Heading 3': ['3 级标题', '3 級標題'],
  'Headings in the 3rd font size.': ['插入 3 级标题。', '插入 3 級標題。'],
  'Heading 4': ['4 级标题', '4 級標題'],
  'Headings in the 4th font size.': ['插入 4 级标题。', '插入 4 級標題。'],
  'Heading 5': ['5 级标题', '5 級標題'],
  'Headings in the 5th font size.': ['插入 5 级标题。', '插入 5 級標題。'],
  'Heading 6': ['6 级标题', '6 級標題'],
  'Headings in the 6th font size.': ['插入 6 级标题。', '插入 6 級標題。'],
};

export function slashMenuText(
  text: string,
  language = globalThis.document?.documentElement.lang ?? ''
): string {
  if (!/^zh(?:-|$)/i.test(language)) return text;
  const traditional = /(?:^|-)Hant(?:-|$)|^zh-(?:TW|HK|MO)(?:-|$)/i.test(
    language
  );
  const label = Object.hasOwn(chinese, text) ? chinese[text] : undefined;
  if (label) return label[traditional ? 1 : 0];
  const headingCaption = /^Heading #([1-6])$/.exec(text);
  if (headingCaption)
    return slashMenuText('Heading ' + headingCaption[1], language);
  const dynamicName = /^(Frame|Group): (.*)$/s.exec(text);
  if (dynamicName)
    return slashMenuText(dynamicName[1], language) + '：' + dynamicName[2];
  return text;
}
