import { describe, expect, test } from 'vitest';
import { toolbarText } from '../../../../../../blocksuite/affine/components/src/toolbar/localization';

describe('toolbar localization', () => {
  test('translates only known labels for the selected Chinese locale', () => {
    expect(toolbarText('Copy', 'zh-CN')).toBe('复制');
    expect(toolbarText('Embed view', 'zh-Hant')).toBe('嵌入檢視');
    expect(toolbarText('Copy link to block', 'zh-CN')).toBe('复制块链接');
    expect(toolbarText('Copy', 'en-US')).toBe('Copy');
    expect(toolbarText('unknown', 'zh-CN')).toBe('unknown');
  });
});
