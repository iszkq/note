// Keep BlockSuite independent of the host application's i18n package.
// AFFiNE exposes the selected application language through <html lang>.
const simplifiedChinese: Readonly<Record<string, string>> = {
  Select: '选择／移动对象',
  Hand: '抓手／平移画布',
  Selection: '选择',
  Pan: '平移',
  'Press V to select or H to pan.': '按 V 选择对象，按 H 平移画布。',
  'More Tools': '更多工具',
  Frame: '画框',
  Custom: '自定义',
  Connector: '连接线',
  Curve: '曲线',
  Elbowed: '折线',
  Straight: '直线',
  Link: '链接',
  Note: '笔记',
  Image: '图片',
  File: '文件',
  Text: '文本',
  'Heading 1': '一级标题',
  'Heading 2': '二级标题',
  'Heading 3': '三级标题',
  'Heading 4': '四级标题',
  'Heading 5': '五级标题',
  'Heading 6': '六级标题',
  'Code Block': '代码块',
  Quote: '引用',
  'Bulleted List': '无序列表',
  'Numbered List': '有序列表',
  'To-do List': '待办列表',
  Pen: '画笔',
  Highlighter: '荧光笔',
  Eraser: '橡皮擦',
  Shape: '形状',
  Square: '正方形',
  Ellipse: '椭圆',
  Diamond: '菱形',
  Triangle: '三角形',
  'Rounded rectangle': '圆角矩形',
  General: '标准',
  Scribbled: '手绘',
  Others: '媒体、文本和思维导图',
  'Add media': '添加媒体',
  'Edgeless Text': '白板文本',
  'Mind Map': '思维导图',
  'Import mind map': '导入思维导图',
  'Importing mind map...': '正在导入思维导图…',
  'Support import of FreeMind,OPML.': '支持导入 FreeMind 和 OPML 文件',
  'Import failed, please try again': '导入失败，请重试',
  Template: '模板',
  'Search file or anything...': '搜索模板…',
  Brainstorming: '头脑风暴',
  Arrows: '箭头',
  Marketing: '市场营销',
  Presentation: '演示',
  'Project Management': '项目管理',
  Add: '添加',
  'Fit to screen': '适合屏幕',
  'Reset zoom': '恢复原始比例',
  'Zoom in': '放大',
  'Zoom out': '缩小',
  'Toggle Zoom Tool Bar': '展开或收起缩放工具栏',
  '(Coming soon)': '（即将推出）',
  Present: '演示',
  Previous: '上一页',
  Next: '下一页',
  'Exit presentation': '退出演示',
  'no frame': '无画框',
  'Exit Full Screen': '退出全屏',
  'Enter Full Screen': '进入全屏',
  'Frame Order': '画框顺序',
  Settings: '设置',
  'Playback Settings': '演示设置',
  'Black background': '黑色背景',
  'Hide toolbar': '隐藏工具栏',
  'Slide {ratio}': '{ratio} 幻灯片',
};

export function edgelessToolbarLanguage() {
  return (
    globalThis.document?.documentElement.lang || globalThis.navigator?.language
  );
}

export function edgelessToolbarText(
  text: string,
  language = edgelessToolbarLanguage()
) {
  if (
    language &&
    /^zh(?:$|-(?:hans(?:-|$)|cn$|sg$))/i.test(language) &&
    Object.hasOwn(simplifiedChinese, text)
  ) {
    return simplifiedChinese[text];
  }
  return text;
}

export function watchEdgelessToolbarLanguage(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['lang'],
  });
  return () => observer.disconnect();
}
