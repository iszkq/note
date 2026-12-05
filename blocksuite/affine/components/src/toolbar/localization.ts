const translations: Record<string, readonly [string, string]> = {
  Copy: ['复制', '複製'],
  Duplicate: ['创建副本', '建立副本'],
  Reload: ['重新加载', '重新載入'],
  Delete: ['删除', '刪除'],
  'Copy link to block': ['复制块链接', '複製區塊連結'],
  'Embed view': ['嵌入视图', '嵌入檢視'],
  'Card view': ['卡片视图', '卡片檢視'],
  'Inline view': ['行内视图', '行內檢視'],
  'Switch view': ['切换视图', '切換檢視'],
};

export function toolbarText(
  text: string,
  language = globalThis.document?.documentElement.lang ?? ''
) {
  if (!/^zh(?:-|$)/i.test(language)) return text;
  const value = translations[text];
  if (!value) return text;
  const traditional = /(?:^|-)Hant(?:-|$)|^zh-(?:TW|HK|MO)(?:-|$)/i.test(
    language
  );
  return value[traditional ? 1 : 0];
}
