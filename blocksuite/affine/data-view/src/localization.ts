import type { Property } from './core/view-manager/property.js';

const labels: Record<string, readonly [string, string]> = {
  'Table View': ['表格视图', '表格檢視'],
  'Calendar View': ['日历视图', '行事曆檢視'],
  'Kanban View': ['看板视图', '看板檢視'],
  'Create Table View': ['新建表格视图', '新增表格檢視'],
  'Create Calendar View': ['新建日历视图', '新增行事曆檢視'],
  'Create Kanban View': ['新建看板视图', '新增看板檢視'],
  Untitled: ['无标题', '無標題'],
  Title: ['标题', '標題'],
  Text: ['文本', '文字'],
  image: ['图片', '圖片'],
  'End Date': ['结束日期', '結束日期'],
  'Hide workspace calendar': ['隐藏工作区日历', '隱藏工作區行事曆'],
  'Show workspace calendar': ['显示工作区日历', '顯示工作區行事曆'],
  'Create end date property': ['新建结束日期属性', '新增結束日期屬性'],
  Create: ['创建', '建立'],
  'Number With Commas': ['数字（千位分隔）', '數字（千位分隔）'],
  Percent: ['百分比', '百分比'],
  'Japanese Yen': ['日元', '日圓'],
  'Chinese Yuan': ['人民币', '人民幣'],
  'Indian Rupee': ['印度卢比', '印度盧比'],
  'US Dollar': ['美元', '美元'],
  Euro: ['欧元', '歐元'],
  'British Pound': ['英镑', '英鎊'],
  'Task 4': ['任务 4', '任務 4'],
  'Task 5': ['任务 5', '任務 5'],
  Status: ['状态', '狀態'],
  'Untitled Table': ['无标题表格', '無標題表格'],
  'Untitled Kanban': ['无标题看板', '無標題看板'],
  'Task 1': ['任务 1', '任務 1'],
  'Task 2': ['任务 2', '任務 2'],
  'Task 3': ['任务 3', '任務 3'],
  Todo: ['待办', '待辦'],
  'In Progress': ['进行中', '進行中'],
  Done: ['已完成', '已完成'],
  'Display items in a table format.': [
    '以表格形式显示条目。',
    '以表格顯示項目。',
  ],
  'Visualize data in a dashboard.': [
    '在看板上展示条目。',
    '在看板上顯示項目。',
  ],
  'New Record': ['新建记录', '新增記錄'],
  New: ['新建', '新增'],
  Count: ['计数', '計數'],
  Calculate: ['计算', '計算'],
  Sum: ['合计', '合計'],
  Average: ['平均值', '平均值'],
  Median: ['中位数', '中位數'],
  Min: ['最小值', '最小值'],
  Max: ['最大值', '最大值'],
  Range: ['极差', '全距'],
  'Count All': ['总数', '總數'],
  'Count Values': ['值的数量', '值的數量'],
  'Count Unique Values': ['不同值的数量', '不同值的數量'],
  'Count Empty': ['空值数量', '空值數量'],
  'Count Not Empty': ['非空值数量', '非空值數量'],
  'Percent Empty': ['空值占比', '空值比例'],
  'Percent Not Empty': ['非空值占比', '非空值比例'],
  'Count Checked': ['已勾选数量', '已勾選數量'],
  'Count Unchecked': ['未勾选数量', '未勾選數量'],
  'Percent Checked': ['已勾选占比', '已勾選比例'],
  'Percent Unchecked': ['未勾选占比', '未勾選比例'],
  Checked: ['已勾选', '已勾選'],
  Unchecked: ['未勾选', '未勾選'],
  All: ['全部', '全部'],
  Values: ['值', '值'],
  'Unique Values': ['不同值', '不同值'],
  'Not Empty': ['非空', '非空'],
  'New Card': ['新建卡片', '新增卡片'],
  'New row': ['新建记录', '新增記錄'],
  '+ New row': ['新建记录', '新增記錄'],
  Filter: ['筛选', '篩選'],
  Filters: ['筛选条件', '篩選條件'],
  Sort: ['排序', '排序'],
  Group: ['分组', '群組'],
  'Group by': ['分组依据', '分組依據'],
  'Group By': ['分组依据', '分組依據'],
  Ungroup: ['取消分组', '取消分組'],
  Ungroups: ['未分组', '未分組'],
  'Remove Grouping': ['取消分组', '取消分組'],
  'Remove grouping': ['取消分组', '取消分組'],
  'Hide empty groups': ['隐藏空分组', '隱藏空分組'],
  'Oldest first': ['最早优先', '最早優先'],
  'Newest first': ['最新优先', '最新優先'],
  Day: ['日', '日'],
  Relative: ['相对日期', '相對日期'],
  Week: ['周', '週'],
  Month: ['月', '月'],
  Year: ['年', '年'],
  Monday: ['星期一', '星期一'],
  Sunday: ['星期日', '星期日'],
  'Date by': ['按日期分组', '依日期分組'],
  'Start week on': ['每周起始日', '每週起始日'],
  'New Group': ['新建分组', '新增分組'],
  'New sort': ['新建排序', '新增排序'],
  'Add sort': ['添加排序', '新增排序'],
  'New filter': ['新建筛选', '新增篩選'],
  'Add filter': ['添加筛选', '新增篩選'],
  'Add filter group': ['添加筛选组', '新增篩選群組'],
  'Filter group': ['筛选组', '篩選群組'],
  'Turn into group': ['转为筛选组', '轉為篩選群組'],
  'Wrap in group': ['包进新筛选组', '包進新篩選群組'],
  And: ['且', '且'],
  Or: ['或', '或'],
  Where: ['当', '當'],
  'Sort Ascending': ['升序排列', '遞增排序'],
  'Sort Descending': ['降序排列', '遞減排序'],
  Ascending: ['升序', '遞增'],
  Descending: ['降序', '遞減'],
  'Insert Left Column': ['在左侧插入列', '在左側插入欄'],
  'Insert Right Column': ['在右侧插入列', '在右側插入欄'],
  'Move Left': ['向左移动', '向左移動'],
  'Move Right': ['向右移动', '向右移動'],
  'Move Up': ['向上移动', '向上移動'],
  'Move Down': ['向下移动', '向下移動'],
  Add: ['添加', '新增'],
  Delete: ['删除', '刪除'],
  Copy: ['复制', '複製'],
  Duplicate: ['创建副本', '建立副本'],
  'Expand Row': ['展开记录', '展開記錄'],
  'Delete Row': ['删除记录', '刪除記錄'],
  'Delete Rows': ['删除所选记录', '刪除所選記錄'],
  'Delete Card': ['删除卡片', '刪除卡片'],
  'Delete Cards': ['删除卡片', '刪除卡片'],
  'Expand Card': ['展开卡片', '展開卡片'],
  'Move To': ['移至', '移至'],
  'Insert Before': ['在前面插入', '在前面插入'],
  'Insert After': ['在后面插入', '在後面插入'],
  'Hide In View': ['在此视图中隐藏', '在此檢視中隱藏'],
  'Hide All': ['全部隐藏', '全部隱藏'],
  'Show All': ['全部显示', '全部顯示'],
  'Edit View': ['编辑视图', '編輯檢視'],
  'View settings': ['视图设置', '檢視設定'],
  'View name': ['视图名称', '檢視名稱'],
  Layout: ['布局', '版面配置'],
  'Duplicate view': ['复制视图', '複製檢視'],
  'Delete view': ['删除视图', '刪除檢視'],
  'Property name': ['属性名称', '屬性名稱'],
  'Property type': ['属性类型', '屬性類型'],
  Properties: ['属性', '屬性'],
  'Property settings': ['属性设置', '屬性設定'],
  'Add property': ['添加属性', '新增屬性'],
  Type: ['类型', '類型'],
  'Number Format': ['数字格式', '數字格式'],
  'Plain-Text': ['纯文本', '純文字'],
  'Rich Text': ['富文本', '格式化文字'],
  Number: ['数字', '數字'],
  Checkbox: ['复选框', '核取方塊'],
  Date: ['日期', '日期'],
  Select: ['单选', '單選'],
  'Multi-select': ['多选', '多選'],
  Progress: ['进度', '進度'],
  Link: ['链接', '連結'],
  Image: ['图片', '圖片'],
  Relation: ['关联', '關聯'],
  Formula: ['公式', '公式'],
  'Created Time': ['创建时间', '建立時間'],
  'Updated Time': ['更新时间', '更新時間'],
  Today: ['今天', '今天'],
  'Previous month': ['上个月', '上個月'],
  'Next month': ['下个月', '下個月'],
  'Nothing here yet': ['本月暂无记录', '本月尚無記錄'],
  "Add a row to any date, it'll appear here on the calendar.": [
    '在任意日期新建记录，就会显示在这里。',
    '在任意日期新增記錄，就會顯示在這裡。',
  ],
  Dismiss: ['关闭', '關閉'],
  None: ['无', '無'],
  Empty: ['为空', '為空'],
  'Select or create date property': [
    '选择或创建日期属性',
    '選取或建立日期屬性',
  ],
  'Create date property': ['新建日期属性', '新增日期屬性'],
  'Connect calendar': ['连接日历', '連結行事曆'],
  'Show all workspace calendars': [
    '显示工作区的所有日历',
    '顯示工作區的所有行事曆',
  ],
  'Date range': ['日期范围', '日期範圍'],
  'Calendar by': ['日期依据', '日期依據'],
  'End date': ['结束日期', '結束日期'],
  'External calendars': ['外部日历', '外部行事曆'],
  'Search...': ['搜索…', '搜尋…'],
  'Type here...': ['在此输入…', '在此輸入…'],
  'Select tag or create one': ['选择或新建标签', '選取或新增標籤'],
  'Type a value...': ['输入值…', '輸入值…'],
  Contains: ['包含', '包含'],
  'Does no contains': ['不包含', '不包含'],
  'Starts with': ['开头是', '開頭是'],
  'Ends with': ['结尾是', '結尾是'],
  Is: ['等于', '等於'],
  'Is not': ['不等于', '不等於'],
  'Is checked': ['已勾选', '已勾選'],
  'Is unchecked': ['未勾选', '未勾選'],
  ': Checked': ['：已勾选', '：已勾選'],
  ': Unchecked': ['：未勾选', '：未勾選'],
  Before: ['早于', '早於'],
  After: ['晚于', '晚於'],
  'Contains one of': ['包含其中一项', '包含其中一項'],
  'Does not contains one of': ['不包含其中任何项', '不包含其中任何項'],
  'Contains all': ['包含全部', '包含全部'],
  'Does not contains all': ['未包含全部', '未包含全部'],
  'Is one of': ['属于其中一项', '屬於其中一項'],
  'Is not one of': ['不属于其中任何项', '不屬於其中任何項'],
  'Is empty': ['为空', '為空'],
  'Is not empty': ['不为空', '不為空'],
  Red: ['红色', '紅色'],
  Magenta: ['洋红', '洋紅'],
  Orange: ['橙色', '橙色'],
  Yellow: ['黄色', '黃色'],
  Green: ['绿色', '綠色'],
  Teal: ['青色', '青色'],
  Blue: ['蓝色', '藍色'],
  Purple: ['紫色', '紫色'],
  Grey: ['灰色', '灰色'],
  White: ['白色', '白色'],
};

export function dataViewLanguage() {
  const lang = globalThis.document?.documentElement.lang.toLowerCase();
  if (!lang || !/^zh(?:-|$)/.test(lang)) return undefined;
  return /^zh-(?:hant|tw|hk|mo)(?:-|$)/.test(lang) ? 'zh-Hant' : 'zh-Hans';
}

/** Use for built-in UI labels only, not user-authored cell data or names. */
export function dataViewText(label: string): string {
  const lang = dataViewLanguage();
  if (!lang || !Object.hasOwn(labels, label)) return label;
  return labels[label][lang === 'zh-Hant' ? 1 : 0];
}

export function dataViewName(
  name: string,
  viewMetas: readonly { model: { defaultName: string } }[],
  currentDefaultName?: string
): string {
  // Older conversions kept the previous layout's default name. Localize
  // only known defaults, never arbitrary user-authored names.
  return viewMetas.some(meta => meta.model.defaultName === name)
    ? dataViewText(currentDefaultName ?? name)
    : name;
}

export function dataViewPropertyName(
  property: Pick<Property, 'name$' | 'type$'> | undefined
): string {
  if (!property) return '';
  return dataViewColumnName(property.name$.value, property.type$.value);
}

export function dataViewColumnName(name: string, type: string | undefined) {
  if (
    (type === 'title' && name === 'Title') ||
    (type === 'date' && (name === 'Date' || name === 'End Date'))
  )
    return dataViewText(name);
  return name;
}

export function dataViewCount(
  count: number,
  kind: 'more' | 'shown' | 'active'
): string {
  const lang = dataViewLanguage();
  if (!lang) return `${count} ${kind === 'more' ? 'More' : kind}`;
  switch (kind) {
    case 'more':
      return lang === 'zh-Hant' ? `另有 ${count} 個` : `另有 ${count} 个`;
    case 'shown':
      return lang === 'zh-Hant' ? `顯示 ${count} 項` : `显示 ${count} 项`;
    case 'active':
      return lang === 'zh-Hant' ? `${count} 項已啟用` : `${count} 项已启用`;
  }
}

export function dataViewEmptyGroup(
  property: Pick<Property, 'name$' | 'type$'>
): string {
  const name = dataViewPropertyName(property);
  const lang = dataViewLanguage();
  return lang
    ? `${name}（${lang === 'zh-Hant' ? '空白' : '为空'}）`
    : `No ${name}`;
}
