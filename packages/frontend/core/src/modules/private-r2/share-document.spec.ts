// @vitest-environment happy-dom
import { expect, test } from 'vitest';

import { sanitizeSharedHtml, sharedFrameDocument } from './share-document';

const image = 'data:image/png;base64,aGVsbG8=';

test('renders formatted text and explicit inline images without active content', () => {
  const safe = sanitizeSharedHtml(
    '<h2>示例</h2><p><strong>内容</strong></p><img src="assets/sample.png" alt="图片"><img src="https://example.test/image.png">',
    new Map([['assets/sample.png', image]])
  );
  expect(safe).toContain('<h2>示例</h2><p><strong>内容</strong></p>');
  expect(safe).toContain(image);
  expect(safe).not.toContain('https://example.test');
});

test('treats the public API HTML as untrusted in addition to sandboxing the frame', () => {
  const page = sharedFrameDocument(
    '<p title="tooltip" data-extra="extra">可显示</p><script>ignored</script><iframe></iframe><svg></svg><form><button>ignored</button></form>'
  );
  expect(page).toContain('<p>可显示</p>');
  expect(page).toContain("default-src 'none'");
  expect(page).not.toMatch(/<script|<iframe|<svg|<form|ignored|data-extra/);
});
